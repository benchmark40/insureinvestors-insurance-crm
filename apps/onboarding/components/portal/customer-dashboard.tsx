"use client";

/**
 * Customer dashboard for the client portal. Layout follows the "INSURE
 * INVESTORS FINAL" dashboard mockups (KPI cards, filter bar, pill tabs,
 * grey-header tables, dotted status chips), adapted for a policyholder: only
 * their own submissions, presented proposals and policies — no broker-only
 * columns. Styles: app/portal/dashboard.css (.cdash, Benchmark Design System).
 */

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  Building2,
  Check,
  FileText,
  Plus,
  Search,
  ShieldCheck,
  Wallet,
} from "lucide-react";

import { LINES_OF_BUSINESS } from "@insureinvestorsv2/lib/src/constants/lines-of-business";

import { SUBMISSION_STATUS } from "@/components/submission-status-badge";
import type {
  CustomerDashboard as DashboardData,
  DashboardSubmission,
} from "@/lib/actions/client";

type Tab = "submissions" | "proposals" | "policies";
type Tone = "neutral" | "info" | "success" | "warning" | "danger";

const LOB_LABEL: Record<string, string> = Object.fromEntries(
  LINES_OF_BUSINESS.map((l) => [l.code, l.label]),
);
const lobLabels = (codes: string[]) =>
  codes.length ? codes.map((c) => LOB_LABEL[c] ?? c).join(", ") : "—";

const SUBMISSION_TONE: Record<string, Tone> = {
  draft: "neutral",
  ready: "info",
  sent: "info",
  partial: "info",
  quoted: "success",
  bound: "success",
  declined: "danger",
  lost: "neutral",
  expired: "neutral",
};
const PROPOSAL_STATUS: Record<string, { label: string; tone: Tone }> = {
  presented: { label: "Ready for review", tone: "warning" },
  accepted: { label: "Accepted", tone: "success" },
  declined: { label: "Declined", tone: "danger" },
  expired: { label: "Expired", tone: "neutral" },
};
const POLICY_STATUS: Record<string, { label: string; tone: Tone }> = {
  active: { label: "Active", tone: "success" },
  upcoming: { label: "Upcoming", tone: "warning" },
  expired: { label: "Expired", tone: "neutral" },
};
/** Submission statuses that mean "with Benchmark, not yet decided". */
const IN_REVIEW = new Set(["ready", "sent", "partial", "quoted"]);

const money = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const fmtDate = (iso: string | null) => {
  if (!iso) return "—";
  const [y = 1970, m = 1, d = 1] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};
const initials = (name: string) =>
  name
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "—";

function Chip({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return <span className={`chip chip--${tone}`}>{children}</span>;
}

function Kpi({
  label,
  value,
  meta,
  icon,
}: {
  label: string;
  value: string | number;
  meta: string;
  icon: React.ReactNode;
}) {
  return (
    <section className="kpi" aria-label={label}>
      <div className="kpi__top">
        <span className="kpi__label">{label}</span>
        <span className="kpi__ic" aria-hidden="true">
          {icon}
        </span>
      </div>
      <div className="kpi__value">{value}</div>
      <div className="kpi__meta">{meta}</div>
    </section>
  );
}

function Empty({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="cempty">
      <b>{title}</b>
      {children}
    </div>
  );
}

export function CustomerDashboard({
  data,
  justSubmitted,
}: {
  data: DashboardData;
  justSubmitted: DashboardSubmission | null;
}) {
  const { submissions, proposals, policies } = data;
  const [tab, setTab] = useState<Tab>("submissions");
  const [status, setStatus] = useState("");
  const [lob, setLob] = useState("");
  const [q, setQ] = useState("");

  /* ---- KPIs ---- */
  const inReview = submissions.filter((s) => IN_REVIEW.has(s.status)).length;
  const readyProposals = proposals.filter((p) => p.status === "presented");
  const proposedPremium = readyProposals.reduce((n, p) => n + p.totalPremium, 0);
  const activePolicies = policies.filter((p) => p.status === "active");
  const nextRenewal = activePolicies
    .map((p) => p.expirationDate)
    .sort()[0];
  const properties = submissions.reduce((n, s) => n + s.properties, 0);

  /* ---- filters ---- */
  const statusOptions: { value: string; label: string }[] =
    tab === "submissions"
      ? Array.from(new Set(submissions.map((s) => s.status))).map((v) => ({
          value: v,
          label: SUBMISSION_STATUS[v]?.label ?? v,
        }))
      : tab === "proposals"
        ? Array.from(new Set(proposals.map((p) => p.status))).map((v) => ({
            value: v,
            label: PROPOSAL_STATUS[v]?.label ?? v,
          }))
        : Array.from(new Set(policies.map((p) => p.status))).map((v) => ({
            value: v,
            label: POLICY_STATUS[v]?.label ?? v,
          }));

  const needle = q.trim().toLowerCase();
  const matches = (...fields: string[]) =>
    !needle || fields.some((f) => f.toLowerCase().includes(needle));

  const rows = useMemo(() => {
    if (tab === "submissions")
      return submissions.filter(
        (s) =>
          (!status || s.status === status) &&
          (!lob || s.lines.includes(lob)) &&
          matches(s.namedInsured, s.ref),
      );
    if (tab === "proposals")
      return proposals.filter(
        (p) =>
          (!status || p.status === status) &&
          matches(p.namedInsured, p.ref, ...p.carriers),
      );
    return policies.filter(
      (p) =>
        (!status || p.status === status) &&
        (!lob || p.lines.includes(lob)) &&
        matches(p.policyNumber, p.carrier),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, status, lob, needle, submissions, proposals, policies]);

  function switchTab(t: Tab) {
    setTab(t);
    setStatus(""); // status values differ per tab
  }

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "submissions", label: "Submissions", count: submissions.length },
    { id: "proposals", label: "Proposals", count: proposals.length },
    { id: "policies", label: "Policies", count: policies.length },
  ];
  const filtered = status !== "" || lob !== "" || needle !== "";

  return (
    <div className="cdash">
      <header className="cdash__head">
        <div>
          <h1 className="cdash__title">Your dashboard</h1>
          <p className="cdash__sub">
            Track your submissions, review proposals and see your active coverage.
          </p>
        </div>
        <Link href="/" className="cdash__btn">
          <Plus size={16} aria-hidden="true" />
          New quote
        </Link>
      </header>

      {justSubmitted && (
        <div className="cdash__banner" role="status">
          <span className="cdash__banner-ic" aria-hidden="true">
            <Check size={16} strokeWidth={3} />
          </span>
          <span>
            Your submission <b>{justSubmitted.namedInsured}</b> (ref {justSubmitted.ref}) is
            in. A Benchmark advisor will review it and send firm numbers within one
            business day.
          </span>
        </div>
      )}

      <div className="cdash__kpis">
        <Kpi
          label="Submissions"
          value={submissions.length}
          meta={`${inReview} in review`}
          icon={<FileText size={18} />}
        />
        <Kpi
          label="Proposals"
          value={proposals.length}
          meta={
            readyProposals.length
              ? `${readyProposals.length} ready for review · ${money(proposedPremium)}`
              : "None waiting on you"
          }
          icon={<Wallet size={18} />}
        />
        <Kpi
          label="Active policies"
          value={activePolicies.length}
          meta={nextRenewal ? `Next renewal ${fmtDate(nextRenewal)}` : "—"}
          icon={<ShieldCheck size={18} />}
        />
        <Kpi
          label="Properties"
          value={properties}
          meta={`across ${submissions.length} submission${submissions.length === 1 ? "" : "s"}`}
          icon={<Building2 size={18} />}
        />
      </div>

      <section className="cdash__panel" aria-label="Your records">
        <div className="cdash__bar">
          <div className="cdash__tabs" role="tablist" aria-label="Record type">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`ctab-${t.id}`}
                aria-selected={tab === t.id}
                aria-controls="cdash-table"
                className="ctab"
                onClick={() => switchTab(t.id)}
              >
                {t.label}
                <span className="ctab__n">{t.count}</span>
              </button>
            ))}
          </div>

          <div className="cdash__filters">
            <label className="cfield">
              <span className="sr-only">Status</span>
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">All statuses</option>
                {statusOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            {tab !== "proposals" && (
              <label className="cfield">
                <span className="sr-only">Policy type</span>
                <select value={lob} onChange={(e) => setLob(e.target.value)}>
                  <option value="">All policy types</option>
                  {LINES_OF_BUSINESS.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="cfield">
              <span className="sr-only">Search</span>
              <Search size={15} className="cfield__ic" aria-hidden="true" />
              <input
                type="search"
                placeholder="Search name or ref…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
          </div>
        </div>

        <div
          className="ctable-wrap"
          id="cdash-table"
          role="tabpanel"
          aria-labelledby={`ctab-${tab}`}
        >
          {tab === "submissions" && (
            <SubmissionsTable rows={rows as typeof submissions} filtered={filtered} />
          )}
          {tab === "proposals" && (
            <ProposalsTable rows={rows as typeof proposals} filtered={filtered} />
          )}
          {tab === "policies" && (
            <PoliciesTable rows={rows as typeof policies} filtered={filtered} />
          )}
        </div>
      </section>
    </div>
  );
}

function NameCell({ name, sub }: { name: string; sub?: string }) {
  return (
    <div className="cname">
      <span className="cname__av" aria-hidden="true">
        {initials(name)}
      </span>
      <span>
        <span className="cname__t">{name}</span>
        {sub && <span className="cname__s"> · {sub}</span>}
      </span>
    </div>
  );
}

function SubmissionsTable({
  rows,
  filtered,
}: {
  rows: DashboardData["submissions"];
  filtered: boolean;
}) {
  if (!rows.length)
    return filtered ? (
      <Empty title="No submissions match">Try clearing the filters.</Empty>
    ) : (
      <Empty title="No submissions yet">
        Start a quote and it will show up here with its status.
      </Empty>
    );
  return (
    <table className="ctable">
      <thead>
        <tr>
          <th>Ref</th>
          <th>Named insured</th>
          <th>Policy type</th>
          <th className="num">Properties</th>
          <th>Effective</th>
          <th>Submitted</th>
          <th>Status</th>
          <th>
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((s) => (
          <tr key={s.uuid}>
            <td className="ref">{s.ref}</td>
            <td>
              <NameCell name={s.namedInsured} />
            </td>
            <td className="muted">{lobLabels(s.lines)}</td>
            <td className="num">{s.properties}</td>
            <td className="muted">{fmtDate(s.effectiveDate)}</td>
            <td className="muted">{fmtDate(s.createdAt)}</td>
            <td>
              <Chip tone={SUBMISSION_TONE[s.status] ?? "neutral"}>
                {SUBMISSION_STATUS[s.status]?.label ?? s.status}
              </Chip>
            </td>
            <td className="num">
              <Link className="clink" href={`/portal/submissions/${s.uuid}`}>
                View <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ProposalsTable({
  rows,
  filtered,
}: {
  rows: DashboardData["proposals"];
  filtered: boolean;
}) {
  if (!rows.length)
    return filtered ? (
      <Empty title="No proposals match">Try clearing the filters.</Empty>
    ) : (
      <Empty title="No proposals yet">
        When your advisor has quotes ready, your proposal will appear here to review and accept.
      </Empty>
    );
  return (
    <table className="ctable">
      <thead>
        <tr>
          <th>Ref</th>
          <th>Created</th>
          <th>Effective</th>
          <th className="num">Annual premium</th>
          <th>Named insured</th>
          <th>Carrier</th>
          <th>Status</th>
          <th>
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => {
          const st = PROPOSAL_STATUS[p.status] ?? { label: p.status, tone: "neutral" as Tone };
          return (
            <tr key={p.token}>
              <td className="ref">{p.ref}</td>
              <td className="muted">{fmtDate(p.createdAt)}</td>
              <td className="muted">{fmtDate(p.effectiveDate)}</td>
              <td className="num">{money(p.totalPremium)}</td>
              <td>
                <NameCell name={p.namedInsured} />
              </td>
              <td className="muted">{p.carriers.join(", ") || "—"}</td>
              <td>
                <Chip tone={st.tone}>{st.label}</Chip>
              </td>
              <td className="num">
                <Link className="clink" href={`/proposal/${p.token}`}>
                  Review <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function PoliciesTable({
  rows,
  filtered,
}: {
  rows: DashboardData["policies"];
  filtered: boolean;
}) {
  if (!rows.length)
    return filtered ? (
      <Empty title="No policies match">Try clearing the filters.</Empty>
    ) : (
      <Empty title="No policies yet">
        Once you accept a proposal and coverage is bound, your policies will show here.
      </Empty>
    );
  return (
    <table className="ctable">
      <thead>
        <tr>
          <th>Policy #</th>
          <th>Carrier</th>
          <th>Policy type</th>
          <th>Effective</th>
          <th>Expires</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => {
          const st = POLICY_STATUS[p.status] ?? { label: p.status, tone: "neutral" as Tone };
          return (
            <tr key={p.uuid}>
              <td className="ref">{p.policyNumber || "Pending"}</td>
              <td>{p.carrier}</td>
              <td className="muted">{lobLabels(p.lines)}</td>
              <td className="muted">{fmtDate(p.inceptionDate)}</td>
              <td className="muted">{fmtDate(p.expirationDate)}</td>
              <td>
                <Chip tone={st.tone}>{st.label}</Chip>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
