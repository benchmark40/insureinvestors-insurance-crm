"use server";

import { revalidatePath } from "next/cache";

import { db } from "@insureinvestorsv2/db";

import type { ImportRow } from "@/lib/import/fields";
import {
  carrierKey,
  looksPersonal,
  nameKey,
  parseDate,
  parseLobs,
  parseMoney,
  personKey,
  policyStatus,
  splitPersonName,
} from "@/lib/import/normalize";
import { requireAdmin } from "@/lib/require-auth";

/*
 * Customer + policy import (AMS360 report exports, or any similar sheet).
 *
 * The browser parses the file and sends mapped rows in chunks; each call
 * handles one chunk. Re-running the same file is safe:
 *   - customers are matched by AMS360 customer number (kept in Customer.notes
 *     as "[AMS360 #123]"), else by name;
 *   - policies are matched by customer + policy number + effective date;
 *   - only values present in the file are written, so a second file (e.g. one
 *     with premiums) fills in what the first one lacked.
 * With dryRun nothing is written; the result says what would happen.
 */

const IMPORT_TAG = "Imported from AMS360";
const MAX_ROWS = 500;
const MAX_ISSUES = 100;

export type ImportOptions = {
  includeProspects: boolean;
  overwriteAgents: boolean;
  createCarriers: boolean;
};

export type ChunkResult = {
  rows: number;
  customersCreated: string[];
  customersUpdated: string[];
  policiesCreated: number;
  policiesUpdated: number;
  policiesSkipped: number;
  locationsCreated: number;
  locationsUpdated: number;
  locationsSkipped: number;
  rowsSkipped: number;
  newCarriers: string[];
  unmatchedProducers: Record<string, number>;
  assigned: Record<string, number>;
  issues: { line: number; message: string }[];
};

const marker = (n: string) => `[AMS360 #${n}]`;
const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const addYear = (iso: string) => {
  const d = toDate(iso);
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d;
};
const cleanNumber = (n: string | undefined) => {
  const s = (n ?? "").trim();
  return /^(tba|tbd|n\/?a|pending|none)$/i.test(s) ? "" : s;
};

type CustomerRef = { id: number | null; key: string; producerId: string | null; existed: boolean };

export async function importChunk(input: {
  rows: ImportRow[];
  options: ImportOptions;
  dryRun: boolean;
}): Promise<ChunkResult> {
  const ctx = await requireAdmin();
  const { options, dryRun } = input;
  const rows = input.rows.slice(0, MAX_ROWS);
  const brokerId = ctx.broker.id;

  const res: ChunkResult = {
    rows: rows.length,
    customersCreated: [],
    customersUpdated: [],
    policiesCreated: 0,
    policiesUpdated: 0,
    policiesSkipped: 0,
    locationsCreated: 0,
    locationsUpdated: 0,
    locationsSkipped: 0,
    rowsSkipped: 0,
    newCarriers: [],
    unmatchedProducers: {},
    assigned: {},
    issues: [],
  };
  const issue = (line: number, message: string) => {
    if (res.issues.length < MAX_ISSUES) res.issues.push({ line, message });
  };

  /* ── lookups ─────────────────────────────────────────────────────────── */

  const team = await db.user.findMany({
    where: { brokerId, isClient: false, isActive: true, OR: [{ isAgent: true }, { isStaff: true }] },
    select: { id: true, name: true, email: true, firstName: true, lastName: true },
  });
  const teamByKey = new Map<string, { id: string; name: string }>();
  for (const u of team) {
    const label = u.name || u.email;
    for (const n of [u.name, [u.firstName, u.lastName].filter(Boolean).join(" ")]) {
      if (n) teamByKey.set(personKey(n), { id: u.id, name: label });
    }
    teamByKey.set(u.email.toLowerCase(), { id: u.id, name: label });
  }
  const findAgent = (v: string | undefined) => {
    if (!v) return null;
    return teamByKey.get(v.trim().toLowerCase()) ?? teamByKey.get(personKey(v)) ?? null;
  };

  const carriers = await db.carrier.findMany({
    where: { kind: "carrier" },
    select: { id: true, name: true },
  });
  const carrierByKey = new Map<string, number | null>();
  for (const c of carriers) carrierByKey.set(carrierKey(c.name), c.id);

  const numbers = [...new Set(rows.map((r) => r.customerNumber).filter(Boolean))] as string[];
  const byNumber = new Map<string, { id: number; defaultProducerId: string | null }>();
  if (numbers.length) {
    const found = await db.customer.findMany({
      where: { brokerId, OR: numbers.map((n) => ({ notes: { contains: marker(n) } })) },
      select: { id: true, notes: true, defaultProducerId: true },
    });
    for (const c of found) {
      for (const m of c.notes.matchAll(/\[AMS360 #([^\]]+)\]/g)) if (m[1]) byNumber.set(m[1], c);
    }
  }
  const names = [
    ...new Set(rows.filter((r) => !r.customerNumber && r.customerName).map((r) => r.customerName!)),
  ];
  const byName = new Map<string, { id: number; defaultProducerId: string | null }>();
  if (names.length) {
    const found = await db.customer.findMany({
      where: {
        brokerId,
        OR: names.map((n) => ({ businessName: { equals: n, mode: "insensitive" as const } })),
      },
      select: { id: true, businessName: true, defaultProducerId: true },
    });
    for (const c of found) byName.set(nameKey(c.businessName), c);
  }

  /** Customers already handled in this chunk, so repeated rows hit the same record. */
  const seen = new Map<string, CustomerRef>();
  const policyCache = new Map<number, { id: number; key: string; txnId: number | null; hasLines: boolean }[]>();

  async function policiesFor(customerId: number) {
    let list = policyCache.get(customerId);
    if (!list) {
      const ps = await db.policy.findMany({
        where: { customerId },
        select: {
          id: true,
          policyNumber: true,
          inceptionDate: true,
          carrierId: true,
          _count: { select: { linesOfBusiness: true } },
          transactions: {
            where: { description: { startsWith: IMPORT_TAG } },
            select: { id: true },
            take: 1,
          },
        },
      });
      list = ps.map((p) => ({
        id: p.id,
        key: policyKey(p.policyNumber, p.inceptionDate.toISOString().slice(0, 10), p.carrierId),
        txnId: p.transactions[0]?.id ?? null,
        hasLines: p._count.linesOfBusiness > 0,
      }));
      policyCache.set(customerId, list);
    }
    return list;
  }

  const touchedPolicies = new Set<string>();
  const locationCache = new Map<number, { id: number; locationNumber: number; addressLine1: string }[]>();
  async function locationsFor(policyId: number) {
    let list = locationCache.get(policyId);
    if (!list) {
      list = await db.location.findMany({
        where: { policyId },
        select: { id: true, locationNumber: true, addressLine1: true },
      });
      locationCache.set(policyId, list);
    }
    return list;
  }

  /* ── rows ────────────────────────────────────────────────────────────── */

  for (const r of rows) {
    const displayName =
      r.customerName || [r.lastName, r.firstName].filter(Boolean).join(", ") || "";
    if (!displayName && !r.customerNumber) {
      res.rowsSkipped++;
      issue(r.line, "No customer name or number");
      continue;
    }

    const status = policyStatus(r.status);
    const hasPolicy = Boolean(r.policyNumber || r.effectiveDate) && status !== "skip";
    if (r.policyNumber && status === "skip") res.policiesSkipped++;

    const stage = (r.customerStage ?? "").toLowerCase();
    if (!options.includeProspects && /prospect|suspect/.test(stage) && !hasPolicy) {
      res.rowsSkipped++;
      continue;
    }

    /* customer */
    const key = r.customerNumber ? `#${r.customerNumber}` : `name:${nameKey(displayName)}`;
    let cust = seen.get(key);
    if (!cust) {
      const existing = r.customerNumber
        ? byNumber.get(r.customerNumber)
        : byName.get(nameKey(displayName));
      cust = {
        id: existing?.id ?? null,
        key,
        producerId: existing?.defaultProducerId ?? null,
        existed: Boolean(existing),
      };

      const personal = r.customerType
        ? /personal/i.test(r.customerType)
        : looksPersonal(displayName);
      const split = personal ? splitPersonName(displayName) : null;
      const data = {
        customerType: personal ? ("personal" as const) : ("commercial" as const),
        ...(personal
          ? {
              firstName: r.firstName ?? split?.firstName ?? "",
              lastName: r.lastName ?? split?.lastName ?? "",
            }
          : { businessName: displayName }),
        ...(r.dba && { dba: r.dba }),
        ...(r.email && { email: r.email }),
        ...(r.phone && { phone: r.phone }),
        ...(r.address1 && { addressLine1: r.address1 }),
        ...(r.address2 && { addressLine2: r.address2 }),
        ...(r.city && { city: r.city }),
        ...(r.state && { state: r.state }),
        ...(r.zip && { zipCode: r.zip }),
        ...(r.fein && { federalId: r.fein }),
        ...(r.customerActive && { isActive: !/inactive|^n/i.test(r.customerActive) }),
      };

      const agent = findAgent(r.producer);
      if (r.producer && !agent) {
        res.unmatchedProducers[r.producer] = (res.unmatchedProducers[r.producer] ?? 0) + 1;
      }
      const assign = agent && (!cust.producerId || options.overwriteAgents) ? agent : null;
      if (assign) res.assigned[assign.name] = (res.assigned[assign.name] ?? 0) + 1;

      if (!dryRun) {
        if (cust.id) {
          await db.customer.update({
            where: { id: cust.id },
            data: { ...data, ...(assign && { defaultProducerId: assign.id }) },
          });
        } else {
          const created = await db.customer.create({
            data: {
              brokerId,
              ...data,
              notes: r.customerNumber ? `${marker(r.customerNumber)} ${IMPORT_TAG}` : IMPORT_TAG,
              defaultProducerId: assign?.id ?? null,
            },
            select: { id: true },
          });
          cust.id = created.id;
        }
      }
      if (assign) cust.producerId = assign.id;
      (cust.existed ? res.customersUpdated : res.customersCreated).push(key);
      seen.set(key, cust);
    }

    if (!hasPolicy) continue;

    /* policy */
    const eff = parseDate(r.effectiveDate);
    if (!eff) {
      res.policiesSkipped++;
      issue(r.line, `Policy ${r.policyNumber ?? ""}: missing or unreadable effective date`);
      continue;
    }

    const exp = parseDate(r.expirationDate);
    const premium = parseMoney(r.premium);
    const number = cleanNumber(r.policyNumber);
    const lines = parseLobs(r.lob);
    const loc = locationFrom(r);
    const statusText = `${IMPORT_TAG}${r.status ? ` (${r.status})` : ""}`;

    // A carrier is only needed to create a policy, or to tell apart policies
    // that have no number. A location-only file (no carrier column) attaches
    // to policies that already exist.
    let carrierId: number | null | undefined;
    const resolveCarrier = async (): Promise<boolean> => {
      if (!r.carrier) return false;
      const ck = carrierKey(r.carrier);
      carrierId = carrierByKey.get(ck);
      if (carrierId === undefined) {
        if (!options.createCarriers) return false;
        res.newCarriers.push(r.carrier);
        carrierId = dryRun
          ? null
          : (await db.carrier.create({ data: { name: r.carrier, kind: "carrier" }, select: { id: true } })).id;
        carrierByKey.set(ck, carrierId);
      }
      return true;
    };
    if (!number && !(await resolveCarrier())) {
      res.policiesSkipped++;
      issue(r.line, r.carrier ? `Carrier not found: ${r.carrier}` : "Policy has no number and no carrier");
      continue;
    }

    const pKey = policyKey(number, eff, carrierId);
    const list = cust.id ? await policiesFor(cust.id) : [];
    let match = list.find((p) => p.key === pKey);

    const touchKey = `${cust.key}|${pKey}`;
    const firstTouch = !touchedPolicies.has(touchKey);
    touchedPolicies.add(touchKey);

    if (match) {
      if (firstTouch) res.policiesUpdated++;
      if (!dryRun) {
        if (exp) {
          await db.policy.update({ where: { id: match.id }, data: { expirationDate: toDate(exp) } });
        }
        if (match.txnId && (r.status || premium !== null)) {
          await db.policyTransaction.update({
            where: { id: match.txnId },
            data: {
              ...(r.status && { status, description: statusText }),
              ...(premium !== null && { premiumChange: premium }),
            },
          });
        }
        if (lines.length && !match.hasLines) {
          await db.policyLineOfBusiness.createMany({
            data: lines.map((l) => ({ policyId: match!.id, code: l.code, name: l.name, effectiveDate: toDate(eff) })),
          });
          match.hasLines = true;
        }
      }
    } else {
      if (carrierId === undefined && !(await resolveCarrier())) {
        res.policiesSkipped++;
        if (loc) {
          res.locationsSkipped++;
          issue(r.line, `Policy ${number || "(no number)"} isn't in the dashboard yet. Import the policy list first, then this file.`);
        } else {
          issue(r.line, r.carrier ? `Carrier not found: ${r.carrier}` : `Policy ${number}: no carrier`);
        }
        continue;
      }
      if (firstTouch) res.policiesCreated++;
      if (!dryRun && cust.id && carrierId) {
        const p = await db.policy.create({
          data: {
            customerId: cust.id,
            carrierId,
            policyNumber: number,
            inceptionDate: toDate(eff),
            expirationDate: exp ? toDate(exp) : addYear(eff),
            transactions: {
              create: {
                transactionType: "new_business",
                status,
                effectiveDate: toDate(eff),
                premiumChange: premium ?? 0,
                description: statusText,
                enteredById: ctx.user.id,
              },
            },
            linesOfBusiness: {
              create: lines.map((l) => ({ code: l.code, name: l.name, effectiveDate: toDate(eff) })),
            },
          },
          select: { id: true, transactions: { select: { id: true } } },
        });
        match = { id: p.id, key: pKey, txnId: p.transactions[0]?.id ?? null, hasLines: lines.length > 0 };
        list.push(match);
        if (cust.id) policyCache.set(cust.id, list);
      }
    }

    /* location on that policy */
    if (!loc) continue;
    if (!match) {
      // dry run of a brand-new policy: it would get this location
      res.locationsCreated++;
      continue;
    }
    const locs = await locationsFor(match.id);
    const existingLoc = locs.find((l) =>
      loc.locationNumber !== null
        ? l.locationNumber === loc.locationNumber
        : nameKey(l.addressLine1) === nameKey(loc.addressLine1),
    );
    if (existingLoc) {
      res.locationsUpdated++;
      if (!dryRun) {
        await db.location.update({ where: { id: existingLoc.id }, data: loc.data });
      }
    } else {
      res.locationsCreated++;
      const nextNumber = loc.locationNumber ?? Math.max(0, ...locs.map((l) => l.locationNumber)) + 1;
      if (!dryRun) {
        const created = await db.location.create({
          data: { policyId: match.id, locationNumber: nextNumber, ...loc.data },
          select: { id: true },
        });
        locs.push({ id: created.id, locationNumber: nextNumber, addressLine1: loc.data.addressLine1 ?? "" });
      } else {
        locs.push({ id: -1, locationNumber: nextNumber, addressLine1: loc.data.addressLine1 ?? "" });
      }
    }
  }

  if (!dryRun) revalidatePath("/", "layout");
  return res;
}

function policyKey(number: string, effIso: string, carrierId: number | null | undefined): string {
  return number ? `${number.toUpperCase()}|${effIso}` : `|${effIso}|${carrierId ?? "new"}`;
}

/**
 * Location columns → Location data. A single "Risk Location" string such as
 * "123 Main St, Houston, TX 77002" is split into its parts.
 */
function locationFrom(r: ImportRow): {
  locationNumber: number | null;
  addressLine1: string;
  data: {
    addressLine1?: string;
    addressLine2?: string;
    city?: string;
    state?: string;
    zipCode?: string;
    county?: string;
    namedInsured?: string;
  };
} | null {
  let a1 = r.locationAddress1?.trim() ?? "";
  let city = r.locationCity?.trim() ?? "";
  let state = r.locationState?.trim() ?? "";
  let zip = r.locationZip?.trim() ?? "";
  if (a1 && !city && !state && a1.includes(",")) {
    const m = a1.match(/^(.+?),\s*([^,]+?),\s*([A-Za-z]{2})\s*(\d{5}(?:-\d{4})?)?\s*$/);
    if (m) {
      a1 = m[1]!.trim();
      city = m[2]!.trim();
      state = m[3]!.toUpperCase();
      zip = m[4] ?? zip;
    }
  }
  if (!a1 && !city) return null;
  const n = r.locationNumber ? parseInt(r.locationNumber, 10) : NaN;
  return {
    locationNumber: Number.isFinite(n) && n > 0 ? n : null,
    addressLine1: a1,
    data: {
      ...(a1 && { addressLine1: a1 }),
      ...(r.locationAddress2 && { addressLine2: r.locationAddress2 }),
      ...(city && { city }),
      ...(state && { state }),
      ...(zip && { zipCode: zip }),
      ...(r.locationCounty && { county: r.locationCounty }),
      ...(r.locationNamedInsured && { namedInsured: r.locationNamedInsured }),
    },
  };
}

/** Team members the import can assign accounts to (for the page's summary). */
export async function importTeam(): Promise<string[]> {
  const ctx = await requireAdmin();
  const team = await db.user.findMany({
    where: { brokerId: ctx.broker.id, isClient: false, isActive: true, OR: [{ isAgent: true }, { isStaff: true }] },
    select: { name: true, email: true },
  });
  return team.map((u) => u.name || u.email);
}
