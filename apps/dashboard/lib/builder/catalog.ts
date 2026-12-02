import catalog from "./catalog.json";
import type { BuilderProduct, ProductSummary } from "./logic";

/** Server-side product catalog (21 products, ~400 KB — never ship it whole to the browser). */
const PRODUCTS = (catalog as unknown as { products: BuilderProduct[] }).products;

export function getProduct(key: string | null | undefined): BuilderProduct | null {
  if (!key) return null;
  return PRODUCTS.find((p) => p.key === key) ?? null;
}

export function listProducts(): ProductSummary[] {
  return PRODUCTS.map(({ sections, ...p }) => ({
    ...p,
    sectionTitles: sections.map((s) => s.title),
    requiredCount: sections.reduce(
      (n, s) => n + s.fields.filter((f) => f.required && f.type !== "file").length,
      0,
    ),
  }));
}
