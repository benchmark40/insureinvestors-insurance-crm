/**
 * Value parsing for imports. Pure functions, safe in the browser and server.
 */

/** "2026-03-01", "3/1/2026", "03/01/26", or an Excel serial day number → "YYYY-MM-DD". */
export function parseDate(v: string | undefined): string | null {
  if (!v) return null;
  const s = v.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (m) {
    let y = Number(m[3]);
    if (y < 100) y += y < 70 ? 2000 : 1900;
    return iso(y, Number(m[1]), Number(m[2]));
  }
  if (/^\d{4,6}(\.\d+)?$/.test(s)) {
    // Excel serial date (1900 system)
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(+s) * 86400000);
    return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  return null;
}

function iso(y: number, mo: number, d: number): string | null {
  if (!(y > 1900 && y < 2200 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** "$1,234.50", "(120.00)", "1234.5" → number. */
export function parseMoney(v: string | undefined): number | null {
  if (!v) return null;
  const s = v.trim();
  const neg = /^\(.*\)$/.test(s) || s.startsWith("-");
  const n = Number(s.replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(n) || s.replace(/[^0-9]/g, "") === "") return null;
  return neg ? -n : n;
}

const CARRIER_NOISE = new Set([
  "insurance", "ins", "company", "co", "inc", "incorporated", "corp", "corporation", "the", "llc", "ltd",
]);

/** Loose key for matching carrier names ("Hartford Fire Insurance Company" → "hartford fire"). */
export function carrierKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !CARRIER_NOISE.has(w))
    .join(" ");
}

/**
 * Key for matching a person: "Foty, Jivar", "Chavez, Joseph -JOSECH" and
 * "Jivar Foty" all reduce to the same sorted token string.
 */
export function personKey(name: string): string {
  const cleaned = name
    .replace(/\s-\s?[A-Z0-9]{2,}$/i, "") // trailing AMS360 code: "-JOSECH"
    .toLowerCase()
    .replace(/[^a-z ,]/g, " ");
  return cleaned
    .split(/[\s,]+/)
    .filter((w) => w.length > 1)
    .sort()
    .join(" ");
}

/** Customer key used when there's no customer number. */
export function nameKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

const BUSINESS_WORDS =
  /\b(llc|l\.l\.c|inc|corp|co|company|ltd|lp|llp|pllc|trust|group|holdings|properties|property|partners|partnership|investments?|enterprises?|associates|management|realty|homes|church|association|services|bank|fund|ventures|capital|series|dba)\b/i;

/** "Smith, John" with no business words looks like a person. */
export function looksPersonal(name: string): boolean {
  return /^[A-Za-z'.\- ]+,\s*[A-Za-z'.\- ]+$/.test(name.trim()) && !BUSINESS_WORDS.test(name);
}

/** Split "Last, First" into parts; anything else is returned as last name. */
export function splitPersonName(name: string): { firstName: string; lastName: string } {
  const [last = "", first] = name.split(",").map((s) => s.trim());
  return first ? { firstName: first, lastName: last } : { firstName: "", lastName: name.trim() };
}

/** AMS360 line-of-business codes → our short codes + readable names. */
const LOB: Record<string, [code: string, name: string]> = {
  CGL: ["GL", "General Liability"],
  BOPGL: ["GL", "General Liability (BOP)"],
  GL: ["GL", "General Liability"],
  PROP: ["PROP", "Commercial Property"],
  BOPPR: ["PROP", "Property (BOP)"],
  BOP: ["BOP", "Business Owners Policy"],
  CPKGE: ["PKG", "Commercial Package"],
  PKG: ["PKG", "Commercial Package"],
  AUTOB: ["AUTO", "Commercial Auto"],
  AUTOP: ["PAUTO", "Personal Auto"],
  WORK: ["WC", "Workers Compensation"],
  WC: ["WC", "Workers Compensation"],
  CUMBR: ["UMB", "Commercial Umbrella"],
  UMBRC: ["UMB", "Commercial Umbrella"],
  PUMBR: ["PUMB", "Personal Umbrella"],
  UMBRP: ["PUMB", "Personal Umbrella"],
  EXLIA: ["XS", "Excess Liability"],
  CRIM: ["CRIME", "Crime"],
  CRIME: ["CRIME", "Crime"],
  INMRC: ["IM", "Inland Marine"],
  FLOOD: ["FLOOD", "Flood"],
  HOME: ["HOME", "Homeowners"],
  DFIRE: ["DFIRE", "Dwelling Fire"],
  WIND: ["WIND", "Windstorm"],
  EQ: ["EQ", "Earthquake"],
  PROF: ["PL", "Professional Liability"],
  EO: ["EO", "Errors & Omissions"],
  DO: ["DO", "Directors & Officers"],
  EPLI: ["EPLI", "Employment Practices"],
  CYBER: ["CYBER", "Cyber"],
  BLDRK: ["BR", "Builders Risk"],
  BR: ["BR", "Builders Risk"],
  LIQUOR: ["LIQ", "Liquor Liability"],
  BOND: ["BOND", "Bond"],
  SURETY: ["BOND", "Surety Bond"],
};

/** "CGL,CPKGE,PROP" → three lines. Unknown codes keep their own text. */
export function parseLobs(v: string | undefined): { code: string; name: string }[] {
  if (!v) return [];
  const seen = new Set<string>();
  const out: { code: string; name: string }[] = [];
  for (const raw of v.split(/[,;/]+/)) {
    const t = raw.trim();
    if (!t) continue;
    const hit = LOB[t.toUpperCase().replace(/[^A-Z]/g, "")];
    const line = hit
      ? { code: hit[0], name: hit[1] }
      : { code: t.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12) || "OTHER", name: t };
    const k = `${line.code}|${line.name}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push(line);
    }
  }
  return out;
}

export type StatusOutcome = "in_force" | "voided" | "superseded" | "skip";

/** AMS360 policy status → what we do with the row's policy. */
export function policyStatus(v: string | undefined): StatusOutcome {
  const s = (v ?? "").toLowerCase();
  if (/quote|not\s*taken|declin|lost|prospect/.test(s)) return "skip";
  if (/cancel/.test(s)) return "voided";
  if (/renewed|rewritten|replaced/.test(s) && !/non/.test(s)) return "superseded";
  return "in_force";
}
