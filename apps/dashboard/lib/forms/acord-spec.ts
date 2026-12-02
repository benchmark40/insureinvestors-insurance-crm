/**
 * Field registry for the ACORD / supplemental PDFs.
 *
 * Every field below is a field the matching PDF component in `lib/pdf/` prints,
 * mapped back to the database column it reads (via `lib/pdf/load.ts`). The
 * Forms tab renders from this registry and writes through the existing server
 * actions, so an edit here is exactly what the next generated PDF shows.
 *
 * Completion rules (kept deliberately simple so the percentage is explainable):
 * - A field counts once per record it appears on (per building, per contact…).
 * - A field is "filled" when the PDF would print a value instead of "—":
 *   text is non-blank, numbers are set, money is non-zero (fmtMoney prints 0
 *   as "—"), dates are set, the lines-of-business list is non-empty.
 * - Yes/No questions and default-valued pick lists (occupancy class) always
 *   print an answer, so they're shown but never counted.
 * - Fields hidden by `when` (e.g. prior carrier when there's no prior
 *   coverage) are not counted.
 * - Repeating sections can demand a minimum number of rows ("at least one
 *   location"); that requirement counts as one required item.
 * - Read-only derived values (customer #, totals) are never counted.
 *
 * This module is pure data + functions so the client component can import it.
 */

import { GL_LIMIT_OPTIONS, LINES_OF_BUSINESS, OCCUPANCY_CLASS_OPTIONS } from "@insureinvestorsv2/lib";
import {
  CONSTRUCTION_TYPE_OPTIONS,
  ELECTRICAL_OPTIONS,
  HVAC_OPTIONS,
  PLUMBING_OPTIONS,
  PROPERTY_USE_OPTIONS,
  ROOF_COVERING_OPTIONS,
  ROOF_TYPE_OPTIONS,
  TENANT_TYPE_OPTIONS,
} from "@insureinvestorsv2/lib/src/building-options";

import type { SubmissionForPdf } from "@/lib/pdf/shared";

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export type FormKey = "acord-125" | "acord-126" | "acord-140" | "supplemental";

/** Single-record entities a "fields" section can write to. */
export type SingletonEntity = "submission" | "customer" | "gl";

/** Repeating rows printed as tables on the PDFs. */
export type RowCollection =
  | "contacts"
  | "otherInsurance"
  | "lossHistory"
  | "additionalInterests"
  | "glClassifications";

export type Entity = SingletonEntity | RowCollection | "location" | "building";

export type FieldKind =
  | "text"
  | "textarea"
  | "email"
  | "int"
  | "money"
  | "limit"
  | "percent"
  | "date"
  | "bool"
  | "select"
  | "lob";

export type Option = { value: string; label: string };

// Loose record type: the registry reads columns off rows by name.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Rec = Record<string, any>;

export type FieldDef = {
  /** DB column on the target entity. */
  column: string;
  label: string;
  kind: FieldKind;
  required?: boolean;
  options?: Option[];
  /** Span the full row (long text, address line). */
  wide?: boolean;
  placeholder?: string;
  /** Value the PDF actually prints when it uses a fallback. */
  read?: (rec: Rec, s: SubmissionForPdf) => unknown;
  /** Only applicable (shown and counted) when this returns true. */
  when?: (rec: Rec, s: SubmissionForPdf) => boolean;
  /** Shown, never counted (Yes/No, defaulted pick lists). */
  uncounted?: boolean;
};

export type SingletonFieldDef = FieldDef & { entity: SingletonEntity };

export type DerivedDef = {
  label: string;
  value: (s: SubmissionForPdf) => string;
  note?: string;
};

export type FieldsSection = {
  kind: "fields";
  id: string;
  title: string;
  description?: string;
  fields: SingletonFieldDef[];
  derived?: DerivedDef[];
  /** Section only exists on the PDF when this is true. */
  when?: (s: SubmissionForPdf) => boolean;
  /** Message shown instead of fields when `when` is false. */
  absentNote?: string;
};

export type RowsSection = {
  kind: "rows";
  id: string;
  title: string;
  description?: string;
  collection: RowCollection;
  fields: FieldDef[];
  rowTitle: (row: Rec, s: SubmissionForPdf, index: number) => string;
  /** Rows required for the PDF section to be meaningful (counts as 1 item). */
  minRows?: number;
  /** Rows can be added inline (the add action needs no extra input). */
  canAdd?: boolean;
  addLabel?: string;
  /** Tab on the submission page where rows are managed in full. */
  manageTab?: string;
  manageLabel?: string;
};

export type LocationsSection = {
  kind: "locations";
  id: string;
  title: string;
  description?: string;
  locationFields: FieldDef[];
  buildingFields: FieldDef[];
};

export type ListSection = {
  kind: "optionalCoverages";
  id: string;
  title: string;
  description?: string;
  manageTab: string;
};

export type SectionDef =
  | FieldsSection
  | RowsSection
  | LocationsSection
  | ListSection;

export type FormDef = {
  key: FormKey;
  code: string;
  title: string;
  blurb: string;
  sections: SectionDef[];
  /** ACORD fields in the spec with no database column (shown read-only). */
  notCaptured: string[];
};

// -----------------------------------------------------------------------------
// Option lists
// -----------------------------------------------------------------------------

const opts = (xs: readonly string[]): Option[] =>
  xs.map((x) => ({ value: x, label: x }));

const LOB_OPTIONS: Option[] = LINES_OF_BUSINESS.map((l) => ({
  value: l.code,
  label: l.label,
}));

const limitOpts = (xs: readonly number[]): Option[] =>
  xs.map((n) => ({ value: String(n), label: fmtLimitShort(n) }));

function fmtLimitShort(n: number): string {
  if (n >= 1_000_000) return `$${n / 1_000_000}M`;
  if (n >= 1_000) return `$${n / 1_000}K`;
  return `$${n}`;
}

const ENTITY_OPTIONS = opts([
  "Corporation",
  "LLC",
  "Partnership",
  "Subchapter S Corporation",
  "Joint Venture",
  "Individual",
  "Trust",
  "Not For Profit Organization",
  "Other",
]);

const CONTACT_ROLE_OPTIONS: Option[] = [
  { value: "primary", label: "Primary" },
  { value: "billing", label: "Billing" },
  { value: "claims", label: "Claims" },
  { value: "loss_control", label: "Loss control" },
  { value: "other", label: "Other" },
];

// -----------------------------------------------------------------------------
// Shared field groups (reused across forms so the mapping lives in one place)
// -----------------------------------------------------------------------------

const C = (f: FieldDef): SingletonFieldDef => ({ ...f, entity: "customer" });
const S = (f: FieldDef): SingletonFieldDef => ({ ...f, entity: "submission" });
const G = (f: FieldDef): SingletonFieldDef => ({ ...f, entity: "gl" });

const MAILING_ADDRESS: SingletonFieldDef[] = [
  C({ column: "addressLine1", label: "Mailing address", kind: "text", required: true, wide: true }),
  C({ column: "addressLine2", label: "Address line 2", kind: "text", wide: true }),
  C({ column: "city", label: "City", kind: "text", required: true }),
  C({ column: "state", label: "State", kind: "text", required: true, placeholder: "TX" }),
  C({ column: "zipCode", label: "Zip", kind: "text", required: true }),
];

const POLICY_DATES: SingletonFieldDef[] = [
  S({ column: "linesOfBusiness", label: "Lines of business", kind: "lob", required: true, options: LOB_OPTIONS, wide: true }),
  S({ column: "targetEffectiveDate", label: "Target effective", kind: "date", required: true }),
  S({ column: "targetExpirationDate", label: "Target expiration", kind: "date", required: true }),
  S({ column: "yearsInBusiness", label: "Years in business", kind: "int", required: true }),
  S({ column: "annualRevenue", label: "Annual revenue", kind: "money", required: true }),
];

const BUSINESS_DESCRIPTION = S({
  column: "businessDescription",
  label: "Description of operations",
  kind: "textarea",
  required: true,
  wide: true,
  placeholder: "What the insured does, who occupies the property, hours, exposures…",
});

const SERVICE_GROUP_CORE: SingletonFieldDef[] = [
  S({ column: "accountExecutive", label: "Account executive", kind: "text" }),
  S({ column: "accountRepresentative", label: "Account representative", kind: "text" }),
  S({ column: "accountBroker", label: "Account broker", kind: "text" }),
  S({ column: "accountProducer", label: "Account producer", kind: "text" }),
  S({ column: "parentCompany", label: "Parent company", kind: "text" }),
  S({ column: "writingCompany", label: "Writing company", kind: "text" }),
  S({ column: "underwriterContact", label: "Underwriter contact", kind: "text" }),
  S({ column: "department", label: "Department", kind: "text" }),
];

const SERVICE_GROUP_FULL: SingletonFieldDef[] = [
  ...SERVICE_GROUP_CORE.slice(0, 6),
  S({ column: "companyType", label: "Company type", kind: "text" }),
  SERVICE_GROUP_CORE[6]!,
  S({ column: "division", label: "Division", kind: "text" }),
  S({ column: "branch", label: "Branch", kind: "text" }),
  SERVICE_GROUP_CORE[7]!,
  S({ column: "groupName", label: "Group", kind: "text" }),
];

const GL_COVERAGE_INFO: SingletonFieldDef[] = [
  G({ column: "insuranceCarrier", label: "Insurance carrier", kind: "text", required: true }),
  G({ column: "lineOfBusiness", label: "Line of business", kind: "text" }),
  G({
    column: "formOfCoverage",
    label: "Form of coverage",
    kind: "select",
    required: true,
    options: [
      { value: "occurrence", label: "Occurrence" },
      { value: "claims_made", label: "Claims-Made" },
    ],
  }),
  G({ column: "carrierParticipationPct", label: "Carrier participation", kind: "percent" }),
];

const GL_LIMITS: SingletonFieldDef[] = [
  G({ column: "eachOccurrenceLimit", label: "Each occurrence", kind: "limit", required: true, options: limitOpts(GL_LIMIT_OPTIONS.eachOccurrence) }),
  G({ column: "generalAggregate", label: "General aggregate", kind: "limit", required: true, options: limitOpts(GL_LIMIT_OPTIONS.generalAggregate) }),
  G({ column: "productsCompletedOpsAggregate", label: "Products & completed ops", kind: "limit", required: true, options: limitOpts(GL_LIMIT_OPTIONS.productsCompletedOps) }),
  G({ column: "personalAdvertisingInjuryLimit", label: "Personal & advertising injury", kind: "limit", required: true, options: limitOpts(GL_LIMIT_OPTIONS.personalAdvertising) }),
  G({ column: "medicalExpense", label: "Medical expense (any one person)", kind: "limit", required: true, options: limitOpts(GL_LIMIT_OPTIONS.medicalExpense) }),
  G({ column: "damageToRentedPremises", label: "Damage to rented premises", kind: "limit", required: true, options: limitOpts(GL_LIMIT_OPTIONS.damageToRented) }),
  G({
    column: "aggregateBasis",
    label: "Aggregate basis",
    kind: "select",
    options: [
      { value: "policy", label: "Per Policy" },
      { value: "per_location", label: "Per Location" },
      { value: "per_project", label: "Per Project" },
    ],
  }),
];

const UNDERWRITING_FLAGS: SingletonFieldDef[] = (
  [
    ["hasPriorLosses5y", "Prior losses in the last 5 years"],
    ["hasBankruptcy5y", "Bankruptcy in the last 5 years"],
    ["hasIndictmentsOrConvictions", "Indictments or convictions"],
    ["hasCivilJudgments", "Civil judgments"],
    ["operatesOtherBusinesses", "Operates other businesses"],
    ["hasOnlinePresence", "Online presence"],
    ["inBusiness12moNoPriorCoverage", "In business 12 months with no prior coverage"],
    ["requiresSignedLeaseWithHoldharmless", "Signed lease with hold-harmless"],
    ["collectsCoiFromTenants", "Collects COIs from tenants"],
    ["priorClaimsMoldOrAsbestos", "Prior mold or asbestos claims"],
  ] as const
).map(([column, label]) => S({ column, label, kind: "bool", uncounted: true }));

const LOCATION_ADDRESS: FieldDef[] = [
  { column: "addressLine1", label: "Street address", kind: "text", required: true, wide: true },
  { column: "addressLine2", label: "Address line 2", kind: "text", wide: true },
  { column: "city", label: "City", kind: "text", required: true },
  { column: "state", label: "State", kind: "text", required: true, placeholder: "TX" },
  { column: "zipCode", label: "Zip", kind: "text", required: true },
];

const OCCUPANCY_CLASS: FieldDef = {
  column: "occupancyClass",
  label: "Occupancy class",
  kind: "select",
  options: OCCUPANCY_CLASS_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
  uncounted: true,
  wide: true,
};

const BUILDING_140: FieldDef[] = [
  { column: "name", label: "Building name", kind: "text", placeholder: "Defaults to “Building N”" },
  { column: "propertyUsage", label: "Usage", kind: "select", options: opts(PROPERTY_USE_OPTIONS) },
  { column: "constructionType", label: "Construction", kind: "select", required: true, options: opts(CONSTRUCTION_TYPE_OPTIONS) },
  { column: "yearBuilt", label: "Year built", kind: "int", required: true },
  { column: "totalSqft", label: "Total sqft", kind: "int", required: true },
  { column: "insurableValue", label: "Insurable value", kind: "money", required: true },
  { column: "roofType", label: "Roof type", kind: "select", options: opts(ROOF_TYPE_OPTIONS) },
  { column: "roofCoveringType", label: "Roof covering", kind: "select", options: opts(ROOF_COVERING_OPTIONS) },
  { column: "electricalType", label: "Electrical", kind: "select", options: opts(ELECTRICAL_OPTIONS) },
  { column: "plumbingType", label: "Plumbing", kind: "select", options: opts(PLUMBING_OPTIONS) },
  { column: "hvacType", label: "HVAC", kind: "select", options: opts(HVAC_OPTIONS) },
  { column: "sprinklered", label: "Sprinklered", kind: "bool", uncounted: true },
];

const BUILDING_SUPPLEMENTAL: FieldDef[] = [
  BUILDING_140[0]!,
  BUILDING_140[1]!,
  { column: "tenantType", label: "Tenant type", kind: "select", options: opts(TENANT_TYPE_OPTIONS) },
  BUILDING_140[2]!,
  BUILDING_140[6]!,
  BUILDING_140[3]!,
  BUILDING_140[4]!,
  { column: "numStories", label: "Stories", kind: "int" },
  { column: "numUnits", label: "Units", kind: "int" },
  BUILDING_140[5]!,
  BUILDING_140[11]!,
];

const LOCATIONS_DERIVED_NOTE =
  "Totals per location are calculated from the buildings.";

// -----------------------------------------------------------------------------
// Forms
// -----------------------------------------------------------------------------

export const FORMS: FormDef[] = [
  {
    key: "acord-125",
    code: "ACORD 125",
    title: "Commercial Application",
    blurb: "Applicant, policy terms, operations, prior coverage",
    sections: [
      {
        kind: "fields",
        id: "named-insured",
        title: "Named Insured",
        derived: [{ label: "Customer #", value: (s) => String(s.customer.id) }],
        fields: [
          S({
            column: "namedInsured",
            label: "Business name",
            kind: "text",
            required: true,
            wide: true,
            // PDF prints `namedInsured || customer.businessName`.
            read: (_r, s) => s.namedInsured || s.customer.businessName,
          }),
          C({ column: "dba", label: "DBA", kind: "text" }),
          C({ column: "businessEntity", label: "Entity", kind: "select", required: true, options: ENTITY_OPTIONS }),
          C({ column: "federalId", label: "Federal ID (FEIN)", kind: "text", required: true, placeholder: "12-3456789" }),
          C({ column: "naics", label: "NAICS", kind: "text", required: true }),
          C({ column: "email", label: "Email", kind: "email" }),
          C({ column: "phone", label: "Phone", kind: "text", required: true }),
          ...MAILING_ADDRESS,
        ],
      },
      {
        kind: "fields",
        id: "policy-terms",
        title: "Policy Terms",
        derived: [{ label: "Policy status", value: (s) => s.status }],
        fields: [
          ...POLICY_DATES,
          S({ column: "totalPayroll", label: "Total payroll", kind: "money" }),
        ],
      },
      {
        kind: "fields",
        id: "operations",
        title: "Business Operations",
        fields: [BUSINESS_DESCRIPTION],
      },
      {
        kind: "fields",
        id: "prior-coverage",
        title: "Prior Coverage",
        fields: [
          S({ column: "hasPriorCoverage", label: "Had prior coverage", kind: "bool", uncounted: true, wide: true }),
          S({ column: "priorCarrier", label: "Prior carrier", kind: "text", required: true, when: (_r, s) => s.hasPriorCoverage }),
          S({ column: "priorExpirationDate", label: "Prior expiration", kind: "date", required: true, when: (_r, s) => s.hasPriorCoverage }),
          S({ column: "claimsInLast5Years", label: "Claims in the last 5 years", kind: "int", required: true }),
        ],
      },
      {
        kind: "fields",
        id: "service-group",
        title: "Service Group",
        fields: SERVICE_GROUP_CORE,
      },
    ],
    notCaptured: [
      "Website address",
      "Full-time / part-time employee counts",
      "Other named insureds",
      "Billing plan, payment plan and deposit",
      "Prior policy number and premium",
      "Producer and applicant signatures, license numbers",
      "Remarks / processing instructions",
    ],
  },
  {
    key: "acord-126",
    code: "ACORD 126",
    title: "General Liability",
    blurb: "Coverage form, limits, classifications",
    sections: [
      {
        kind: "fields",
        id: "gl-coverage",
        title: "Coverage Information",
        description:
          "Editing any GL field creates the coverage with the standard defaults if it doesn't exist yet.",
        fields: GL_COVERAGE_INFO,
      },
      {
        kind: "fields",
        id: "gl-limits",
        title: "Policy Limits",
        fields: GL_LIMITS,
      },
      {
        kind: "rows",
        id: "gl-classes",
        title: "Classifications",
        collection: "glClassifications",
        minRows: 1,
        rowTitle: (row, s) => {
          const loc = s.locations.find((l) => l.id === row.locationId);
          return `Location ${loc?.locationNumber ?? "?"}`;
        },
        fields: [
          { column: "classCode", label: "Class code", kind: "text", required: true },
          { column: "exposure", label: "Exposure (sqft)", kind: "int", required: true },
          { column: "description", label: "Description", kind: "text", required: true, wide: true },
        ],
        manageTab: "gl",
        manageLabel: "Add or remove in General Liability",
      },
      {
        kind: "optionalCoverages",
        id: "gl-additional",
        title: "Additional Coverages",
        manageTab: "gl",
      },
    ],
    notCaptured: [
      "Deductibles (BI / PD, per claim / occurrence)",
      "Claims-made retroactive date",
      "Premium basis, rate and premium per class (stored, not printed)",
      "Contractor, products and hazard schedule questions",
    ],
  },
  {
    key: "acord-140",
    code: "ACORD 140",
    title: "Property",
    blurb: "Locations and buildings",
    sections: [
      {
        kind: "locations",
        id: "locations",
        title: "Locations & Buildings",
        description: LOCATIONS_DERIVED_NOTE,
        locationFields: [...LOCATION_ADDRESS, OCCUPANCY_CLASS],
        buildingFields: BUILDING_140,
      },
    ],
    notCaptured: [
      "Subject of insurance, coinsurance %, valuation, causes of loss",
      "Deductibles and blanket summary",
      "Business income / extra expense, spoilage",
      "Protection class, hydrant and fire station distance (stored, not printed)",
      "Burglar / fire alarm and roof / wiring update years (stored, not printed)",
      "Exposures and distances (right, left, front, rear)",
    ],
  },
  {
    key: "supplemental",
    code: "Supplemental",
    title: "Submission Summary",
    blurb: "Carrier supplemental: everything on one packet",
    sections: [
      {
        kind: "fields",
        id: "insured",
        title: "Insured Information",
        derived: [{ label: "Customer #", value: (s) => String(s.customer.id) }],
        fields: [
          // Supplemental prints namedInsured with no fallback.
          S({ column: "namedInsured", label: "Named insured", kind: "text", required: true, wide: true }),
          C({ column: "dba", label: "DBA", kind: "text" }),
          C({ column: "firstName", label: "Primary contact first name", kind: "text", required: true }),
          C({ column: "lastName", label: "Primary contact last name", kind: "text", required: true }),
          C({ column: "email", label: "Email", kind: "email", required: true }),
          C({ column: "phone", label: "Phone", kind: "text", required: true }),
          C({ column: "naics", label: "NAICS", kind: "text", required: true }),
          C({ column: "federalId", label: "Federal ID (FEIN)", kind: "text", required: true }),
          ...MAILING_ADDRESS,
        ],
      },
      {
        kind: "fields",
        id: "policy",
        title: "Policy Information",
        derived: [{ label: "Status", value: (s) => s.status }],
        fields: POLICY_DATES,
      },
      {
        kind: "fields",
        id: "operations",
        title: "Business Operations",
        fields: [BUSINESS_DESCRIPTION],
      },
      {
        kind: "fields",
        id: "service-group",
        title: "Service Group / Company / Business Unit",
        fields: SERVICE_GROUP_FULL,
      },
      {
        kind: "rows",
        id: "contacts",
        title: "Policy Contacts",
        description: "Printed only when at least one contact is on file.",
        collection: "contacts",
        canAdd: true,
        addLabel: "Add contact",
        rowTitle: (row, _s, i) => row.name || `Contact ${i + 1}`,
        fields: [
          { column: "role", label: "Role", kind: "select", options: CONTACT_ROLE_OPTIONS, uncounted: true },
          { column: "name", label: "Name", kind: "text", required: true },
          { column: "title", label: "Title", kind: "text" },
          { column: "email", label: "Email", kind: "email" },
          { column: "phone", label: "Phone", kind: "text" },
          { column: "addressLine1", label: "Address", kind: "text", wide: true },
          { column: "city", label: "City", kind: "text" },
          { column: "state", label: "State", kind: "text" },
          { column: "zipCode", label: "Zip", kind: "text" },
        ],
        manageTab: "general",
      },
      {
        kind: "rows",
        id: "current-insurance",
        title: "Current Insurance",
        description: "Printed only when at least one policy is on file.",
        collection: "otherInsurance",
        canAdd: true,
        addLabel: "Add policy",
        rowTitle: (row, _s, i) => row.carrierName || `Policy ${i + 1}`,
        fields: [
          { column: "carrierName", label: "Carrier", kind: "text", required: true },
          { column: "lineOfBusiness", label: "Line", kind: "text" },
          { column: "policyNumber", label: "Policy #", kind: "text" },
          { column: "policyEffectiveDate", label: "Effective", kind: "date" },
          { column: "policyExpirationDate", label: "Expiration", kind: "date" },
          { column: "premium", label: "Premium", kind: "money" },
        ],
        manageTab: "general",
      },
      {
        kind: "rows",
        id: "loss-history",
        title: "Loss History",
        description: "Printed only when at least one loss is on file.",
        collection: "lossHistory",
        canAdd: true,
        addLabel: "Add loss",
        rowTitle: (row, _s, i) => row.kindOfLoss || `Loss ${i + 1}`,
        fields: [
          { column: "dateOfLoss", label: "Date of loss", kind: "date", required: true },
          { column: "carrierName", label: "Carrier", kind: "text" },
          { column: "policyNumber", label: "Policy #", kind: "text" },
          { column: "kindOfLoss", label: "Kind of loss", kind: "text", required: true },
          { column: "claimStatus", label: "Status", kind: "text" },
          { column: "description", label: "Description", kind: "text", wide: true },
          { column: "amountOfLoss", label: "Amount of loss", kind: "money" },
          { column: "amountPaid", label: "Amount paid", kind: "money" },
        ],
        manageTab: "general",
      },
      {
        kind: "rows",
        id: "additional-interests",
        title: "Additional Interests",
        description: "Printed only when at least one interest is on file.",
        collection: "additionalInterests",
        canAdd: true,
        addLabel: "Add interest",
        rowTitle: (row, _s, i) => row.name || `Interest ${i + 1}`,
        fields: [
          { column: "interestType", label: "Type", kind: "text" },
          { column: "name", label: "Name", kind: "text", required: true },
          { column: "contactName", label: "Contact", kind: "text" },
          { column: "addressLine1", label: "Address", kind: "text", wide: true },
          { column: "city", label: "City", kind: "text" },
          { column: "state", label: "State", kind: "text" },
          { column: "zipCode", label: "Zip", kind: "text" },
          { column: "isBonded", label: "Bonded", kind: "bool", uncounted: true },
          { column: "isLicensed", label: "Licensed", kind: "bool", uncounted: true },
          { column: "certificateRequired", label: "Certificate required", kind: "bool", uncounted: true },
          { column: "certificateIssued", label: "Certificate issued", kind: "bool", uncounted: true },
        ],
        manageTab: "general",
      },
      {
        kind: "locations",
        id: "locations",
        title: "Locations & Buildings",
        description: LOCATIONS_DERIVED_NOTE,
        locationFields: LOCATION_ADDRESS,
        buildingFields: BUILDING_SUPPLEMENTAL,
      },
      {
        kind: "fields",
        id: "gl",
        title: "General Liability Coverage",
        when: (s) => s.glCoverage !== null,
        absentNote:
          "Not printed: this submission has no GL coverage. Fill in the ACORD 126 to add it.",
        fields: GL_LIMITS.slice(0, 6).concat([
          { ...GL_COVERAGE_INFO[2]!, label: "Form" },
          { ...GL_LIMITS[6]!, label: "Basis" },
        ]),
      },
      {
        kind: "fields",
        id: "flags",
        title: "Underwriting Flags",
        description: "Only flags set to Yes are printed.",
        fields: UNDERWRITING_FLAGS,
      },
    ],
    notCaptured: [
      "Carrier-specific supplemental questions (habitational, vacancy, crime)",
      "Applicant signature and date",
    ],
  },
];

export const FORM_BY_KEY: Record<FormKey, FormDef> = Object.fromEntries(
  FORMS.map((f) => [f.key, f]),
) as Record<FormKey, FormDef>;

// -----------------------------------------------------------------------------
// Value helpers
// -----------------------------------------------------------------------------

export function singletonRecord(
  s: SubmissionForPdf,
  entity: SingletonEntity,
): Rec | null {
  if (entity === "submission") return s as unknown as Rec;
  if (entity === "customer") return s.customer as unknown as Rec;
  return (s.glCoverage as unknown as Rec) ?? null;
}

export function readValue(
  f: FieldDef,
  rec: Rec | null,
  s: SubmissionForPdf,
): unknown {
  if (f.read && rec) return f.read(rec, s);
  return rec ? rec[f.column] : null;
}

/** Mirrors what the PDF formatters print as "—". */
export function isFilled(kind: FieldKind, v: unknown): boolean {
  if (v === null || v === undefined) return false;
  switch (kind) {
    case "text":
    case "textarea":
    case "email":
    case "select":
      return String(v).trim().length > 0;
    case "lob":
      return Array.isArray(v) && v.length > 0;
    case "money": {
      // fmtMoney prints 0 as "—"
      const n = Number(v);
      return v !== "" && Number.isFinite(n) && n !== 0;
    }
    case "int":
    case "limit":
    case "percent": {
      const n = Number(v);
      return v !== "" && Number.isFinite(n);
    }
    case "date":
      return v instanceof Date || (typeof v === "string" && v.length > 0);
    case "bool":
      return true;
  }
}

// -----------------------------------------------------------------------------
// Completion
// -----------------------------------------------------------------------------

export type Item = { label: string; required: boolean; filled: boolean };

export type Completion = {
  total: number;
  filled: number;
  requiredMissing: number;
  /** 0–100, or null when nothing is countable (optional empty section). */
  pct: number | null;
};

function tally(items: Item[]): Completion {
  const total = items.length;
  const filled = items.filter((i) => i.filled).length;
  const requiredMissing = items.filter((i) => i.required && !i.filled).length;
  return {
    total,
    filled,
    requiredMissing,
    pct: total === 0 ? null : Math.round((filled / total) * 100),
  };
}

function fieldItems(
  fields: FieldDef[],
  rec: Rec | null,
  s: SubmissionForPdf,
  prefix = "",
): Item[] {
  const out: Item[] = [];
  for (const f of fields) {
    if (f.uncounted || f.kind === "bool") continue;
    if (f.when && rec && !f.when(rec, s)) continue;
    out.push({
      label: prefix + f.label,
      required: !!f.required,
      filled: isFilled(f.kind, readValue(f, rec, s)),
    });
  }
  return out;
}

export function rowsFor(s: SubmissionForPdf, c: RowCollection): Rec[] {
  return s[c] as unknown as Rec[];
}

export function sectionItems(sec: SectionDef, s: SubmissionForPdf): Item[] {
  switch (sec.kind) {
    case "fields": {
      if (sec.when && !sec.when(s)) return [];
      return sec.fields.flatMap((f) =>
        fieldItems([f], singletonRecord(s, f.entity), s),
      );
    }
    case "rows": {
      const rows = rowsFor(s, sec.collection);
      const items: Item[] = [];
      if (sec.minRows) {
        items.push({
          label: `At least ${sec.minRows} ${sec.title.toLowerCase()} row`,
          required: true,
          filled: rows.length >= sec.minRows,
        });
      }
      rows.forEach((row, i) =>
        items.push(
          ...fieldItems(sec.fields, row, s, `${sec.rowTitle(row, s, i)}: `),
        ),
      );
      return items;
    }
    case "locations": {
      const items: Item[] = [
        { label: "At least one location", required: true, filled: s.locations.length > 0 },
      ];
      for (const loc of s.locations) {
        const lp = `Location ${loc.locationNumber}: `;
        items.push(...fieldItems(sec.locationFields, loc as unknown as Rec, s, lp));
        items.push({
          label: `${lp}at least one building`,
          required: true,
          filled: loc.buildings.length > 0,
        });
        for (const b of loc.buildings) {
          items.push(
            ...fieldItems(
              sec.buildingFields,
              b as unknown as Rec,
              s,
              `${lp}Building ${b.buildingNumber}: `,
            ),
          );
        }
      }
      return items;
    }
    case "optionalCoverages":
      return [];
  }
}

export function sectionCompletion(
  sec: SectionDef,
  s: SubmissionForPdf,
): Completion {
  return tally(sectionItems(sec, s));
}

export function formCompletion(form: FormDef, s: SubmissionForPdf): Completion {
  return tally(form.sections.flatMap((sec) => sectionItems(sec, s)));
}
