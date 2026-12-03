import { notFound } from "next/navigation";


import { Builder } from "@/components/builder/builder";
import { ProductPicker } from "@/components/builder/product-picker";
import { PageShell } from "@/components/page-shell";
import { PropertiesTab } from "@/components/submission/properties-tab";
import { getSubmissionByUuid } from "@/lib/actions/submissions";
import { getProduct, listProducts } from "@/lib/builder/catalog";
import { propertyRequirements } from "@/lib/builder/logic";
import { resolveAnswers } from "@/lib/builder/resolve";
import { lookupMortgagee, mortgageesByPayee } from "@/lib/reference/mortgagees";
import { toLocationEditValues } from "@/lib/submission-locations";

export const dynamic = "force-dynamic";

export default async function BuildSubmissionPage({
  params,
  searchParams,
}: {
  params: Promise<{ uuid: string }>;
  searchParams: Promise<{ step?: string }>;
}) {
  const { uuid } = await params;
  const { step } = await searchParams;
  const submission = await getSubmissionByUuid(uuid);
  if (!submission) notFound();

  const product = getProduct(submission.productKey);
  if (!product) {
    return (
      <PageShell title="Submission builder">
        <ProductPicker products={listProducts()} mode="assign" submissionUuid={uuid} />
      </PageShell>
    );
  }

  const answers = resolveAnswers(product, submission);
  const hasProperty = product.sections.some((s) => s.key === "propertyDetails");
  const locations = toLocationEditValues(submission.locations);
  const mortgagees = await mortgageesByPayee(locations.map((l) => l.mortgageeName));
  const propertyProgress = hasProperty
    ? propertyRequirements(
        locations.map((l) => ({
          locationNumber: l.locationNumber,
          addressLine1: l.addressLine1,
          buildings: l.buildings.map((b) => ({
            buildingNumber: b.buildingNumber,
            yearBuilt: b.yearBuilt,
            totalSqft: b.totalSqft,
            constructionType: b.constructionType,
            insurableValue: b.insurableValue,
          })),
        })),
      )
    : undefined;

  return (
    <PageShell title={submission.namedInsured || submission.customer.businessName || "Submission builder"}>
      <Builder
        uuid={uuid}
        productName={product.name}
        baseLines={product.baseLines}
        needsReview={product.needsReview}
        derivedFrom={product.derivedFrom}
        sections={product.sections}
        initialAnswers={answers}
        initialStep={step ?? ""}
        status={submission.status}
        propertyProgress={propertyProgress}
        propertySlot={
          hasProperty ? (
            <PropertiesTab
              submissionUuid={uuid}
              locations={locations.map((l) => ({ ...l, mortgagee: lookupMortgagee(mortgagees, l.mortgageeName) }))}
            />
          ) : undefined
        }
      />
    </PageShell>
  );
}
