import { db, type Mortgagee } from "@insureinvestorsv2/db";
import {
  getMortgageeByName,
  searchMortgagees as searchBundledList,
  type MortgageeSuggestion,
} from "@insureinvestorsv2/lib/src/mortgagees";

/**
 * Mortgagee lookups read the Mortgagee table (loaded by
 * scripts/load-reference.ts). Until that table is loaded, they fall back to
 * the clause list bundled with @insureinvestorsv2/lib.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const join = (parts: string[], sep: string) => parts.map((p) => p.trim()).filter(Boolean).join(sep);

function isaoa(suffix: string): string {
  const m = /isaoa(\s*[/&]\s*atima)?/i.exec(suffix);
  if (!m) return "";
  return m[1] ? "ISAOA/ATIMA" : "ISAOA";
}

export function toSuggestion(m: Mortgagee): MortgageeSuggestion {
  const street = join([m.addressLine1, m.addressLine2], " ");
  const mailingAddress = join([street, join([m.city, join([m.state, m.zipCode], " ")], ", ")], ", ");
  const d = m.lastVerified;
  return {
    name: m.payee,
    lenderName: m.name,
    isaoaAtima: isaoa(m.clauseSuffix),
    clause: join([m.payee, mailingAddress], ", "),
    mailingAddress,
    address: street,
    city: m.city,
    state: m.state,
    zipCode: m.zipCode,
    phone: m.phone,
    fax: m.fax,
    email: m.email,
    contactName: "",
    lastVerified: d ? `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}` : "",
  };
}

let loaded: boolean | null = null;
async function tableLoaded(): Promise<boolean> {
  if (loaded) return true;
  loaded = (await db.mortgagee.count({ take: 1 })) > 0;
  return loaded;
}

/** Name or city search. The curated clause list ranks first, then name prefix matches. */
export async function searchMortgageeRecords(query: string, limit = 20): Promise<MortgageeSuggestion[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  if (!(await tableLoaded())) return searchBundledList(q);
  const rows = await db.mortgagee.findMany({
    where: {
      isActive: true,
      OR: [
        { payee: { contains: q, mode: "insensitive" } },
        { city: { contains: q, mode: "insensitive" } },
        { addressLine1: { contains: q, mode: "insensitive" } },
      ],
    },
    take: 200,
  });
  const lower = q.toLowerCase();
  const rank = (m: Mortgagee) =>
    (m.payee.toLowerCase().startsWith(lower) ? 0 : m.payee.toLowerCase().includes(lower) ? 1 : 2) * 2 +
    (m.source === "Mortgagee Clause List" ? 0 : 1);
  return rows
    .sort((a, b) => rank(a) - rank(b) || a.payee.localeCompare(b.payee))
    .slice(0, limit)
    .map(toSuggestion);
}

/** Full records for the payee names stored on locations (exact, case-insensitive). */
export async function mortgageesByPayee(names: string[]): Promise<Map<string, MortgageeSuggestion>> {
  const wanted = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
  const out = new Map<string, MortgageeSuggestion>();
  if (wanted.length === 0) return out;
  if (await tableLoaded()) {
    const rows = await db.mortgagee.findMany({
      where: { OR: wanted.map((payee) => ({ payee: { equals: payee, mode: "insensitive" as const } })) },
      orderBy: { source: "asc" },
    });
    for (const r of rows) {
      const k = r.payee.toLowerCase();
      // Prefer the clause list when the same payee appears in several workbooks.
      if (!out.has(k) || r.source === "Mortgagee Clause List") out.set(k, toSuggestion(r));
    }
  }
  for (const n of wanted) {
    const k = n.toLowerCase();
    if (!out.has(k)) {
      const m = getMortgageeByName(n);
      if (m) out.set(k, m);
    }
  }
  return out;
}

export const lookupMortgagee = (map: Map<string, MortgageeSuggestion>, name: string) =>
  map.get(name.trim().toLowerCase()) ?? null;
