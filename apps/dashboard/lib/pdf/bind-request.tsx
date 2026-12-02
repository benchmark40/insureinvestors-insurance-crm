import { Document, Page, Text, View } from "@react-pdf/renderer";

import { COLORS, DocHeader, KV, PageFooter, Section, styles } from "./shared";

/**
 * Proposal of insurance + request to bind, signed by the insured alongside the
 * ACORD applications. The signature block carries invisible DocuSign anchors
 * (/sn1/, /dt1/) so the envelope's tabs land on it.
 */

export type BindRequestOption = {
  lineLabel: string;
  carrierName: string;
  quoteNumber: string;
  period: string;
  limits: string;
  deductible: string;
  premium: number;
  fees: number;
  taxes: number;
  total: number;
};

export type BindRequestData = {
  submissionUuid: string;
  insuredName: string;
  mailingAddress: string;
  signerName: string;
  producerName: string;
  options: BindRequestOption[];
  subjectivities: { carrierName: string; text: string; status: string }[];
};

const money = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);

const ANCHOR = { color: "white", fontSize: 6 } as const;

export function BindRequestDocument({ d }: { d: BindRequestData }) {
  const total = d.options.reduce((s, o) => s + o.total, 0);
  const today = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <Document title={`Request to Bind — ${d.insuredName}`} author="insureinvestors">
      <Page size="LETTER" style={styles.page}>
        <DocHeader
          kicker="Proposal of insurance"
          title="Request to Bind Coverage"
          meta={[
            { label: "Date", value: today },
            { label: "Submission", value: `#${d.submissionUuid.slice(0, 8)}` },
          ]}
        />

        <Section title="Named insured">
          <View style={styles.kvGrid}>
            <KV label="Named insured" value={d.insuredName} />
            <KV label="Mailing address" value={d.mailingAddress || "—"} />
            <KV label="Producer" value={d.producerName || "—"} />
          </View>
        </Section>

        <Section title="Selected coverages">
          <View style={styles.table}>
            <View style={styles.tableHeader}>
              <Text style={[styles.tableHeaderCell, { width: "20%" }]}>Line</Text>
              <Text style={[styles.tableHeaderCell, { width: "22%" }]}>Carrier</Text>
              <Text style={[styles.tableHeaderCell, { width: "22%" }]}>Policy period</Text>
              <Text style={[styles.tableHeaderCell, { width: "18%" }]}>Limits</Text>
              <Text style={[styles.tableHeaderCell, { width: "18%", textAlign: "right" }]}>
                Total cost
              </Text>
            </View>
            {d.options.map((o, i) => (
              <View
                key={i}
                style={i === d.options.length - 1 ? styles.tableRowLast : styles.tableRow}
              >
                <Text style={[styles.tableCell, { width: "20%" }]}>{o.lineLabel}</Text>
                <View style={{ width: "22%" }}>
                  <Text style={styles.tableCell}>{o.carrierName}</Text>
                  {o.quoteNumber ? (
                    <Text style={[styles.tableCellMuted, { paddingTop: 0 }]}>
                      Quote {o.quoteNumber}
                    </Text>
                  ) : null}
                </View>
                <Text style={[styles.tableCell, { width: "22%" }]}>{o.period}</Text>
                <View style={{ width: "18%" }}>
                  <Text style={styles.tableCell}>{o.limits || "—"}</Text>
                  {o.deductible ? (
                    <Text style={[styles.tableCellMuted, { paddingTop: 0 }]}>
                      Ded. {o.deductible}
                    </Text>
                  ) : null}
                </View>
                <View style={{ width: "18%" }}>
                  <Text style={styles.tableCellRight}>{money(o.total)}</Text>
                  <Text style={[styles.tableCellMuted, { paddingTop: 0, textAlign: "right" }]}>
                    Prem {money(o.premium)}
                    {o.fees + o.taxes > 0 ? ` + ${money(o.fees + o.taxes)} fees/tax` : ""}
                  </Text>
                </View>
              </View>
            ))}
          </View>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "flex-end",
              marginTop: 8,
              gap: 12,
            }}
          >
            <Text style={{ color: COLORS.muted, fontSize: 9 }}>Total cost</Text>
            <Text style={{ fontSize: 11, fontWeight: 700 }}>{money(total)}</Text>
          </View>
        </Section>

        {d.subjectivities.length > 0 ? (
          <Section title="Binding subjectivities">
            {d.subjectivities.map((s, i) => (
              <View key={i} style={{ flexDirection: "row", marginBottom: 3 }}>
                <Text style={{ width: 14, color: COLORS.muted }}>{i + 1}.</Text>
                <Text style={{ flex: 1 }}>
                  {s.text}
                  <Text style={{ color: COLORS.muted }}> — {s.carrierName}</Text>
                </Text>
              </View>
            ))}
          </Section>
        ) : null}

        <Section title="Acknowledgement">
          <Text style={{ lineHeight: 1.5, marginBottom: 6 }}>
            I request that coverage be bound as described above. I have reviewed the
            attached applications and supplemental information and, to the best of my
            knowledge, the statements in them are true and complete. I understand the
            carrier may rely on them, that coverage is subject to the carrier&apos;s
            policy terms and the binding subjectivities listed, and that any premium,
            fees and taxes shown are due as invoiced.
          </Text>
          <Text style={{ lineHeight: 1.5, color: COLORS.muted }}>
            I am not aware of any loss, claim, or circumstance that may give rise to a
            claim at the locations described since the application was completed.
          </Text>
        </Section>

        <View style={{ marginTop: 28, flexDirection: "row", gap: 24 }}>
          <View style={{ flex: 2 }}>
            <Text style={ANCHOR}>/sn1/</Text>
            <View style={{ borderBottomWidth: 1, borderBottomColor: COLORS.text, marginTop: 18 }} />
            <Text style={{ fontSize: 8, color: COLORS.muted, marginTop: 3 }}>
              Signature of applicant / authorized representative
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={ANCHOR}>/dt1/</Text>
            <View style={{ borderBottomWidth: 1, borderBottomColor: COLORS.text, marginTop: 18 }} />
            <Text style={{ fontSize: 8, color: COLORS.muted, marginTop: 3 }}>Date</Text>
          </View>
        </View>
        <View style={{ marginTop: 18, width: "60%" }}>
          <Text style={{ fontSize: 10, marginTop: 4 }}>{d.signerName}</Text>
          <View style={{ borderBottomWidth: 1, borderBottomColor: COLORS.border, marginTop: 2 }} />
          <Text style={{ fontSize: 8, color: COLORS.muted, marginTop: 3 }}>Printed name</Text>
        </View>

        <PageFooter submissionUuid={d.submissionUuid} />
      </Page>
    </Document>
  );
}
