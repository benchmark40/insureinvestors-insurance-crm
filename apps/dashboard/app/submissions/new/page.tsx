import { PageShell } from "@/components/page-shell";
import { ProductPicker } from "@/components/builder/product-picker";
import { listProducts } from "@/lib/builder/catalog";
import { requireAuth } from "@/lib/require-auth";

export const dynamic = "force-dynamic";

export default async function NewSubmissionPage() {
  await requireAuth();
  return (
    <PageShell title="New submission">
      <ProductPicker products={listProducts()} mode="new" />
    </PageShell>
  );
}
