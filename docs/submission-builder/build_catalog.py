"""Compile docs/submission-builder/products.json (captured Pathpoint builders)
into apps/dashboard/lib/builder/catalog.json, the product catalog the
dashboard's submission builder renders from.

- gives every product a stable key (slug)
- drops placeholder option entries ("...", "(~1,057 codes)") and marks the
  list as open (free entry allowed) instead
- derives the 8 products that had no submission to capture from their
  closest captured sibling, flagged needsReview
- appends the authored lines (auto, BOP, dwelling fire, workers comp,
  umbrella) from authored-products.json, all flagged needsReview
Run: python3 -I docs/submission-builder/build_catalog.py
"""
import copy, json, re, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = ROOT / "docs/submission-builder/products.json"
AUTHORED = ROOT / "docs/submission-builder/authored-products.json"
OUT = ROOT / "apps/dashboard/lib/builder/catalog.json"

def slug(s):
    s = s.lower().replace("&", "and").replace("'", "")
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")

# Capture notes that describe Pathpoint's screens rather than guide an agent.
DROP_HELPER = re.compile(r"(?i)pathpoint|searchable|date picker|drag and drop|radio list|^yyyy$|valuation toggle|"
                         r"calculated, read-only|phone format|filtered by state|one % input|auto-suggested")
REWRITE_HELPER = {
    "Optional; 'no target premium' checkbox alongside. Used for prioritization only":
        "Optional. Leave blank if there's no target premium.",
    "Excess expiration is forced to match": "Expiration matches the underlying GL policy.",
    "Expiration auto-set to underlying GL expiration": "Expiration matches the underlying GL policy.",
}

def clean(p):
    for s in p["sections"]:
        for f in s["fields"]:
            h = f.get("helper")
            if h:
                h = REWRITE_HELPER.get(h, h)
                if DROP_HELPER.search(h):
                    f.pop("helper", None)
                else:
                    f["helper"] = h
            opts = f.get("options")
            if opts:
                real = [o for o in opts if not re.match(r"^\s*(\.\.\.|\(~|\(\.\.\.)", o) and "~" not in o[:3]]
                if len(real) < len(opts):
                    f["openOptions"] = True
                f["options"] = real
            if f["type"] == "classCode":
                f["openOptions"] = True
    return p

src = json.load(open(SRC))
by = {p["product"]: p for p in src}
out = []
for p in src:
    if not p.get("sourceSubmissionFound"):
        continue
    q = clean(copy.deepcopy(p))
    name = "Monoline Property & Wind" if p["product"] == "Monoline Property and Monoline Wind" else p["product"]
    out.append({"key": slug(name), "name": name, "segment": p.get("segment", ""),
                "baseLines": p["baseLines"], "derivedFrom": None, "needsReview": False,
                "sections": q["sections"]})
keyed = {o["name"]: o for o in out}

def derive(name, base, segment, baseLines, drop=(), class_options=None, open_class=False, note=""):
    b = copy.deepcopy(keyed[base])
    secs = [s for s in b["sections"] if s["key"] not in drop]
    for s in secs:
        for f in s["fields"]:
            if s["key"] == "classOfBusiness" and f["type"] == "classCode":
                if class_options is not None:
                    f["options"] = class_options
                if open_class:
                    f["openOptions"] = True
    out.append({"key": slug(name), "name": name, "segment": segment, "baseLines": baseLines,
                "derivedFrom": base, "needsReview": True, "note": note, "sections": secs})

CHURCH = ["41650 Churches or other houses of worship"]
derive("General Liability for Restaurants", "Restaurants General Liability & Property", "Restaurants", ["GL"], drop=("propertyDetails",))
derive("Package for Restaurants", "Restaurants General Liability & Property", "Restaurants", ["PACKAGE", "GL", "PROPERTY"])
derive("Retail & Services General Liability", "Retail & Services General Liability & Property", "Retail & Services", ["GL"], drop=("propertyDetails",))
derive("Commercial Package (GL/Property)", "Retail & Services General Liability & Property", "Other", ["PACKAGE", "GL", "PROPERTY"], open_class=True)
derive("Churches and Other Houses of Worship General Liability", "General Liability for Lessor's Risk Only", "Churches", ["GL"], class_options=CHURCH, open_class=True)
derive("Churches and Other Houses of Worship General Liability & Property", "Lessors Risk Only General Liability & Property", "Churches", ["GL", "PROPERTY", "PACKAGE"], class_options=CHURCH, open_class=True)
derive("General Liability for Manufacturing", "General Liability for Lessor's Risk Only", "Manufacturing", ["GL"], class_options=[], open_class=True)
derive("General Liability: Other Segments", "General Liability for Lessor's Risk Only", "Other", ["GL"], class_options=[], open_class=True)

# Lines Benchmark writes that Pathpoint does not offer, so there was nothing to
# capture. Authored from each line's ACORD application and ISO coverage form,
# and flagged for underwriting review before first use.
for p in json.load(open(AUTHORED)):
    q = clean(copy.deepcopy(p))
    out.append({"key": slug(p["product"]), "name": p["product"], "segment": p.get("segment", ""),
                "baseLines": p["baseLines"], "derivedFrom": None, "needsReview": True,
                "note": p["notes"], "sections": q["sections"]})

OUT.write_text(json.dumps({"products": out}, indent=1))
print(len(out), "products ->", OUT.relative_to(ROOT), f"{OUT.stat().st_size//1024} KB")
