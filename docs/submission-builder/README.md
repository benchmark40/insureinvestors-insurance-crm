# Pathpoint submission-builder catalogue

This folder describes how Pathpoint's submission builder is structured for each product, so we can build an equivalent one. It was taken read-only from existing submissions in the agency's Pathpoint account on 2026-12-02. Only the form definitions were recorded. No client names, addresses, answers or premiums were kept. Question labels are paraphrased, not copied.

- `authored-products.json` holds the lines Benchmark writes that Pathpoint does not offer, so there was no builder to capture: **Commercial Auto, Business Owners Policy, Dwelling Fire, Workers Compensation and Commercial Umbrella**. Each was authored from that line's ACORD application and ISO coverage form, in the same shape as a captured product. `build_catalog.py` appends them to the catalog flagged `needsReview`, and that flag should stay set until underwriting has signed off on the field list.
- `products.json` has one entry per product. Each entry lists its sections, and each section lists its fields with a type, a required flag, options and `showIf` conditions.
- **Additions to the requested schema:**
  - `group` on a field names a sub-card or sub-heading inside a section (for example `basicInfo` or `underlyingGl`).
  - `repeatable` on a section means it repeats per building or per location.
  - `notes` and `sourceStatus` record where the data came from and any caveats.

## Coverage: 13 builders captured, 8 not inspectable

| Product | Captured from | Steps (in order) |
|---|---|---|
| Lessors Risk Only GL & Property | expired (quoted) | Class, General Info, Eligibility, Property Details, Exposures, Coverage Details |
| Package for Lessor's Risk Only | processing (2023) | same as above |
| GL for Lessor's Risk Only | expired (quoted) | Class, General Info, Eligibility, Exposures, Coverage Details |
| GL for Contractors | draft | Class, **Subcontractors**, General Info, Eligibility, Exposures, Coverage Details |
| GL for Vacant Land | draft | Class, General Info, Eligibility (empty until a class is picked), Exposures, Coverage Details |
| GL for Vacant Buildings | draft | Class, General Info, Eligibility, Exposures, Coverage Details |
| Package for Vacant Buildings | quote not delivered | Class, General Info, Eligibility, Property Details, Exposures, Coverage Details |
| Retail & Services GL & Property | expired (quoted) | Class, General Info, Eligibility, Property Details, Exposures, Coverage Details |
| Restaurants GL & Property | expired (quoted) | Class, General Info, Eligibility, Property Details, Exposures, Coverage Details |
| Monoline Property | expired (quoted) | General Info, Eligibility, Property Details, Coverage Details |
| Monoline Property and Monoline Wind | draft | same as Monoline Property |
| Standalone Excess Liability | expired (quoted) | Class, General Info (+ underlying GL), Eligibility, Exposures, Coverage Details |
| Cyber | draft | Organization Info, Underwriting Info, Coverage Options |

These 8 products had **no submission in the account**, so their builders could not be inspected. Their entries have `sourceSubmissionFound: false` and empty `sections`:

- Churches and Other Houses of Worship GL
- Churches and Other Houses of Worship GL & Property
- Commercial Package (GL/Property)
- GL for Manufacturing
- GL for Restaurants (probably the same as Restaurants GL & Property without Property Details)
- GL: Other Segments
- Package for Restaurants (probably the same as Restaurants GL & Property)
- Retail & Services GL (probably the same as Retail & Services GL & Property without Property Details)

## How the builder is laid out

- A left rail lists the steps, each with an answered/total counter. The last step is always **Review**.
- The Review page repeats every section with an Edit link. Unanswered required fields are marked "Required".
- Every step URL is `/risk/{id}/edit/{sectionKey}`. The section keys are `classOfBusiness`, `subcontractors`, `generalInformation`, `eligibility`, `propertyDetails`, `exposures` and `coverageDetails`. Cyber uses `organizationInformation`, `underwritingInformation` and `coverageOptions`.
- **Field widgets:**
  - Yes/no questions are a two-button toggle.
  - Short pick-lists (3 to 6 values) are radio lists.
  - Long lists are searchable comboboxes.
  - "Select all that apply" questions are checkbox lists that usually end with "None of the above".
  - Currency fields have a `$` prefix.
  - Areas and distances show a unit suffix (sq ft, mi.).
  - Year fields use a `YYYY` placeholder.
  - Dates use `MM/DD/YYYY` pickers.
- A required field has a red asterisk. Optional fields say "Optional." under the label.

## Shared and segment-specific sections

### Sections that are the same, or nearly the same, across products

- **General Information:**
  - Core block: named insured, DBA, entity type (short codes such as LLC/LP/JV), mailing address, operations description and year founded.
  - Then a standard yes/no set: web presence, GL losses in the last 5 years, cancelled or non-renewed, other businesses, more than 12 months with no prior coverage, bankruptcy in the last 5 years.
  - Property-bearing and LRO products add "property uninsured 180+ days" and a moral-hazard question (crime, fraud, arson, wrongful eviction, illegal activity).
  - Some segments add their own fields:
    - Contractors: states of operation, projected revenue, owners and employees, licensing, direct work.
    - Vacant buildings: phone, email, HOA/co-op, continuous coverage since vacancy, arson or fraud history.
    - Restaurants: website URL, and an explanation if there was no prior coverage.
- **Coverage Details (GL products):**
  - Policy period, then an optional target premium with a "no target" checkbox.
  - Five GL limit pickers (see the limits section below).
  - An endorsement checklist that depends on the segment.
  - A prior-incident disclaimer, a free-text box, and a document upload.
  - **Monoline Property** keeps only the period, target premium, the "Property enhancement" endorsement, notes and upload.
- **Property Details:** one building module is reused by every product with property (LRO, Retail, Restaurants, Vacant Buildings, Monoline, Package LRO). See the next section.
- **Eligibility core:** a common bank of property and premises questions reappears with small changes. It covers smoke detectors, grease cooking, NFPA life safety, renovation, distillery, paint mixing, demolition, hazardous wiring/panels/EIFS, pre-existing damage, code violations, supplemental heat, bad plumbing, foreclosure, and the tenant-industry / occupancy / habitational / premises-feature checklists.

### Sections that depend on the segment

- **Class of Business** is a searchable checklist of class codes:
  - LRO: 20 codes, such as 61217, 60010/60011, 63010-63013 and 67634/67635.
  - Contractors: about 130 ISO GL codes.
  - Retail & Services: 30 codes.
  - Restaurants: 17 codes, split by alcohol share and service style.
  - Vacant land: 49451/49452.
  - Vacant buildings: 68604/68606/68607.
  - Standalone Excess: the LRO list without short-term rentals and parking.
  - Monoline Property and Cyber have no class step. Monoline captures occupancy per building; Cyber uses a NAICS code.
- **Eligibility** changes the most between segments:
  - LRO: leases, COIs and tenant mix.
  - GL LRO for dwellings: occupancy, sprinklers, animals, and renovation details.
  - Contractors: GC experience, new construction, restricted work and locations, EIFS.
  - Restaurants: a long liquor and entertainment block (separate liquor policy, receipts, live music, hours, security, contests).
  - Retail: product questions (own label, imports, children's products).
  - Vacant buildings: share vacant, how long vacant, inspections, mortgages, evictions.
  - Excess: apartment height and sprinklers, number of named insureds.
- **Subcontractors** (Contractors only):
  - A checklist of subcontracted trades, then a % split per trade.
  - A subcontracted-work class code (91581).
  - 11 risk-transfer yes/no questions: hold harmless, AI status, COIs, matching limits, and similar.
- **Exposures:** one row per location (or per building for property products) and per class code. The unit depends on the class:
  - LRO: sq ft, or units for apartments and dwellings for 6301x.
  - Contractors: % of operations that must total 100%, plus subcontracted cost in $.
  - Retail and Restaurants: gross sales, with Restaurants split into alcohol and food sales.
  - Vacant buildings: sq ft, plus whether the land is more than 1 acre.
  - GL-only products (LRO, Contractors, Vacant Land, Excess) add locations here ("Add location": name, address, county), because they have no property step.
- **Underlying GL** (Excess only) is a sub-group inside General Information:
  - Carrier (picker of about 1,456 carriers), AM Best rating A-V or better, premium and policy period.
  - Underlying per-occurrence, aggregate, products and personal/advertising injury limits.
  - State and ZIP, an AI form edition after 04/13, program/RRG/captive status, ISO forms, and an upload of the underlying policy.

## How property products capture locations and buildings

- **Property Details** has two panes:
  - The left pane lists buildings grouped under "Location N", with Add building, Duplicate and Delete.
  - The right pane has six collapsible cards for the selected building, each with its own counter.
- Each building points to a location through a "Location number" radio list, so one address can hold several buildings.
- **The six cards:**
  1. **Basic Info:** location number, building name (optional), description, address with optional county, total area in sq ft, and stories.
  2. **Occupancy:**
     - Tenant type, picked from about 889 ISO property occupancy codes. The list is narrowed by segment: 13 food-service codes for Restaurants, 51 retail codes for Retail, only 1180 for Vacant Buildings.
     - Commercial condo unit, units in building, habitational exposure, historic building.
     - Owner-occupied (Monoline only).
  3. **Safeguards:** burglary safeguards (checklist), sprinklered (yes/no), fire safeguards (checklist).
  4. **Construction & Updates:**
     - ISO construction class 1-6, plus Tilt-up and Other.
     - Protection class 1-10, year built, electrical type, roof covering.
     - Which systems were updated (electrical, roof, plumbing, HVAC), with year and complete/partial for each.
     - Full gut renovation, roof shape, siding, plumbing material, heating, converted from a dwelling.
     - Vacant buildings add two questions: non-conventional construction, and a large unsupported roof.
  5. **Coverages:**
     - Building limit and contents value, each with an ACV/RC toggle.
     - Business income value.
     - Calculated TIV and cost per sq ft, shown read-only. The TIV cap shown is $10M per location for LRO, and $6.3M ($5M in CA) for Monoline.
     - Coinsurance (80/90/100%), AOP deductible, and cause-of-loss form (Special/Broad/Basic).
     - Optional coverages: wind, equipment breakdown, water damage, vandalism, earthquake, ordinance & law. Package LRO adds theft.
     - Conditional follow-ups: distance to coast and a wind deductible (0-10% or $2,500/$5,000) when wind is picked; an equipment-breakdown deductible ($0-$10K); a theft deductible ($1K-$10K).
     - Restaurants add extra expense (yes/no) and business-income coinsurance (1/3, 1/4, 1/6, 80-100%).
  6. **Claims:** claims at this location in the last 5 years (yes/no).

## Coverage limits offered per line

- **GL (all GL and package products):**
  - Per occurrence / aggregate: $500K/$500K, $500K/$1M, $1M/$1M or $1M/$2M.
  - Products-completed operations: $0 (excluded) or $2M. The older Package-for-LRO flow offers only $0.
  - Personal & advertising injury: $1M only. The older Package-for-LRO flow has no picker.
  - Medical expense: $0, $5K or $10K.
  - Damage to rented premises: $100K or $300K.
- **Property:**
  - Limits are entered per building.
  - AOP deductible: $2,500, $5,000 or $10,000. Monoline and Restaurants add $1,000.
  - Coinsurance: 80%, 90% or 100%.
- **Wind:** deductible of 0, 1, 2, 3, 5 or 10%, or $2,500/$5,000. Wind is quoted as its own line.
- **Excess:** $1M, $2M, $3M, $4M or $5M. The expiration date is tied to the underlying GL.
- **Cyber:**
  - Aggregate limit: $500K, $1M, $2M or $3M.
  - Retention: $2,500, $5,000, $10,000 or $25,000.
- **Endorsements by segment:**
  - LRO: AI mortgagee, AI manager of premises, Property enhancement.
  - Contractors: AI ongoing operations (blanket), Primary & noncontributory, Waiver of subrogation, AI completed operations, Contractors inland marine.
  - Retail: AI mortgagee/assignee/receiver, AI manager or lessor of premises, Food-truck inland marine, Property enhancement.
  - Restaurants: Hired & non-owned auto, Property enhancement.
  - Monoline: Property enhancement.
  - Vacant land and vacant buildings: none.

## Risk-page quote layout (`/risk/{id}/explore-options`)

Example: an expired Lessors Risk Only GL & Property submission. A Standalone Excess submission was also checked.

- **Header:** insured name, status pill (for example EXPIRED) and product name. Tabs: Edit submission, View Documents, Explore options, Subjectivities, Pay, Policy details.
- **Expired banner:** if the quote has expired, a banner asks the user to change the effective date and offers "Refresh quotes".
- **Quote cards are grouped by line:**
  - **Package** comes first. Each card shows:
    - Carrier, AM Best rating, limits (Per Occ / Gen Agg), policy total cost and a Details link.
    - Tags such as Lowest premium, Excludes/Includes wind, With Modifications, and GL excess coverage available.
  - **"Alternative standalone options"** follow:
    - **General Liability:** cards tagged "Excess coverage available".
    - **Property:** cards tagged Excludes/Includes wind.
    - **Wind:** cards tagged Basic and With Modifications.
  - A Standalone Excess risk shows a single **Excess Liability** group.
  - Carriers seen: Navigators, Westchester, Markel, Vave, Nautilus.
- **Marketing summary:** one per line placed, for example Commercial Package: LRO, Commercial GL: LRO, Monoline Property and Monoline Wind. Each shows markets approached, quoted and declined, with a "View summary" link. Under these is "View additional carrier details".
- **Right rail, "Selected Coverages":**
  - Policy period, policy number, then the chosen line, carrier, limits and price.
  - The carrier's quote letter (PDF), a Pathpoint cover letter (PDF) and the total cost.
- **"Pathpoint-generated documents"** are auto-filled from the submission:
  - The Pathpoint Supplemental and ACORD 125 are always included.
  - ACORD 126 is added for GL and ACORD 140 for Property. Excess includes ACORD 131 instead.
  - The page also has "Download all", says e-sign is offered at bind, and links to a binding FAQ.

## Gaps and caveats

- Many questions only appear after an earlier answer or a class choice. The JSON records the ones that showed up in the sample submission, with `showIf` where the trigger was clear.
  - The Vacant Land draft and GL for Vacant Buildings draft had no class picked, so their eligibility lists are empty or short.
  - The GL for LRO sample was a one-family dwelling, so it shows the dwelling variant of the LRO questions.
- Package for Lessor's Risk Only is the 2023 version of the flow. It has slightly fewer building fields and a $0-only products limit. The current LRO flow is "Lessors Risk Only GL & Property".
- Pathpoint stores entity-type options as short codes (LLC, LP, JV, IN, ...). We should map these to readable names.
- Very long option lists are summarized in the JSON with a count and a few examples. This covers occupancy codes (889), the contractor classes, NAICS codes (1,057), underlying carriers (1,456) and counties.
