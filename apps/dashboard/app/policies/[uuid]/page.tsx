import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  CalendarClock,
  Mail,
  Receipt,
  ShieldCheck,
} from "lucide-react";

import { PageShell } from "@/components/page-shell";
import { DocumentsTab, LineTab } from "@/components/policy/line-sections";
import {
  formatDate,
  formatUSD,
  groupPolicyLines,
} from "@/components/policy/lines";
import { PolicyTabs } from "@/components/policy/policy-tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getPolicyByUuid } from "@/lib/actions/policies";

export const dynamic = "force-dynamic";

const TXN_VARIANT: Record<
  string,
  "default" | "secondary" | "outline" | "destructive"
> = {
  pending: "outline",
  in_force: "default",
  voided: "destructive",
  superseded: "outline",
};

export default async function PolicyDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ uuid: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { uuid } = await params;
  const { tab } = await searchParams;
  const policy = await getPolicyByUuid(uuid);
  if (!policy) notFound();

  // One tab per distinct line code: Package, property lines, GL, then others.
  const lines = groupPolicyLines(policy.linesOfBusiness);
  const tabValues = ["overview", ...lines.map((l) => l.tab), "documents"];
  const initialTab = tab && tabValues.includes(tab) ? tab : "overview";
  const documentCount = policy.submission?.documents.length ?? 0;

  const customerName =
    policy.customer.businessName ||
    `${policy.customer.firstName ?? ""} ${policy.customer.lastName ?? ""}`.trim() ||
    "Unnamed";

  const latestTxn = policy.transactions.find((t) => t.status === "in_force") ??
    policy.transactions[0];
  const policyStatus = latestTxn?.status ?? "pending";

  const totalPremium = policy.transactions.reduce(
    (sum, t) => sum + Number(t.premiumChange),
    0,
  );
  const totalFees = policy.transactions.reduce(
    (sum, t) => sum + Number(t.feeChange),
    0,
  );
  const totalTaxes = policy.transactions.reduce(
    (sum, t) => sum + Number(t.taxChange),
    0,
  );

  const buildingCount = policy.locations.reduce(
    (n, l) => n + l.buildings.length,
    0,
  );
  const coverageCount = policy.transactions.reduce(
    (n, t) => n + t.buildingCoverages.length,
    0,
  );

  return (
    <PageShell title="Policy">
      <div className="px-4 pt-5 lg:px-6">
        <Button
          variant="ghost"
          size="sm"
          className="-ml-2 self-start"
          nativeButton={false}
          render={<Link href="/" />}
        >
          <ArrowLeft data-icon="inline-start" />
          Inbox
        </Button>
      </div>

      <PolicyTabs initialTab={initialTab}>
        {/* Policies can carry many lines: scroll the strip sideways rather
            than wrap it, without a scrollbar sitting on the underline. */}
        <div className="overflow-x-auto pb-px [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <TabsList variant="line" className="min-w-max">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            {lines.map((line) => (
              <TabsTrigger key={line.tab} value={line.tab}>
                {line.name}
              </TabsTrigger>
            ))}
            <TabsTrigger value="documents">
              Documents
              {documentCount > 0 && ` (${documentCount})`}
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="overview" className="mt-6 space-y-4 pb-6">
          <div className="@container/header grid gap-4 @4xl/header:grid-cols-[1fr_auto]">
            <Card>
              <CardContent className="flex flex-col gap-4 py-5 @lg/header:flex-row @lg/header:items-center @lg/header:justify-between">
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <h2 className="text-2xl font-semibold tracking-tight">
                      {customerName}
                    </h2>
                    <Badge variant={TXN_VARIANT[policyStatus] ?? "outline"}>
                      {policyStatus.replace("_", " ")}
                    </Badge>
                  </div>
                  <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    <span className="flex items-center gap-1">
                      <ShieldCheck className="size-3.5" />
                      Policy{" "}
                      <span className="font-mono">{policy.policyNumber || "—"}</span>
                    </span>
                    <span>Carrier: {policy.carrier.name}</span>
                    <span className="flex items-center gap-1">
                      <CalendarClock className="size-3.5" />
                      {formatDate(policy.inceptionDate)} →{" "}
                      {formatDate(policy.expirationDate)}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {lines.map((line) => (
                      <Badge key={line.tab} variant="outline" className="text-xs">
                        {line.code}
                      </Badge>
                    ))}
                  </div>
                </div>
                <div className="flex gap-2">
                  {policy.submission && (
                    <Button
                      variant="outline"
                      size="sm"
                      nativeButton={false}
                      render={
                        <Link href={`/submissions/${policy.submission.uuid}`} />
                      }
                    >
                      <Mail data-icon="inline-start" />
                      View submission
                    </Button>
                  )}
                  <Button size="sm">Endorse</Button>
                </div>
              </CardContent>
            </Card>

            <div className="grid grid-cols-3 gap-3">
              <KpiTile
                icon={Receipt}
                label="Premium"
                value={formatUSD(totalPremium)}
                sub={`Fees ${formatUSD(totalFees)} · Tax ${formatUSD(totalTaxes)}`}
              />
              <KpiTile
                icon={Building2}
                label="Properties"
                value={`${policy.locations.length}`}
                sub={`${buildingCount} bldg${buildingCount === 1 ? "" : "s"}`}
              />
              <KpiTile
                icon={ShieldCheck}
                label="Coverages"
                value={`${coverageCount}`}
                sub={`${policy.transactions.length} txn${policy.transactions.length === 1 ? "" : "s"}`}
              />
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Locations</CardTitle>
              <CardDescription>
                Insured properties on this policy.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {policy.locations.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-16">#</TableHead>
                      <TableHead>Address</TableHead>
                      <TableHead>Named insured</TableHead>
                      <TableHead className="text-right">Buildings</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {policy.locations.map((l) => (
                      <TableRow key={l.id}>
                        <TableCell className="tabular-nums">{l.locationNumber}</TableCell>
                        <TableCell>
                          <div className="text-sm">
                            {[l.addressLine1, l.addressLine2].filter(Boolean).join(", ") || "—"}
                          </div>
                          <div className="text-muted-foreground text-xs">
                            {[l.city, [l.state, l.zipCode].filter(Boolean).join(" ")]
                              .filter(Boolean)
                              .join(", ")}
                            {l.county && ` · ${l.county} County`}
                          </div>
                        </TableCell>
                        <TableCell className="text-sm">{l.namedInsured || "—"}</TableCell>
                        <TableCell className="text-right tabular-nums">{l.buildings.length}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <p className="text-muted-foreground p-6 text-sm">
                  No locations on this policy yet.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Transaction history</CardTitle>
              <CardDescription>
                Every change to this policy is a row here.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Type</TableHead>
                    <TableHead>Effective</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Premium Δ</TableHead>
                    <TableHead className="text-right">Fees Δ</TableHead>
                    <TableHead className="text-right">Tax Δ</TableHead>
                    <TableHead className="text-right">Invoice</TableHead>
                    <TableHead>Reason</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {policy.transactions.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell>
                        <Badge variant="outline">
                          {t.transactionType.replace("_", " ")}
                        </Badge>
                      </TableCell>
                      <TableCell>{formatDate(t.effectiveDate)}</TableCell>
                      <TableCell>
                        <Badge variant={TXN_VARIANT[t.status] ?? "outline"}>
                          {t.status.replace("_", " ")}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatUSD(Number(t.premiumChange))}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatUSD(Number(t.feeChange))}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatUSD(Number(t.taxChange))}
                      </TableCell>
                      <TableCell className="text-right">
                        {t.invoice ? (
                          <span className="font-mono text-xs">
                            {t.invoice.invoiceNumber}
                          </span>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        {t.reason || t.description || "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {lines.map((line) => (
          <TabsContent key={line.tab} value={line.tab} className="mt-6 pb-6">
            <LineTab policy={policy} line={line} lines={lines} txn={latestTxn} />
          </TabsContent>
        ))}

        <TabsContent value="documents" className="mt-6 pb-6">
          <DocumentsTab submission={policy.submission} />
        </TabsContent>
      </PolicyTabs>
    </PageShell>
  );
}

function KpiTile({
  icon: Icon,
  label,
  value,
  sub,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <Card className="from-primary/5 to-card bg-linear-to-t shadow-xs">
      <CardContent className="flex h-full flex-col justify-between gap-2 px-4 py-4">
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
            {label}
          </span>
          <Icon className="text-muted-foreground size-4" />
        </div>
        <div>
          <div className="text-xl font-semibold tabular-nums">{value}</div>
          <div className="text-muted-foreground text-xs">{sub}</div>
        </div>
      </CardContent>
    </Card>
  );
}
