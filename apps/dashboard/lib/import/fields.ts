/**
 * Import targets and the header names AMS360 (and similar agency systems) use
 * for them. Shared by the browser (auto-mapping, preview) and the server
 * (import), so it must stay free of server-only imports.
 *
 * One spreadsheet row = one customer, and optionally one policy for that
 * customer. A customer list (no policy columns) and a policy list (customer
 * columns repeated on every policy row) both work.
 */

export type FieldKey =
  | "customerNumber"
  | "customerName"
  | "customerType"
  | "customerStage"
  | "customerActive"
  | "dba"
  | "firstName"
  | "lastName"
  | "email"
  | "phone"
  | "address1"
  | "address2"
  | "city"
  | "state"
  | "zip"
  | "fein"
  | "producer"
  | "policyNumber"
  | "carrier"
  | "lob"
  | "effectiveDate"
  | "expirationDate"
  | "premium"
  | "status"
  | "locationNumber"
  | "locationAddress1"
  | "locationAddress2"
  | "locationCity"
  | "locationState"
  | "locationZip"
  | "locationCounty"
  | "locationNamedInsured";

export type FieldDef = {
  key: FieldKey;
  label: string;
  group: "Customer" | "Policy" | "Location";
  /** Normalized header names that map to this field, best match first. */
  aliases: string[];
  hint?: string;
};

export const FIELDS: FieldDef[] = [
  { key: "customerNumber", label: "Customer #", group: "Customer", hint: "AMS360 customer number. Used to recognise the same customer on later imports.",
    aliases: ["customernumber", "customerno", "custno", "custnumber", "custid", "clientnumber", "clientno", "clientid", "customercode", "accountno", "accountnumber"] },
  { key: "customerName", label: "Customer name", group: "Customer", hint: "Business name, or \"Last, First\" for personal lines.",
    aliases: ["customername", "clientname", "insuredname", "namedinsured", "customerfirmname", "accountname", "businessname", "firmname", "customer", "insured", "client", "name", "fullname"] },
  { key: "customerType", label: "Commercial / personal", group: "Customer", hint: "Values containing \"personal\" import as personal lines; everything else as commercial.",
    aliases: ["typeofbusiness", "commercialpersonal", "commlpers", "businesstype", "linetype"] },
  { key: "customerStage", label: "Customer / prospect", group: "Customer", hint: "AMS360 Customer Type (Customer, Prospect, Suspect).",
    aliases: ["customertype", "custtype", "customerstatus", "clientstatus"] },
  { key: "customerActive", label: "Active customer", group: "Customer", aliases: ["activecustomer", "customeractive", "active"] },
  { key: "dba", label: "DBA", group: "Customer", aliases: ["dba", "doingbusinessas", "dbaname"] },
  { key: "firstName", label: "First name", group: "Customer", aliases: ["firstname", "customerfirstname", "fname", "first"] },
  { key: "lastName", label: "Last name", group: "Customer", aliases: ["lastname", "customerlastname", "lname", "last"] },
  { key: "email", label: "Email", group: "Customer", aliases: ["customeremail", "clientemail", "email", "emailaddress", "primaryemail", "eaddress", "email1"] },
  { key: "phone", label: "Phone", group: "Customer",
    aliases: ["customerphonenumberbusiness", "clientphonenumber", "customerphonenumberresidential", "customerphonenumbercell", "phone", "phonenumber", "businessphone", "primaryphone", "telephone", "workphone", "homephone", "cellphone", "phone1"] },
  { key: "address1", label: "Address", group: "Customer",
    aliases: ["customeraddress1", "clientaddress", "address1", "addressline1", "address", "mailingaddress", "mailingaddress1", "street", "streetaddress"] },
  { key: "address2", label: "Address line 2", group: "Customer", aliases: ["customeraddress2", "address2", "addressline2", "mailingaddress2", "suite"] },
  { key: "city", label: "City", group: "Customer", aliases: ["customercity", "clientcity", "city", "mailingcity"] },
  { key: "state", label: "State", group: "Customer", aliases: ["customerstate", "stateterritoryofclient", "state", "st", "statecode", "mailingstate"] },
  { key: "zip", label: "ZIP", group: "Customer", aliases: ["customerzipcode", "clientzip", "zip", "zipcode", "postalcode", "zip5", "mailingzip"] },
  { key: "fein", label: "FEIN", group: "Customer", aliases: ["federalid", "fein", "fedid", "taxid", "ein", "federaltaxid"] },
  { key: "producer", label: "Producer / agent", group: "Customer", hint: "Matched to your team by name or email. Unmatched rows import unassigned.",
    aliases: ["customerexecutive", "primaryproducer", "primaryexecutive", "policyexecutive", "producer", "producername", "accountowner", "accountowneername", "agent", "agentname", "accountexecutive", "accountexec", "executive", "salesperson"] },
  { key: "policyNumber", label: "Policy #", group: "Policy", hint: "Leave unmapped to import customers only.",
    aliases: ["policynumber", "policyno", "polno", "polnumber", "policy"] },
  { key: "carrier", label: "Carrier / company", group: "Policy",
    aliases: ["writingcompany", "issuingpaper", "carrier", "carriername", "company", "companyname", "insurer", "insurancecompany", "writingcarrier", "parentcompany", "toplevelcarrier"] },
  { key: "lob", label: "Line of business", group: "Policy", hint: "AMS360 codes like CGL, PROP or \"CGL,CPKGE,PROP\".",
    aliases: ["lineofbusiness", "lob", "linesofbusiness", "lobcode", "policytypelob", "product", "productgroup", "coverage"] },
  { key: "effectiveDate", label: "Effective date", group: "Policy",
    aliases: ["policyeffectivedate", "effectivedate", "effdate", "eff", "inceptiondate", "policyeffdate", "effective"] },
  { key: "expirationDate", label: "Expiration date", group: "Policy",
    aliases: ["policyexpirationdate", "expirationdate", "expdate", "exp", "policyexpdate", "expiration", "expires"] },
  { key: "premium", label: "Premium", group: "Policy",
    aliases: ["policyfulltermpremium", "fulltermpremium", "writtenpolicypremium", "premium", "annualpremium", "writtenpremium", "totalpremium", "policypremium", "totalbilledpremiumforpolicyterm", "estimatedpremium"] },
  { key: "status", label: "Policy status", group: "Policy", hint: "Quote and Not taken rows are skipped; Cancelled, Renewed and Rewritten are kept as history.",
    aliases: ["policystatus", "status", "polstatus"] },
  { key: "locationNumber", label: "Location #", group: "Location", hint: "Keeps each location distinct on a policy. Without it, locations are matched by street address.",
    aliases: ["locationnumber", "locationno", "locno", "locnumber", "premisesnumber"] },
  { key: "locationAddress1", label: "Location address", group: "Location", hint: "The insured property. A full \"123 Main St, Houston, TX 77002\" string is split up automatically.",
    aliases: ["locationaddress1", "locationaddress", "locationstreet", "riskaddress", "riskaddress1", "risklocation", "propertyaddress", "propertyaddress1", "premisesaddress", "insuredlocation"] },
  { key: "locationAddress2", label: "Location address 2", group: "Location", aliases: ["locationaddress2", "riskaddress2", "propertyaddress2"] },
  { key: "locationCity", label: "Location city", group: "Location", aliases: ["locationcity", "riskcity", "propertycity", "premisescity"] },
  { key: "locationState", label: "Location state", group: "Location", aliases: ["locationstate", "riskstate", "propertystate", "premisesstate"] },
  { key: "locationZip", label: "Location ZIP", group: "Location", aliases: ["locationzipcode", "locationzip", "riskzip", "riskzipcode", "propertyzip", "propertyzipcode", "premiseszip"] },
  { key: "locationCounty", label: "Location county", group: "Location", aliases: ["locationcounty", "riskcounty", "propertycounty"] },
  { key: "locationNamedInsured", label: "Named insured at location", group: "Location",
    aliases: ["locationnamedinsured", "policyfirstnamedinsured", "firstnamedinsured"] },
];

export type Mapping = Partial<Record<FieldKey, number>>;

export function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/#/g, "no").replace(/[^a-z0-9]/g, "");
}

/**
 * Guess which column holds each field. Exact alias matches win, in the order
 * the aliases are listed; each column is used at most once.
 */
export function autoMap(headers: string[]): Mapping {
  const norm = headers.map(normalizeHeader);
  const used = new Set<number>();
  const mapping: Mapping = {};
  // Policy number first so a bare "Policy" column isn't taken by anything else.
  const order = [...FIELDS].sort((a, b) =>
    a.key === "policyNumber" ? -1 : b.key === "policyNumber" ? 1 : 0,
  );
  for (const f of order) {
    for (const alias of f.aliases) {
      const idx = norm.findIndex((n, i) => n === alias && !used.has(i));
      if (idx >= 0) {
        mapping[f.key] = idx;
        used.add(idx);
        break;
      }
    }
  }
  return mapping;
}

/** A row ready to send to the server: mapped field values as trimmed strings. */
export type ImportRow = Partial<Record<FieldKey, string>> & { line: number };

export function applyMapping(rows: string[][], mapping: Mapping, firstLine: number): ImportRow[] {
  return rows.map((r, i) => {
    const out: ImportRow = { line: firstLine + i };
    for (const [k, idx] of Object.entries(mapping) as [FieldKey, number][]) {
      const v = (r[idx] ?? "").trim();
      if (v) out[k] = v;
    }
    return out;
  });
}
