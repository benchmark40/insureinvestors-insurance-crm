"use server";

import { db } from "@insureinvestorsv2/db";

import { requireAuth } from "@/lib/require-auth";

export async function getPolicyByUuid(uuid: string) {
  const { customerWhere } = await requireAuth();
  return db.policy.findFirst({
    where: { uuid, customer: customerWhere },
    include: {
      customer: true,
      carrier: true,
      // The submission this policy was bound from (null for AMS360 imports).
      // Its GL limits/classifications and documents feed the read-only line
      // tabs on the policy page.
      submission: {
        include: {
          glCoverage: true,
          glClassifications: {
            orderBy: [{ location: { locationNumber: "asc" } }, { id: "asc" }],
            include: { location: true },
          },
          documents: { orderBy: { uploadedAt: "desc" } },
        },
      },
      boundQuote: { include: { carrier: true } },
      transactions: {
        orderBy: { effectiveDate: "desc" },
        include: {
          invoice: true,
          buildingCoverages: {
            orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
            include: {
              building: { include: { location: true } },
              lineOfBusiness: true,
            },
          },
        },
      },
      linesOfBusiness: {
        orderBy: { id: "asc" },
        include: { writingCompany: true },
      },
      locations: {
        orderBy: { locationNumber: "asc" },
        include: { buildings: { orderBy: { buildingNumber: "asc" } } },
      },
    },
  });
}
