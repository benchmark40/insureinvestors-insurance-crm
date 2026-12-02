import type { getSubmissionByUuid } from "@/lib/actions/submissions";

type SubmissionLocations = NonNullable<Awaited<ReturnType<typeof getSubmissionByUuid>>>["locations"];

/**
 * Submission locations in the shape the location/building editors take:
 * Prisma Decimals become strings so they can cross into client components.
 * Shared by the submission page's Properties tab and the builder's Property
 * Details step.
 */
export function toLocationEditValues(locations: SubmissionLocations) {
  return locations.map((loc) => ({
    id: loc.id,
    uuid: loc.uuid,
    locationNumber: loc.locationNumber,
    namedInsured: loc.namedInsured,
    addressLine1: loc.addressLine1,
    addressLine2: loc.addressLine2,
    city: loc.city,
    state: loc.state,
    zipCode: loc.zipCode,
    reapiPropertyId: loc.reapiPropertyId,
    mortgageeName: loc.mortgageeName,
    occupancyClass: loc.occupancyClass,
    commercialCookingExposure: loc.commercialCookingExposure,
    vacancyPresent: loc.vacancyPresent,
    demolitionPlanned: loc.demolitionPlanned,
    renovationDuringPolicyTerm: loc.renovationDuringPolicyTerm,
    nfpaNoncompliant: loc.nfpaNoncompliant,
    occupancyBelow60pct: loc.occupancyBelow60pct,
    tenantOwnedByApplicant: loc.tenantOwnedByApplicant,
    breachedBuildingCodes5y: loc.breachedBuildingCodes5y,
    hasHazardousChemicalsTenant: loc.hasHazardousChemicalsTenant,
    warehouseOtherThanGeneral: loc.warehouseOtherThanGeneral,
    warehouseOtherUseDescription: loc.warehouseOtherUseDescription,
    buildings: loc.buildings.map((b) => ({
      id: b.id,
      buildingNumber: b.buildingNumber,
      name: b.name,
      yearBuilt: b.yearBuilt,
      yearRenovated: b.yearRenovated,
      totalSqft: b.totalSqft,
      numStories: b.numStories,
      numUnits: b.numUnits,
      propertyType: b.propertyType,
      propertyUsage: b.propertyUsage,
      tenantType: b.tenantType,
      occupancyPercent: b.occupancyPercent
        ? b.occupancyPercent.toString()
        : null,
      constructionType: b.constructionType,
      roofType: b.roofType,
      roofCoveringType: b.roofCoveringType,
      roofCoveringYear: b.roofCoveringYear,
      electricalType: b.electricalType,
      electricalYear: b.electricalYear,
      plumbingType: b.plumbingType,
      plumbingYear: b.plumbingYear,
      hvacType: b.hvacType,
      hvacYear: b.hvacYear,
      sprinklered: b.sprinklered,
      sprinklerCoveragePct: b.sprinklerCoveragePct
        ? b.sprinklerCoveragePct.toString()
        : null,
      burglarAlarmType: b.burglarAlarmType,
      fireAlarmType: b.fireAlarmType,
      fireProtection: b.fireProtection,
      propertyCondition: b.propertyCondition,
      buildingExterior: b.buildingExterior,
      pool: b.pool,
      walkwaysDriveways: b.walkwaysDriveways,
      insurableValue: b.insurableValue ? b.insurableValue.toString() : null,
      replacementCost: b.replacementCost ? b.replacementCost.toString() : null,
      replacementPerSqft: b.replacementPerSqft
        ? b.replacementPerSqft.toString()
        : null,
      suggestedRent: b.suggestedRent ? b.suggestedRent.toString() : null,
      hazardKnobAndTubeWiring: b.hazardKnobAndTubeWiring,
      hazardFuses: b.hazardFuses,
      hazardFederalPacificPanel: b.hazardFederalPacificPanel,
      hazardZinscoPanel: b.hazardZinscoPanel,
      hazardPigtailWiring: b.hazardPigtailWiring,
      hazardAluminumWiring: b.hazardAluminumWiring,
      hazardPolybutylenePlumbing: b.hazardPolybutylenePlumbing,
      hazardSteelIronPlumbing: b.hazardSteelIronPlumbing,
      hazardEifsOver20pct: b.hazardEifsOver20pct,
      overThreeStories: b.overThreeStories,
      preExistingDamage: b.preExistingDamage,
      hazardNoCentralStationAlarm: b.hazardNoCentralStationAlarm,
      hazardSupplementalHeating: b.hazardSupplementalHeating,
    })),
  }));
}
