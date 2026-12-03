/**
 * Loads the agency's reference data into the CRM database:
 *
 *   Lines of business  11. BIG AI Line of Business DB/LineOfBusiness.csv
 *   Class codes        06.  BIG AI Class Codes DB/*  (ISO GL, ISO CP, NAICS, SIC, NCCI)
 *   Mortgagees         04. BIG AI Mortgagee DB/*     (clause list, mortgagee lists)
 *   Carriers           08. BIG AI Insurance Carrier DB/*  (+ contacts → CarrierPersonnel)
 *
 * The workbooks stay on the agency's machine — nothing here is committed. Run:
 *
 *   bun run --cwd apps/dashboard load:reference "<path to 01.  BIG AI DATABASE>" [--dry-run] [--only=lob,classes,mortgagees,carriers]
 *
 * Re-runs are safe: lines of business and carriers are upserted, and class
 * codes / mortgagees from these workbooks are replaced (rows added any other
 * way are left alone).
 *
 * Never reads "Benchmark Insurance Company List 2026" — it holds portal
 * passwords.
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import Papa from "papaparse";
import readXlsxFile from "read-excel-file/universal";

import { db } from "@insureinvestorsv2/db";
import type { ClassCodeSystem, CompanyKind, Prisma } from "@prisma/client";

const args = process.argv.slice(2);
const ROOT = args.find((a) => !a.startsWith("--")) ?? process.env.REFERENCE_DATA_DIR ?? "";
const DRY = args.includes("--dry-run");
const ONLY = (args.find((a) => a.startsWith("--only="))?.slice(7).split(",") ?? []).filter(Boolean);
const want = (k: string) => ONLY.length === 0 || ONLY.includes(k);

if (!ROOT || !existsSync(ROOT)) {
  console.error('Usage: load-reference.ts "<path to 01.  BIG AI DATABASE>" [--dry-run] [--only=lob,classes,mortgagees,carriers]');
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Reading helpers
// ---------------------------------------------------------------------------

type Row = string[];

function cell(c: unknown): string {
  if (c === null || c === undefined) return "";
  if (c instanceof Date) return Number.isNaN(c.getTime()) ? "" : c.toISOString().slice(0, 10);
  if (typeof c === "number") return Number.isInteger(c) ? String(c) : String(c);
  return String(c).replace(/\s+/g, " ").trim();
}

function path(...p: string[]): string | null {
  const f = join(ROOT, ...p);
  if (existsSync(f)) return f;
  console.warn(`  ! missing ${p.join("/")}`);
  return null;
}

async function sheets(file: string | null): Promise<Map<string, Row[]>> {
  const out = new Map<string, Row[]>();
  if (!file) return out;
  const buf = readFileSync(file);
  const all = (await readXlsxFile(new Blob([buf]) as never)) as unknown as { sheet: string; data: unknown[][] }[];
  for (const s of all) out.set(s.sheet, s.data.map((r) => r.map(cell)));
  return out;
}

function csv(file: string | null): Row[] {
  if (!file) return [];
  // SharePoint exports start with a "ListSchema=..." line that isn't CSV.
  const text = readFileSync(file, "utf8")
    .replace(/^﻿/, "")
    .replace(/^ListSchema=.*\r?\n/, "");
  return Papa.parse<string[]>(text, { skipEmptyLines: true }).data.map((r) => r.map((v) => cell(v)));
}

/** Rows after the header row whose first cell is `firstHeader` (case-insensitive). */
function body(rows: Row[] | undefined, firstHeader: string): { h: Record<string, number>; rows: Row[] } {
  if (!rows) return { h: {}, rows: [] };
  const i = rows.findIndex((r) => (r[0] ?? "").toLowerCase() === firstHeader.toLowerCase());
  if (i < 0) return { h: {}, rows: [] };
  const h: Record<string, number> = {};
  rows[i]!.forEach((name, idx) => {
    const k = name.toLowerCase();
    if (k && !(k in h)) h[k] = idx;
  });
  return { h, rows: rows.slice(i + 1).filter((r) => r.some((v) => v !== "")) };
}

const get = (r: Row, h: Record<string, number>, name: string) => {
  const i = h[name.toLowerCase()];
  return i === undefined ? "" : (r[i] ?? "");
};

// ---------------------------------------------------------------------------
// Lines of business
// ---------------------------------------------------------------------------

async function loadLinesOfBusiness() {
  const rows = csv(path("11. BIG AI Line of Business DB", "LineOfBusiness.csv"));
  const { h, rows: data } = body(rows, "Permanent");
  const yes = (v: string) => /^y(es)?$/i.test(v);
  const items = data
    .map((r) => ({
      code: get(r, h, "Code").toUpperCase(),
      description: get(r, h, "Description"),
      dataEntry: get(r, h, "Data Entry"),
      application: get(r, h, "Application"),
      typeOfBusiness: get(r, h, "Type Of Business"),
      incomeGroup: get(r, h, "Income Group"),
      isPermanent: yes(get(r, h, "Permanent")),
      isActive: get(r, h, "Active") === "" || yes(get(r, h, "Active")),
    }))
    .filter((x) => x.code && x.description);
  console.log(`Lines of business: ${items.length}`);
  if (DRY) return;
  for (const x of items) {
    await db.lineOfBusiness.upsert({ where: { code: x.code }, create: x, update: x });
  }
}

// ---------------------------------------------------------------------------
// Class codes
// ---------------------------------------------------------------------------

type ClassRow = Omit<Prisma.ClassCodeCreateManyInput, "id" | "createdAt" | "updatedAt"> & {
  system: ClassCodeSystem;
};

const NA = /^(n\/?a|none|-+|0)$/i;
/** Strip "GL: " style prefixes and restore leading zeros lost to Excel. */
function code(v: string, width: number): string {
  let s = v.replace(/^(gl|cp|wc|iso)\s*:\s*/i, "").replace(/\.0+$/, "").trim();
  if (!s || NA.test(s)) return "";
  if (/^\d+$/.test(s) && s.length < width) s = s.padStart(width, "0");
  return s;
}
function codes(v: string, width: number): string {
  return v
    .split(/[;,]/)
    .map((x) => code(x, width))
    .filter(Boolean)
    .join("; ");
}

async function loadClassCodes() {
  const dir = "06.  BIG AI Class Codes DB";
  const out = new Map<string, ClassRow>();
  const add = (r: ClassRow) => {
    if (!r.code || !r.description) return;
    r.description = r.description.slice(0, 500);
    const k = `${r.system}|${r.code}|${r.description.toLowerCase()}`;
    const prev = out.get(k);
    if (!prev) {
      out.set(k, r);
      return;
    }
    // Same code + description from two workbooks: fill in whatever's blank.
    for (const f of ["industry", "premiumBasis", "hazardGroup", "naics", "sic", "isoGl", "isoCp", "ncci"] as const) {
      if (!prev[f] && r[f]) prev[f] = r[f];
    }
  };

  // NAICS + SIC titles.
  const biz = await sheets(path(dir, "Class Codes for Business Insurance.xlsx"));
  {
    const { h, rows } = body(biz.get("2017_NAICS_Descriptions"), "Code");
    for (const r of rows) {
      const c = code(get(r, h, "Code"), 2);
      if (!/^\d{2,6}$/.test(c)) continue;
      add({ system: "naics", code: c, description: get(r, h, "Title").replace(/T$/, "").trim(), source: "NAICS 2017" });
    }
  }
  {
    const { h, rows } = body(biz.get("SIC"), "Code");
    for (const r of rows) {
      const c = code(get(r, h, "Code"), 4);
      if (!/^\d{3,4}$/.test(c)) continue;
      add({ system: "sic", code: c, description: get(r, h, "General Description"), source: "SIC" });
    }
  }

  // Agency crosswalk: ISO GL descriptions with premium basis, cross-referenced.
  const all = await sheets(path(dir, "Class Codes - All.xlsx"));
  const naicsXwalk = new Map<string, Partial<ClassRow>>();
  {
    const { h, rows } = body(all.get("Codes - Per Section"), "Industry");
    const basisCols = Object.entries(h)
      .filter(([k]) => k.startsWith("general liablity premium basis") || k.startsWith("general liability premium basis"))
      .map(([, i]) => i);
    for (const r of rows) {
      const xw = {
        naics: code(get(r, h, "NAIC"), 6),
        sic: code(get(r, h, "SIC"), 4),
        isoGl: code(get(r, h, "ISO GL"), 5),
        ncci: code(get(r, h, "NCCI"), 4),
      };
      // The premium-basis header repeats; take the first filled one.
      const basis = basisCols.map((i) => r[i] ?? "").find((v) => v) ?? "";
      if (xw.isoGl) {
        add({ system: "iso_gl", code: xw.isoGl, description: get(r, h, "Industry"), industry: r[7] ?? "", premiumBasis: basis, ...xw, isoGl: "", source: "Class Codes - All" });
      }
      if (xw.naics && !naicsXwalk.has(xw.naics)) naicsXwalk.set(xw.naics, xw);
    }
  }
  const occupancy = async (rows: Row[] | undefined, source: string) => {
    const { h, rows: data } = body(rows, "Industry / Occupancy");
    for (const r of data) {
      const xw = {
        naics: code(get(r, h, "NAICS Code"), 4),
        sic: code(get(r, h, "SIC Code"), 4),
        isoGl: code(get(r, h, "ISO GL Code"), 5),
        isoCp: code(get(r, h, "ISO CP Code"), 4),
        ncci: code(get(r, h, "ISO WC Code"), 4),
      };
      const desc = get(r, h, "Industry / Occupancy");
      const industry = get(r, h, "Industry Segment") || get(r, h, "Preferred Property Type");
      if (xw.isoGl) add({ system: "iso_gl", code: xw.isoGl, description: desc, industry, ...xw, isoGl: "", source });
      if (xw.isoCp) add({ system: "iso_cp", code: xw.isoCp, description: desc, industry, ...xw, isoCp: "", source });
    }
  };
  await occupancy(all.get("All Codes - Individuals"), "Class Codes - All");
  const occ = path(dir, "Occupancy Codes.xlsx");
  if (occ) await occupancy((await sheets(occ)).get("Sheet1"), "Occupancy Codes");

  // ISO CSP property codes (HIDE rows load inactive).
  {
    const csp = await sheets(path(dir, "ISO-CSP-Property-Class-Codes-List-edited.xlsx"));
    const { h, rows } = body([...csp.values()][0], "Source Program Name");
    for (const r of rows) {
      const program = get(r, h, "Source Program Name");
      add({
        system: "iso_cp",
        code: code(get(r, h, "Source Class Code"), 4),
        description: get(r, h, "Source Class Description"),
        industry: program === "ISO" ? "" : program,
        isActive: !/^hide$/i.test(get(r, h, "KEEP or HIDE")),
        source: "ISO CSP list",
      });
    }
  }

  // NCCI workers' comp: index with crosswalk + official Texas phraseology.
  {
    const ncci = await sheets(path(dir, "NCCI_Class_Code_Master_Cross_Reference.xlsx"));
    const hazard = new Map<string, string>();
    const tx = body(ncci.get("Texas NCCI Detail"), "State");
    for (const r of tx.rows) {
      const c = code(get(r, tx.h, "NCCI Class Code"), 4);
      const hg = get(r, tx.h, "Hazard Group");
      if (c && hg) hazard.set(c, hg);
      add({
        system: "ncci",
        code: c,
        description: get(r, tx.h, "Official Texas Phraseology"),
        hazardGroup: hg,
        isActive: /^active$/i.test(get(r, tx.h, "Phraseology Status") || "Active"),
        source: "NCCI Texas",
      });
    }
    const idx = body(ncci.get("NCCI Index"), "NCCI Class Code");
    for (const r of idx.rows) {
      const c = code(get(r, idx.h, "NCCI Class Code"), 4);
      add({
        system: "ncci",
        code: c,
        description: get(r, idx.h, "Primary Description"),
        industry: get(r, idx.h, "Industry Segment(s)"),
        hazardGroup: hazard.get(c) ?? "",
        naics: codes(get(r, idx.h, "Related NAICS Codes"), 6),
        sic: codes(get(r, idx.h, "Related SIC Codes"), 4),
        isoGl: codes(get(r, idx.h, "Related ISO CGL Codes"), 5),
        source: "NCCI index",
      });
    }
  }

  // Crosswalk onto the NAICS titles.
  for (const r of out.values()) {
    if (r.system !== "naics") continue;
    const xw = naicsXwalk.get(r.code);
    if (xw) Object.assign(r, { sic: r.sic || xw.sic || "", isoGl: r.isoGl || xw.isoGl || "", ncci: r.ncci || xw.ncci || "" });
  }

  const items = [...out.values()];
  const by = (s: string) => items.filter((x) => x.system === s).length;
  console.log(`Class codes: ${items.length} (ISO GL ${by("iso_gl")}, ISO CP ${by("iso_cp")}, NAICS ${by("naics")}, SIC ${by("sic")}, NCCI ${by("ncci")})`);
  if (DRY) return;
  const sources = [...new Set(items.map((x) => x.source ?? ""))];
  await db.$transaction(
    async (tx) => {
      await tx.classCode.deleteMany({ where: { source: { in: sources } } });
      for (let i = 0; i < items.length; i += 1000) {
        await tx.classCode.createMany({ data: items.slice(i, i + 1000), skipDuplicates: true });
      }
    },
    { timeout: 120_000 },
  );
}

// ---------------------------------------------------------------------------
// Mortgagees
// ---------------------------------------------------------------------------

const STATES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO", connecticut: "CT",
  delaware: "DE", "district of columbia": "DC", florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID", illinois: "IL",
  indiana: "IN", iowa: "IA", kansas: "KS", kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD",
  massachusetts: "MA", michigan: "MI", minnesota: "MN", mississippi: "MS", missouri: "MO", montana: "MT", nebraska: "NE",
  nevada: "NV", "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM", "new york": "NY", "north carolina": "NC",
  "north dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR", pennsylvania: "PA", "rhode island": "RI",
  "south carolina": "SC", "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT", vermont: "VT", virginia: "VA",
  washington: "WA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY", "puerto rico": "PR",
};
const state = (v: string) => (v.length === 2 ? v.toUpperCase() : (STATES[v.toLowerCase()] ?? v.slice(0, 2).toUpperCase()));
const zip = (v: string) => {
  const s = v.replace(/\.0+$/, "").trim();
  return /^\d{1,4}$/.test(s) ? s.padStart(5, "0") : s;
};
const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

type MortgageeRow = Omit<Prisma.MortgageeCreateManyInput, "id" | "createdAt" | "updatedAt">;

async function loadMortgagees() {
  const dir = "04. BIG AI Mortgagee DB";
  const out = new Map<string, MortgageeRow>();
  // Highest-priority source first; later sources only add new lenders.
  const add = (m: Omit<MortgageeRow, "key" | "payee">) => {
    if (!m.name) return;
    const key = `${norm(m.name)}|${norm(m.addressLine1 ?? "")}|${(m.zipCode ?? "").slice(0, 5)}`;
    if (out.has(key)) return;
    out.set(key, { ...m, key, payee: [m.name, m.clauseSuffix].filter(Boolean).join(" ") });
  };

  {
    const s = await sheets(path(dir, "Mortgagee Clause List.xlsm"));
    const { h, rows } = body([...s.values()][0], "_id");
    for (const r of rows) {
      const verified = get(r, h, "LastUpdated");
      add({
        name: get(r, h, "Name"),
        clauseSuffix: get(r, h, "Name2"),
        interestType: "Mortgagee",
        addressLine1: get(r, h, "Address"),
        city: get(r, h, "City"),
        state: state(get(r, h, "State")),
        zipCode: zip(get(r, h, "ZIP")),
        phone: [get(r, h, "Telephone"), get(r, h, "Telephone2")].filter(Boolean).join(" / "),
        fax: get(r, h, "FAX"),
        email: get(r, h, "email"),
        notes: get(r, h, "Notes"),
        lastVerified: /^\d{4}-\d{2}-\d{2}$/.test(verified) ? new Date(verified) : null,
        source: "Mortgagee Clause List",
      });
    }
  }
  const simple = async (file: string, sheet: string, source: string) => {
    const s = await sheets(path(dir, file));
    const { h, rows } = body(s.get(sheet), "Type");
    for (const r of rows) {
      const type = get(r, h, "Type");
      if (!/mortgagee|loss pay|lienholder|lender/i.test(type)) continue;
      add({
        name: get(r, h, "Name"),
        interestType: type,
        addressLine1: get(r, h, "Address"),
        city: get(r, h, "City"),
        state: state(get(r, h, "State")),
        zipCode: zip(get(r, h, "Zip")),
        phone: get(r, h, "Bus. Phone"),
        source,
      });
    }
  };
  await simple("Mortgagee List .xlsx", "Sheet1", "Mortgagee List");
  await simple("Sharepoint Mortgage List.xlsx", "Sheet1", "SharePoint Mortgage List");

  const items = [...out.values()];
  console.log(`Mortgagees: ${items.length}`);
  if (DRY) return;
  const sources = [...new Set(items.map((x) => x.source ?? ""))];
  await db.$transaction(
    async (tx) => {
      await tx.mortgagee.deleteMany({ where: { source: { in: sources } } });
      await tx.mortgagee.createMany({ data: items, skipDuplicates: true });
    },
    { timeout: 120_000 },
  );
}

// ---------------------------------------------------------------------------
// Carriers + personnel
// ---------------------------------------------------------------------------

const KEEP_UPPER = new Set(["LLC", "LP", "PLC", "AIG", "CNA", "FEMA", "QBE", "RLI", "UCPM", "AXA", "MS", "AD", "SNIH", "HJJ", "RTC", "MGT", "II", "AV", "USLI", "NGIC", "TUMI", "RPS", "US", "CRC", "RT", "SG", "AM", "IPFS", "AFCO", "XPT", "SES", "TWFG", "USG", "RSI", "CP", "AMC", "ACE", "USA", "NFIP"]);
/** Title-case names that arrive in ALL CAPS (AMS exports). */
function displayName(v: string): string {
  const s = v.replace(/\s+\d+$/, "").replace(/\s+/g, " ").trim();
  if (s !== s.toUpperCase()) return s;
  return s
    .split(" ")
    .map((w) => (KEEP_UPPER.has(w.replace(/[^A-Z]/g, "")) ? w : w.toLowerCase().replace(/[a-z]/, (ch) => ch.toUpperCase())))
    .join(" ")
    .replace(/\b(Of|And|The)\b/g, (m, _p, i) => (i === 0 ? m : m.toLowerCase()));
}
const STOP = /\b(the|inc|llc|co|corp|corporation|company|companies|ltd|limited|plc|lp|ins|insurance)\b/g;
const carrierKey = (v: string) => norm(displayName(v)).replace(STOP, " ").replace(/\s+/g, " ").trim();

const WHOLESALE =
  /brokerage|wholesale|general agency|insurance services|underwriters|underwriting|managers|managing general|(core|distinguished) programs|affluent insurance program|specialty lines|surplus lines|amwins|burns & wilcox|crc\b|rt specialty|ryan specialty|swett|bliss and glennon|myron steves|risk placement|xpt|worldwide facilities|brown (&|and) riding|ims london|u\.?s\.? risk|risc\b|sw\/risk|agency|associates|(risk transfer|xpt|mgt) partners|consulting|transguard|vacantexpress|storagefirst|propeller|coterie|attune|axiom|loan protector|summit/i;
/** Risk-bearing despite a name that reads like a broker. */
const CARRIER_OVERRIDE = /flood insurance program|fema|lloyd|capital partners|honeycomb/i;
const kindOf = (n: string): CompanyKind => (WHOLESALE.test(n) && !CARRIER_OVERRIDE.test(n) ? "wholesaler" : "carrier");
const NOT_A_MARKET = /premium fund|afco|ipfs|benchmark insurance group/i;

type CarrierIn = { name: string; kind: CompanyKind; parentCompany?: string; amBestRating?: string };

async function loadCarriers() {
  const dir = "08. BIG AI Insurance Carrier DB";
  const found = new Map<string, CarrierIn>();
  const add = (c: CarrierIn) => {
    const name = displayName(c.name);
    if (!name || NOT_A_MARKET.test(name)) return;
    const k = carrierKey(name);
    const prev = found.get(k);
    if (prev) {
      prev.amBestRating ||= c.amBestRating;
      prev.parentCompany ||= c.parentCompany;
      return;
    }
    found.set(k, { ...c, name });
  };

  // Top-level markets with in-force business (AMS "Markets" report).
  {
    const s = await sheets(path(dir, "Markets.xlsx"));
    const { h, rows } = body(s.get("Markets"), "Market");
    for (const r of rows) {
      const n = get(r, h, "Market");
      add({ name: n, kind: kindOf(n) });
    }
  }
  // Non-admitted issuing paper with AM Best ratings.
  {
    const s = await sheets(path(dir, "Non-Admitted Carriers Report (1).xlsx"));
    const { h, rows } = body(s.get("Summary"), "Issuing Paper");
    for (const r of rows) {
      add({
        name: get(r, h, "Issuing Paper"),
        kind: "carrier",
        parentCompany: displayName(get(r, h, "Top Level Carrier")),
        amBestRating: get(r, h, "AM Best Rating - Issuing Paper"),
      });
    }
  }
  // Contact list: companies + their people.
  const contactRows = csv(path(dir, "Benchmark Carrier Contact List 2026.csv"));
  const contacts = body(contactRows, "Name");
  for (const r of contacts.rows) {
    const n = get(r, contacts.h, "Company");
    if (n) add({ name: n, kind: kindOf(n) });
  }

  const people = contacts.rows
    .map((r) => {
      const full = get(r, contacts.h, "Name");
      const [first = "", ...rest] = full.split(" ");
      const phone = get(r, contacts.h, "Business %23").replace(/\s*ext\.?\s*$/i, "").replace(/^\(\)$/, "").trim();
      return {
        company: carrierKey(get(r, contacts.h, "Company")),
        firstName: first,
        lastName: rest.join(" "),
        email: get(r, contacts.h, "Email").toLowerCase(),
        phone: phone === "()" ? "" : phone,
        title: [get(r, contacts.h, "Title"), get(r, contacts.h, "Department")].filter((v, i, a) => v && v !== "0" && a.indexOf(v) === i).join(" · "),
      };
    })
    .filter((p) => p.email.includes("@") && p.company);

  console.log(
    `Carriers: ${found.size} (${[...found.values()].filter((c) => c.kind === "carrier").length} carriers, ${[...found.values()].filter((c) => c.kind === "wholesaler").length} wholesalers/MGAs), personnel: ${people.length}`,
  );
  if (args.includes("--verbose")) {
    for (const kind of ["carrier", "wholesaler"] as const) {
      console.log(`  ${kind}: ${[...found.values()].filter((c) => c.kind === kind).map((c) => c.name).join(" | ")}`);
    }
  }
  if (DRY) return;

  // Match existing rows by name so carriers seeded another way aren't duplicated.
  const existing = await db.carrier.findMany({ select: { id: true, name: true, kind: true } });
  const byKey = new Map(existing.map((c) => [carrierKey(c.name), c]));
  const idFor = new Map<string, number>();
  let created = 0;
  for (const [k, c] of found) {
    const hit = byKey.get(k);
    if (hit) {
      await db.carrier.update({
        where: { id: hit.id },
        data: {
          ...(c.amBestRating ? { amBestRating: c.amBestRating } : {}),
          ...(c.parentCompany ? { parentCompany: c.parentCompany } : {}),
        },
      });
      idFor.set(k, hit.id);
      continue;
    }
    const row = await db.carrier.upsert({
      where: { kind_identifier: { kind: c.kind, identifier: `ref:${k.replace(/ /g, "-")}` } },
      create: {
        identifier: `ref:${k.replace(/ /g, "-")}`,
        name: c.name,
        kind: c.kind,
        parentCompany: c.parentCompany ?? "",
        amBestRating: c.amBestRating ?? "",
      },
      update: { name: c.name, parentCompany: c.parentCompany ?? "", amBestRating: c.amBestRating ?? "" },
    });
    idFor.set(k, row.id);
    created++;
  }
  // Link issuing paper to its parent group when both are present.
  for (const [k, c] of found) {
    const parent = c.parentCompany ? idFor.get(carrierKey(c.parentCompany)) : undefined;
    const id = idFor.get(k);
    if (parent && id && parent !== id) await db.carrier.update({ where: { id }, data: { parentCompanyId: parent } });
  }

  let added = 0;
  for (const p of people) {
    const carrierId = idFor.get(p.company);
    if (!carrierId) continue;
    const hit = await db.carrierPersonnel.findFirst({ where: { carrierId, email: p.email } });
    const data = { firstName: p.firstName, lastName: p.lastName, phone: p.phone, title: p.title };
    if (hit) await db.carrierPersonnel.update({ where: { id: hit.id }, data });
    else {
      await db.carrierPersonnel.create({ data: { carrierId, email: p.email, ...data } });
      added++;
    }
  }
  console.log(`  created ${created} carriers, matched ${found.size - created}; added ${added} contacts`);
}

// ---------------------------------------------------------------------------

console.log(`${DRY ? "[dry run] " : ""}Reading ${ROOT}`);
if (want("lob")) await loadLinesOfBusiness();
if (want("classes")) await loadClassCodes();
if (want("mortgagees")) await loadMortgagees();
if (want("carriers")) await loadCarriers();
await db.$disconnect();
console.log("Done.");
