"use server";

import { db, type ClassCodeSystem } from "@insureinvestorsv2/db";

import { requireAuth } from "@/lib/require-auth";

const SYSTEMS: ReadonlySet<string> = new Set(["iso_gl", "iso_cp", "naics", "sic", "ncci"]);

export type ClassCodeOption = {
  /** "91580 General contractor - executive supervision" — the stored value. */
  value: string;
  code: string;
  description: string;
  premiumBasis: string;
};

/**
 * Class-code typeahead over the ClassCode reference table. Code-prefix matches
 * rank first, then description matches. Inactive (hidden) codes are skipped.
 */
export async function searchClassCodes(query: string, system: string, limit = 12): Promise<ClassCodeOption[]> {
  await requireAuth();
  const q = query.trim();
  if (!SYSTEMS.has(system)) return [];
  const sys = system as ClassCodeSystem;
  const words = q.split(/\s+/).filter(Boolean).slice(0, 5);
  const isCode = /^\d+$/.test(q);
  const rows = await db.classCode.findMany({
    where: {
      system: sys,
      isActive: true,
      ...(q === ""
        ? {}
        : isCode
          ? { code: { startsWith: q } }
          : { AND: words.map((w) => ({ OR: [{ description: { contains: w, mode: "insensitive" as const } }, { code: { startsWith: w } }] })) }),
    },
    orderBy: [{ code: "asc" }],
    take: q === "" ? limit : 200,
  });
  const lower = q.toLowerCase();
  const rank = (d: string) => (d.toLowerCase().startsWith(lower) ? 0 : 1);
  const seen = new Set<string>();
  return rows
    .sort((a, b) => (isCode ? 0 : rank(a.description) - rank(b.description)) || a.code.localeCompare(b.code))
    .map((r) => ({ value: `${r.code} ${r.description}`, code: r.code, description: r.description, premiumBasis: r.premiumBasis }))
    .filter((o) => (seen.has(o.value) ? false : (seen.add(o.value), true)))
    .slice(0, limit);
}
