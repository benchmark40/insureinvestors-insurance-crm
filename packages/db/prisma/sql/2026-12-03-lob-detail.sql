-- Line-of-business policy detail: commercial auto, workers compensation, umbrella.
--
-- Additive only: 5 new tables, 1 new enum, 3 new values on CoverageType.
-- Nothing is dropped, renamed or retyped, so it is safe to run against a
-- populated database while the apps are serving traffic.
--
-- Apply with:
--   npx prisma db execute --schema packages/db/prisma/schema.prisma \
--     --file packages/db/prisma/sql/2026-12-03-lob-detail.sql
--
-- Do NOT apply these changes with `prisma db push`. This database carries three
-- tables that no version of schema.prisma declares — CarrierAppetite (636 rows),
-- Lead (130 rows) and IntegrationSync (3 rows) as of 2026-12-03 — and db push
-- offers to drop them. Run this file instead, or resolve that drift first.
--
-- ALTER TYPE ... ADD VALUE is committed before the new values are usable in the
-- same transaction; PostgreSQL 12+ accepts the statements as written here.

-- CreateEnum
CREATE TYPE "UnderlyingLine" AS ENUM ('general_liability', 'commercial_auto', 'employers_liability', 'liquor_liability', 'garagekeepers', 'other');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "CoverageType" ADD VALUE 'personal_property';
ALTER TYPE "CoverageType" ADD VALUE 'fair_rental_value';
ALTER TYPE "CoverageType" ADD VALUE 'additional_living_expense';

-- CreateTable
CREATE TABLE "PolicyVehicle" (
    "id" SERIAL NOT NULL,
    "transactionId" INTEGER NOT NULL,
    "lineOfBusinessId" INTEGER NOT NULL,
    "vehicleNumber" INTEGER NOT NULL,
    "year" INTEGER,
    "make" TEXT NOT NULL DEFAULT '',
    "model" TEXT NOT NULL DEFAULT '',
    "vin" TEXT NOT NULL DEFAULT '',
    "bodyType" TEXT NOT NULL DEFAULT '',
    "weightClass" TEXT NOT NULL DEFAULT '',
    "costNew" DECIMAL(12,2),
    "statedAmount" DECIMAL(12,2),
    "garagingLocationId" INTEGER,
    "useClass" TEXT NOT NULL DEFAULT '',
    "businessUsePct" INTEGER,
    "radius" TEXT NOT NULL DEFAULT '',
    "liabilityIncluded" BOOLEAN NOT NULL DEFAULT true,
    "comprehensiveDeductible" DECIMAL(10,2),
    "collisionDeductible" DECIMAL(10,2),
    "premium" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PolicyVehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PolicyDriver" (
    "id" SERIAL NOT NULL,
    "transactionId" INTEGER NOT NULL,
    "lineOfBusinessId" INTEGER NOT NULL,
    "firstName" TEXT NOT NULL DEFAULT '',
    "lastName" TEXT NOT NULL DEFAULT '',
    "dateOfBirth" DATE,
    "licenseNumber" TEXT NOT NULL DEFAULT '',
    "licenseState" TEXT NOT NULL DEFAULT '',
    "dateHired" DATE,
    "yearsExperience" INTEGER,
    "hasCdl" BOOLEAN NOT NULL DEFAULT false,
    "accidentsLast3Years" INTEGER NOT NULL DEFAULT 0,
    "violationsLast3Years" INTEGER NOT NULL DEFAULT 0,
    "isExcluded" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PolicyDriver_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PolicyWorkersCompDetail" (
    "id" SERIAL NOT NULL,
    "transactionId" INTEGER NOT NULL,
    "lineOfBusinessId" INTEGER NOT NULL,
    "riskId" TEXT NOT NULL DEFAULT '',
    "ratingBureau" TEXT NOT NULL DEFAULT '',
    "experienceMod" DECIMAL(6,4),
    "modEffectiveDate" DATE,
    "elEachAccident" DECIMAL(14,2),
    "elDiseaseEachEmployee" DECIMAL(14,2),
    "elDiseasePolicyLimit" DECIMAL(14,2),
    "uslhIncluded" BOOLEAN NOT NULL DEFAULT false,
    "voluntaryComp" BOOLEAN NOT NULL DEFAULT false,
    "foreignCoverage" BOOLEAN NOT NULL DEFAULT false,
    "blanketWaiver" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "PolicyWorkersCompDetail_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PolicyWorkersCompClass" (
    "id" SERIAL NOT NULL,
    "transactionId" INTEGER NOT NULL,
    "lineOfBusinessId" INTEGER NOT NULL,
    "locationId" INTEGER,
    "state" TEXT NOT NULL DEFAULT '',
    "classCode" TEXT NOT NULL,
    "classDescription" TEXT NOT NULL DEFAULT '',
    "employeesFullTime" INTEGER NOT NULL DEFAULT 0,
    "employeesPartTime" INTEGER NOT NULL DEFAULT 0,
    "annualPayroll" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "rate" DECIMAL(10,4),
    "manualPremium" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "includesOwnerPayroll" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PolicyWorkersCompClass_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PolicyUnderlyingCoverage" (
    "id" SERIAL NOT NULL,
    "transactionId" INTEGER NOT NULL,
    "lineOfBusinessId" INTEGER NOT NULL,
    "underlyingLine" "UnderlyingLine" NOT NULL,
    "carrierId" INTEGER,
    "carrierName" TEXT NOT NULL DEFAULT '',
    "policyNumber" TEXT NOT NULL DEFAULT '',
    "effectiveDate" DATE,
    "expirationDate" DATE,
    "eachOccurrenceLimit" DECIMAL(14,2),
    "aggregateLimit" DECIMAL(14,2),
    "productsAggregateLimit" DECIMAL(14,2),
    "underlyingPremium" DECIMAL(12,2),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PolicyUnderlyingCoverage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PolicyVehicle_transactionId_idx" ON "PolicyVehicle"("transactionId");

-- CreateIndex
CREATE INDEX "PolicyVehicle_lineOfBusinessId_idx" ON "PolicyVehicle"("lineOfBusinessId");

-- CreateIndex
CREATE INDEX "PolicyVehicle_vin_idx" ON "PolicyVehicle"("vin");

-- CreateIndex
CREATE INDEX "PolicyDriver_transactionId_idx" ON "PolicyDriver"("transactionId");

-- CreateIndex
CREATE INDEX "PolicyDriver_lineOfBusinessId_idx" ON "PolicyDriver"("lineOfBusinessId");

-- CreateIndex
CREATE INDEX "PolicyWorkersCompDetail_lineOfBusinessId_idx" ON "PolicyWorkersCompDetail"("lineOfBusinessId");

-- CreateIndex
CREATE UNIQUE INDEX "PolicyWorkersCompDetail_transactionId_lineOfBusinessId_key" ON "PolicyWorkersCompDetail"("transactionId", "lineOfBusinessId");

-- CreateIndex
CREATE INDEX "PolicyWorkersCompClass_transactionId_idx" ON "PolicyWorkersCompClass"("transactionId");

-- CreateIndex
CREATE INDEX "PolicyWorkersCompClass_lineOfBusinessId_idx" ON "PolicyWorkersCompClass"("lineOfBusinessId");

-- CreateIndex
CREATE INDEX "PolicyWorkersCompClass_classCode_idx" ON "PolicyWorkersCompClass"("classCode");

-- CreateIndex
CREATE INDEX "PolicyUnderlyingCoverage_transactionId_idx" ON "PolicyUnderlyingCoverage"("transactionId");

-- CreateIndex
CREATE INDEX "PolicyUnderlyingCoverage_lineOfBusinessId_idx" ON "PolicyUnderlyingCoverage"("lineOfBusinessId");

-- AddForeignKey
ALTER TABLE "PolicyVehicle" ADD CONSTRAINT "PolicyVehicle_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "PolicyTransaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicyVehicle" ADD CONSTRAINT "PolicyVehicle_lineOfBusinessId_fkey" FOREIGN KEY ("lineOfBusinessId") REFERENCES "PolicyLineOfBusiness"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicyVehicle" ADD CONSTRAINT "PolicyVehicle_garagingLocationId_fkey" FOREIGN KEY ("garagingLocationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicyDriver" ADD CONSTRAINT "PolicyDriver_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "PolicyTransaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicyDriver" ADD CONSTRAINT "PolicyDriver_lineOfBusinessId_fkey" FOREIGN KEY ("lineOfBusinessId") REFERENCES "PolicyLineOfBusiness"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicyWorkersCompDetail" ADD CONSTRAINT "PolicyWorkersCompDetail_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "PolicyTransaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicyWorkersCompDetail" ADD CONSTRAINT "PolicyWorkersCompDetail_lineOfBusinessId_fkey" FOREIGN KEY ("lineOfBusinessId") REFERENCES "PolicyLineOfBusiness"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicyWorkersCompClass" ADD CONSTRAINT "PolicyWorkersCompClass_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "PolicyTransaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicyWorkersCompClass" ADD CONSTRAINT "PolicyWorkersCompClass_lineOfBusinessId_fkey" FOREIGN KEY ("lineOfBusinessId") REFERENCES "PolicyLineOfBusiness"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicyWorkersCompClass" ADD CONSTRAINT "PolicyWorkersCompClass_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicyUnderlyingCoverage" ADD CONSTRAINT "PolicyUnderlyingCoverage_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "PolicyTransaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicyUnderlyingCoverage" ADD CONSTRAINT "PolicyUnderlyingCoverage_lineOfBusinessId_fkey" FOREIGN KEY ("lineOfBusinessId") REFERENCES "PolicyLineOfBusiness"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicyUnderlyingCoverage" ADD CONSTRAINT "PolicyUnderlyingCoverage_carrierId_fkey" FOREIGN KEY ("carrierId") REFERENCES "Carrier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

