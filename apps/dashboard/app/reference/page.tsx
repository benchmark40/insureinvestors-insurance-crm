import Link from "next/link";
import { Library, Search } from "lucide-react";

import { db, type ClassCodeSystem, type Prisma } from "@insureinvestorsv2/db";

import { ListPage } from "@/components/list-page";
import { Badge } from "@/components/ui/badge";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAuth } from "@/lib/require-auth";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const TABS = [
  { key: "carriers", label: "Insurance carriers" },
  { key: "mortgagees", label: "Mortgagees" },
  { key: "classes", label: "Class codes" },
  { key: "lob", label: "Lines of business" },
] as const;
type Tab = (typeof TABS)[number]["key"];

const SYSTEMS: { key: ClassCodeSystem; label: string }[] = [
  { key: "iso_gl", label: "ISO GL" },
  { key: "iso_cp", label: "ISO property" },
  { key: "ncci", label: "NCCI (WC)" },
  { key: "naics", label: "NAICS" },
  { key: "sic", label: "SIC" },
];

const PAGE = 100;
const ci = "insensitive" as const;

type Search = { tab?: string; q?: string; system?: string; page?: string };

export default async function ReferencePage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireAuth();
  const sp = await searchParams;
  const tab: Tab = (TABS.find((t) => t.key === sp.tab)?.key ?? "carriers") as Tab;
  const q = (sp.q ?? "").trim().slice(0, 100);
  const system = (SYSTEMS.find((s) => s.key === sp.system)?.key ?? "iso_gl") as ClassCodeSystem;
  const page = Math.max(1, Number(sp.page) || 1);

  const [carriers, mortgagees, classes, lobs] = await Promise.all([
    db.carrier.count(),
    db.mortgagee.count(),
    db.classCode.count(),
    db.lineOfBusiness.count(),
  ]);
  const counts: Record<Tab, number> = { carriers, mortgagees, classes: classes, lob: lobs };

  const href = (p: Partial<Search>) => {
    const u = new URLSearchParams();
    const next = { tab, q, system: tab === "classes" ? system : undefined, ...p };
    for (const [k, v] of Object.entries(next)) if (v && !(k === "page" && v === "1")) u.set(k, String(v));
    return `/reference?${u}`;
  };

  let body: React.ReactNode;
  let total = 0;
  if (tab === "carriers") {
    const where: Prisma.CarrierWhereInput = q
      ? { OR: [{ name: { contains: q, mode: ci } }, { parentCompany: { contains: q, mode: ci } }, { naic: { startsWith: q } }] }
      : {};
    total = await db.carrier.count({ where });
    const rows = await db.carrier.findMany({
      where,
      orderBy: [{ kind: "asc" }, { name: "asc" }],
      skip: (page - 1) * PAGE,
      take: PAGE,
      include: { _count: { select: { personnel: true, policies: true } } },
    });
    body = (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Company</TableHead>
            <TableHead>Type</TableHead>
            <TableHead>Parent / group</TableHead>
            <TableHead>NAIC</TableHead>
            <TableHead>AM Best</TableHead>
            <TableHead className="text-right">Contacts</TableHead>
            <TableHead className="text-right">Policies</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((c) => (
            <TableRow key={c.id}>
              <TableCell className="font-medium">{c.name}</TableCell>
              <TableCell>
                <Badge variant="outline">{c.kind === "carrier" ? "Carrier" : "Wholesaler / MGA"}</Badge>
              </TableCell>
              <TableCell className="text-muted-foreground text-sm">{c.parentCompany || "—"}</TableCell>
              <TableCell className="font-mono text-xs">{c.naic || "—"}</TableCell>
              <TableCell>{c.amBestRating || "—"}</TableCell>
              <TableCell className="text-right tabular-nums">{c._count.personnel}</TableCell>
              <TableCell className="text-right tabular-nums">{c._count.policies}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  } else if (tab === "mortgagees") {
    const where: Prisma.MortgageeWhereInput = q
      ? {
          OR: [
            { payee: { contains: q, mode: ci } },
            { city: { contains: q, mode: ci } },
            { addressLine1: { contains: q, mode: ci } },
            { zipCode: { startsWith: q } },
          ],
        }
      : {};
    total = await db.mortgagee.count({ where });
    const rows = await db.mortgagee.findMany({ where, orderBy: { payee: "asc" }, skip: (page - 1) * PAGE, take: PAGE });
    body = (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Mortgagee clause</TableHead>
            <TableHead>Mailing address</TableHead>
            <TableHead>Type</TableHead>
            <TableHead>Phone / fax</TableHead>
            <TableHead>Source</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((m) => (
            <TableRow key={m.id}>
              <TableCell className="font-medium whitespace-normal">{m.payee}</TableCell>
              <TableCell className="text-muted-foreground text-sm whitespace-normal">
                {[m.addressLine1, m.addressLine2, [m.city, [m.state, m.zipCode].filter(Boolean).join(" ")].filter(Boolean).join(", ")]
                  .filter(Boolean)
                  .join(", ") || "—"}
              </TableCell>
              <TableCell className="text-sm">{m.interestType}</TableCell>
              <TableCell className="text-sm">
                {m.phone || "—"}
                {m.fax && <span className="text-muted-foreground block text-xs">Fax {m.fax}</span>}
              </TableCell>
              <TableCell className="text-muted-foreground text-xs">{m.source}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  } else if (tab === "classes") {
    const words = q.split(/\s+/).filter(Boolean).slice(0, 5);
    const where: Prisma.ClassCodeWhereInput = {
      system,
      ...(q
        ? /^\d+$/.test(q)
          ? { code: { startsWith: q } }
          : { AND: words.map((w) => ({ OR: [{ description: { contains: w, mode: ci } }, { industry: { contains: w, mode: ci } }] })) }
        : {}),
    };
    total = await db.classCode.count({ where });
    const rows = await db.classCode.findMany({ where, orderBy: [{ code: "asc" }, { description: "asc" }], skip: (page - 1) * PAGE, take: PAGE });
    const showBasis = system === "iso_gl";
    const showHazard = system === "ncci";
    body = (
      <>
        <div className="flex flex-wrap gap-1.5 border-b px-4 py-3 lg:px-6">
          {SYSTEMS.map((s) => (
            <Link
              key={s.key}
              href={href({ system: s.key, page: "1" })}
              className={cn(
                "rounded-[8px] border px-2.5 py-1 text-xs font-medium",
                s.key === system ? "border-[#07092D] bg-[#07092D] text-white dark:border-[#19C19E] dark:bg-[#19C19E] dark:text-[#07092D]" : "text-muted-foreground hover:bg-accent",
              )}
            >
              {s.label}
            </Link>
          ))}
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-24">Code</TableHead>
              <TableHead>Description</TableHead>
              <TableHead>Industry</TableHead>
              {showBasis && <TableHead>Premium basis</TableHead>}
              {showHazard && <TableHead>Hazard group</TableHead>}
              <TableHead>Crosswalk</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((c) => (
              <TableRow key={c.id} className={cn(!c.isActive && "opacity-50")}>
                <TableCell className="font-mono text-xs">{c.code}</TableCell>
                <TableCell className="whitespace-normal">
                  {c.description}
                  {!c.isActive && <span className="text-muted-foreground ml-1 text-xs">(hidden)</span>}
                </TableCell>
                <TableCell className="text-muted-foreground text-sm whitespace-normal">{c.industry || "—"}</TableCell>
                {showBasis && <TableCell className="text-sm">{c.premiumBasis || "—"}</TableCell>}
                {showHazard && <TableCell className="text-sm">{c.hazardGroup || "—"}</TableCell>}
                <TableCell className="text-muted-foreground text-xs whitespace-normal">
                  {[
                    ["NAICS", c.naics],
                    ["SIC", c.sic],
                    ["GL", c.isoGl],
                    ["CP", c.isoCp],
                    ["NCCI", c.ncci],
                  ]
                    .filter(([, v]) => v)
                    .map(([k, v]) => `${k} ${v}`)
                    .join(" · ") || "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </>
    );
  } else {
    const where: Prisma.LineOfBusinessWhereInput = q
      ? {
          OR: [
            { code: { contains: q, mode: ci } },
            { description: { contains: q, mode: ci } },
            { dataEntry: { contains: q, mode: ci } },
            { application: { contains: q, mode: ci } },
          ],
        }
      : {};
    total = await db.lineOfBusiness.count({ where });
    const rows = await db.lineOfBusiness.findMany({
      where,
      orderBy: [{ typeOfBusiness: "asc" }, { description: "asc" }],
      skip: (page - 1) * PAGE,
      take: PAGE,
    });
    body = (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-24">Code</TableHead>
            <TableHead>Line of business</TableHead>
            <TableHead>Data entry</TableHead>
            <TableHead>Application</TableHead>
            <TableHead>Type of business</TableHead>
            <TableHead>Income group</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((l) => (
            <TableRow key={l.code}>
              <TableCell className="font-mono text-xs">{l.code}</TableCell>
              <TableCell className="font-medium">{l.description}</TableCell>
              <TableCell className="text-sm">{l.dataEntry || "—"}</TableCell>
              <TableCell className="text-muted-foreground text-sm whitespace-normal">{l.application || "—"}</TableCell>
              <TableCell className="text-sm">{l.typeOfBusiness || "—"}</TableCell>
              <TableCell className="text-muted-foreground text-sm">{l.incomeGroup || "—"}</TableCell>
              <TableCell>
                <Badge variant={l.isActive ? "default" : "outline"}>{l.isActive ? "Active" : "Inactive"}</Badge>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  }

  const pages = Math.max(1, Math.ceil(total / PAGE));
  const empty = counts[tab] === 0;

  return (
    <ListPage
      title="Reference data"
      description="Carriers, mortgagees, class codes and lines of business used across submissions and policies."
    >
      <nav className="flex flex-wrap gap-1 border-b px-4 lg:px-6" aria-label="Reference lists">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/reference?tab=${t.key}`}
            aria-current={t.key === tab ? "page" : undefined}
            className={cn(
              "-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium",
              t.key === tab ? "border-[#19C19E] text-foreground" : "text-muted-foreground hover:text-foreground border-transparent",
            )}
          >
            {t.label}
            <span className="text-muted-foreground text-xs tabular-nums">{counts[t.key].toLocaleString("en-US")}</span>
          </Link>
        ))}
      </nav>

      {empty ? (
        <div className="px-6 py-10">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Library />
              </EmptyMedia>
              <EmptyTitle>Not loaded yet</EmptyTitle>
              <EmptyDescription>
                Load the agency&apos;s reference workbooks with{" "}
                <code className="bg-muted rounded px-1 py-0.5 text-xs">bun run --cwd apps/dashboard load:reference &quot;&lt;BIG AI DATABASE folder&gt;&quot;</code>
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      ) : (
        <>
          <form method="get" action="/reference" className="flex items-center gap-2 border-b px-4 py-3 lg:px-6">
            <input type="hidden" name="tab" value={tab} />
            {tab === "classes" && <input type="hidden" name="system" value={system} />}
            <div className="relative max-w-md flex-1">
              <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
              <input
                name="q"
                defaultValue={q}
                aria-label="Search"
                placeholder={
                  tab === "classes" ? "Search by code or description" : tab === "mortgagees" ? "Search lender, city or ZIP" : tab === "lob" ? "Search code or line" : "Search carrier, group or NAIC"
                }
                className="border-input focus-visible:border-[#19C19E] focus-visible:ring-[#19C19E]/20 h-9 w-full rounded-[8px] border bg-transparent pr-3 pl-8 text-sm outline-none focus-visible:ring-3"
              />
            </div>
            <span className="text-muted-foreground text-sm tabular-nums">
              {total.toLocaleString("en-US")} {total === 1 ? "result" : "results"}
            </span>
          </form>
          <div className="overflow-x-auto">{body}</div>
          {pages > 1 && (
            <div className="flex items-center justify-between border-t px-4 py-3 text-sm lg:px-6">
              <span className="text-muted-foreground">
                Page {page} of {pages}
              </span>
              <div className="flex gap-2">
                {page > 1 && (
                  <Link className="hover:bg-accent rounded-[8px] border px-3 py-1" href={href({ page: String(page - 1) })}>
                    Previous
                  </Link>
                )}
                {page < pages && (
                  <Link className="hover:bg-accent rounded-[8px] border px-3 py-1" href={href({ page: String(page + 1) })}>
                    Next
                  </Link>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </ListPage>
  );
}
