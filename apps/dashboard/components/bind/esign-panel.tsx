"use client";

import { useState } from "react";
import {
  Ban,
  CircleCheck,
  Download,
  FileSignature,
  Info,
  Mail,
  MailOpen,
  RefreshCw,
  Send,
  TriangleAlert,
} from "lucide-react";

import { useAction } from "@/components/bind/use-action";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  refreshEnvelope,
  resendSignatureEnvelope,
  sendForSignature,
  simulateEnvelopeSigned,
  voidSignatureEnvelope,
} from "@/lib/actions/bind";
import { BIND_DOCS, bindDocHref, type BindDocKey } from "@/lib/bind/doc-labels";
import { type BindEnvelope, type BindWorkspace } from "@/lib/bind/load";
import { type BindProgress, type BindSetup } from "@/lib/bind/progress";
import { cn } from "@/lib/utils";

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : null;

export function EsignPanel({
  ws,
  progress,
  applicableDocs,
  setup,
}: {
  ws: BindWorkspace;
  progress: BindProgress;
  applicableDocs: BindDocKey[];
  setup: BindSetup;
}) {
  const mode = ws.modes.esign;
  const [current, ...older] = ws.envelopes;
  const showComposer = !progress.envelopeOut;
  const [composing, setComposing] = useState(!current);

  return (
    <div className="flex flex-col gap-4">
      <ModeNotice mode={mode} setup={setup} />

      {current && <EnvelopeCard env={current} canAct={mode !== "unconfigured"} />}

      {showComposer &&
        (composing || !current ? (
          <Composer
            ws={ws}
            applicableDocs={applicableDocs}
            disabled={mode === "unconfigured"}
            resend={!!current}
            onSent={() => setComposing(false)}
          />
        ) : (
          <Button variant="outline" className="self-start rounded-[8px]" onClick={() => setComposing(true)}>
            <Send data-icon="inline-start" />
            {current?.status === "completed" ? "Send another envelope" : "Send a new envelope"}
          </Button>
        ))}

      {older.length > 0 && (
        <details className="text-sm">
          <summary className="text-muted-foreground cursor-pointer text-xs">
            Earlier envelopes ({older.length})
          </summary>
          <ul className="mt-2 flex flex-col gap-1.5">
            {older.map((e) => (
              <li key={e.uuid} className="text-muted-foreground flex justify-between gap-3 text-xs">
                <span>
                  {e.signerName} · {e.signerEmail}
                </span>
                <span className="capitalize">
                  {e.status} {when(e.completedAt ?? e.voidedAt ?? e.sentAt)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function ModeNotice({ mode, setup }: { mode: BindWorkspace["modes"]["esign"]; setup: BindSetup }) {
  if (mode === "docusign") {
    return (
      <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className="inline-flex items-center gap-1">
          <FileSignature className="size-3.5" />
          DocuSign{setup.docusignDemo ? " developer sandbox" : ""}
        </span>
        {!setup.docusignWebhook && (
          <span>Connect callbacks need a public https URL — use Refresh status here.</span>
        )}
        {setup.docusignConsentUrl && (
          <a className="underline underline-offset-4" href={setup.docusignConsentUrl} target="_blank" rel="noreferrer">
            Grant DocuSign consent
          </a>
        )}
      </div>
    );
  }
  return (
    <div
      className={cn(
        "flex gap-2 rounded-[8px] border px-3 py-2.5 text-sm",
        mode === "unconfigured"
          ? "border-amber-300/60 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
          : "bg-muted/50",
      )}
    >
      {mode === "unconfigured" ? (
        <TriangleAlert className="mt-0.5 size-4 shrink-0" />
      ) : (
        <Info className="mt-0.5 size-4 shrink-0" />
      )}
      <div className="flex flex-col gap-1">
        <p className="font-medium">DocuSign not configured</p>
        <p className={mode === "unconfigured" ? "" : "text-muted-foreground"}>
          {mode === "unconfigured"
            ? "E-signature is off for this deployment. Ask an admin to add the DocuSign keys."
            : "Envelopes are simulated on this machine — nothing is emailed. Use “Mark signed” to stand in for the insured."}
        </p>
        {setup.isAdmin && setup.docusignMissing.length > 0 && (
          <p className="text-muted-foreground text-xs">
            Missing: {setup.docusignMissing.join(", ")}
          </p>
        )}
      </div>
    </div>
  );
}

const STAGES = [
  { key: "sent", label: "Sent", icon: Mail },
  { key: "delivered", label: "Viewed", icon: MailOpen },
  { key: "completed", label: "Signed", icon: CircleCheck },
] as const;

function EnvelopeCard({ env, canAct }: { env: BindEnvelope; canAct: boolean }) {
  const { pending, run } = useAction();
  const open = ["created", "sent", "delivered"].includes(env.status);
  const reached = (k: string) =>
    k === "sent"
      ? true
      : k === "delivered"
        ? env.status === "delivered" || env.status === "completed"
        : env.status === "completed";
  const stamp = (k: string) =>
    k === "sent" ? when(env.sentAt) : k === "delivered" ? when(env.deliveredAt) : when(env.completedAt);

  return (
    <div className={cn("flex flex-col gap-4 rounded-[16px] border p-4", pending && "opacity-60")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium">
            {env.signerName} <span className="text-muted-foreground font-normal">· {env.signerEmail}</span>
          </p>
          <p className="text-muted-foreground text-xs">
            {env.provider === "simulated" ? "Simulated envelope" : `DocuSign envelope ${env.envelopeId.slice(0, 8)}…`}
          </p>
        </div>
        {(env.status === "voided" || env.status === "declined") && (
          <span className="inline-flex items-center gap-1 rounded-[8px] bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive capitalize">
            <Ban className="size-3.5" />
            {env.status}
          </span>
        )}
      </div>

      {env.status !== "voided" && env.status !== "declined" && (
        <ol className="grid grid-cols-3 gap-2">
          {STAGES.map((s) => {
            const on = reached(s.key);
            const Icon = s.icon;
            return (
              <li
                key={s.key}
                className={cn(
                  "flex flex-col gap-0.5 rounded-[8px] border px-3 py-2",
                  on ? "border-[#19C19E]/50 bg-[#19C19E]/5" : "border-dashed",
                )}
              >
                <span className={cn("flex items-center gap-1.5 text-xs font-medium", on ? "text-[#0C7460] dark:text-[#19C19E]" : "text-muted-foreground")}>
                  <Icon className="size-3.5" />
                  {s.label}
                </span>
                <span className="text-muted-foreground text-[11px]">{on ? stamp(s.key) ?? "Yes" : "—"}</span>
              </li>
            );
          })}
        </ol>
      )}

      {env.statusMessage && <p className="text-muted-foreground text-xs">{env.statusMessage}</p>}

      <div className="flex flex-col gap-1.5">
        <p className="text-xs font-semibold tracking-wide text-[#07092D] uppercase dark:text-white">
          {env.status === "completed" ? "Signed documents" : "Documents"}
        </p>
        {env.status === "completed" && env.signedDocuments.length > 0 ? (
          <ul className="flex flex-col gap-1.5">
            {env.signedDocuments.map((d) => (
              <li key={d.submissionDocumentId}>
                <a
                  href={`/api/documents/${d.submissionDocumentId}`}
                  className="hover:border-[#19C19E] flex items-center gap-2 rounded-[8px] border px-3 py-2 text-sm"
                >
                  <CircleCheck className="size-4 shrink-0 text-[#19C19E]" />
                  <span className="truncate">{d.name}</span>
                  <Download className="text-muted-foreground ml-auto size-4 shrink-0" />
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="text-muted-foreground flex flex-col gap-0.5 text-sm">
            {env.documents.map((d) => (
              <li key={d.documentId}>{d.name}</li>
            ))}
          </ul>
        )}
      </div>

      {open && canAct && (
        <div className="flex flex-wrap gap-2">
          {env.provider === "simulated" ? (
            <Button
              size="sm"
              disabled={pending}
              className="rounded-[8px] bg-[#19C19E] text-[#07092D] hover:bg-[#19C19E]/90"
              onClick={() => run(() => simulateEnvelopeSigned(env.uuid), "Marked signed (simulated)")}
            >
              <FileSignature data-icon="inline-start" />
              Mark signed (simulate insured)
            </Button>
          ) : (
            <>
              <Button size="sm" variant="outline" className="rounded-[8px]" disabled={pending} onClick={() => run(() => refreshEnvelope(env.uuid), "Status refreshed")}>
                <RefreshCw data-icon="inline-start" />
                Refresh status
              </Button>
              <Button size="sm" variant="outline" className="rounded-[8px]" disabled={pending} onClick={() => run(() => resendSignatureEnvelope(env.uuid), "Reminder sent")}>
                <Mail data-icon="inline-start" />
                Resend email
              </Button>
            </>
          )}
          <VoidButton envelopeUuid={env.uuid} />
        </div>
      )}
    </div>
  );
}

function VoidButton({ envelopeUuid }: { envelopeUuid: string }) {
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const { pending, run } = useAction();
  if (!confirming) {
    return (
      <Button size="sm" variant="ghost" className="rounded-[8px] text-destructive" onClick={() => setConfirming(true)}>
        <Ban data-icon="inline-start" />
        Void
      </Button>
    );
  }
  return (
    <form
      className="flex w-full flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => voidSignatureEnvelope(envelopeUuid, reason), "Envelope voided", () => setConfirming(false));
      }}
    >
      <Input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason (the insured sees this)"
        aria-label="Void reason"
        className="h-8 max-w-xs text-sm"
        autoFocus
      />
      <Button type="submit" size="sm" variant="destructive" disabled={pending} className="rounded-[8px]">
        Void envelope
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(false)}>
        Keep
      </Button>
    </form>
  );
}

function Composer({
  ws,
  applicableDocs,
  disabled,
  resend,
  onSent,
}: {
  ws: BindWorkspace;
  applicableDocs: BindDocKey[];
  disabled: boolean;
  resend: boolean;
  onSent: () => void;
}) {
  const [docs, setDocs] = useState<BindDocKey[]>(applicableDocs);
  const [message, setMessage] = useState("");
  const { pending, run } = useAction();
  const contact = ws.primaryContact;
  const noContact = !contact.name || !contact.email;

  return (
    <form
      className="flex flex-col gap-4 rounded-[16px] border border-[#19C19E]/40 bg-[#19C19E]/5 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => sendForSignature(ws.submission.uuid, { documentKeys: docs, message }),
          ws.modes.esign === "simulated" ? "Envelope recorded (simulated)" : "Sent for signature",
          onSent,
        );
      }}
    >
      <div>
        <p className="text-sm font-medium">{resend ? "Send a new envelope" : "E-sign for the insured"}</p>
        <p className="text-muted-foreground text-xs">
          {noContact
            ? "Add the insured contact above first."
            : `DocuSign emails ${contact.name} (${contact.email}) a link to sign everything below.`}
        </p>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Documents to sign</legend>
        {applicableDocs.map((key) => {
          const id = `doc-${key}`;
          const checked = docs.includes(key);
          return (
            <Field key={key} orientation="horizontal" className="items-center">
              <Checkbox
                id={id}
                checked={checked}
                disabled={key === "bind-request"}
                onCheckedChange={(v) =>
                  setDocs(v ? [...docs, key] : docs.filter((d) => d !== key))
                }
              />
              <FieldLabel htmlFor={id} className="font-normal">
                {BIND_DOCS[key]}
                {key === "bind-request" && (
                  <span className="text-muted-foreground text-xs"> · signature page, always included</span>
                )}
              </FieldLabel>
              <a
                href={bindDocHref(ws.submission.uuid, key)}
                target="_blank"
                rel="noreferrer"
                className="text-muted-foreground hover:text-foreground ml-auto text-xs underline underline-offset-4"
              >
                Preview
              </a>
            </Field>
          );
        })}
      </fieldset>

      <Field>
        <FieldLabel htmlFor="esign-message">Message to the insured (optional)</FieldLabel>
        <Textarea
          id="esign-message"
          rows={3}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Please review and sign so we can bind your coverage."
        />
      </Field>

      <Button
        type="submit"
        disabled={pending || disabled || noContact || docs.length === 0}
        className="self-start rounded-[8px] bg-[#07092D] text-white hover:bg-[#07092D]/90 dark:bg-[#19C19E] dark:text-[#07092D]"
      >
        <Send data-icon="inline-start" />
        {ws.modes.esign === "simulated" ? "Send (simulated)" : "Send for e-signature"}
      </Button>
    </form>
  );
}
