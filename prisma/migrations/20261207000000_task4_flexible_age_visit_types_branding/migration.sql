-- Migration: task4_flexible_age_visit_types_branding
-- Purpose: Task 4 — flexible patient age/DOB, clinic-managed visit types with
--   pricing + price snapshots, and clinic branding (uses existing columns).
-- Safety: ADDITIVE ONLY — every statement below preserves all existing records:
--   1. patients."dateOfBirth" becomes NULLABLE (existing dates untouched;
--      a backfill sets ageSource='EXACT_DOB' for every row that has a date).
--   2. New nullable age columns (no artificial dates are ever generated).
--   3. New clinic_visit_types table (per-clinic catalog, tenant-isolated).
--   4. New nullable price-snapshot columns on appointments and visits
--      (historical rows stay NULL = legacy behavior unchanged).
-- Apply with: npx prisma migrate dev  (recommended, matches prisma/schema.prisma)
-- Or manually: psql $DATABASE_URL -f migration.sql  (then npx prisma generate)

-- ── 1) Age source enum ───────────────────────────────────────────────
CREATE TYPE "AgeSource" AS ENUM ('EXACT_DOB', 'BIRTH_YEAR', 'AGE_ONLY');

-- ── 2) patients — flexible age/DOB (spec §5) ─────────────────────────
ALTER TABLE "patients" ALTER COLUMN "dateOfBirth" DROP NOT NULL;
ALTER TABLE "patients" ADD COLUMN "birthYear" INTEGER;
ALTER TABLE "patients" ADD COLUMN "ageAtRegistration" INTEGER;
ALTER TABLE "patients" ADD COLUMN "ageRecordedAt" TIMESTAMP(3);
ALTER TABLE "patients" ADD COLUMN "ageSource" "AgeSource";

-- Backfill: every existing patient with a real date of birth is EXACT_DOB.
-- Rows without a date keep NULL — no artificial dates are invented.
UPDATE "patients" SET "ageSource" = 'EXACT_DOB' WHERE "dateOfBirth" IS NOT NULL;

-- ── 3) clinic_visit_types — clinic-managed catalog (spec §13) ────────
CREATE TABLE "clinic_visit_types" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameAr" TEXT,
    "description" TEXT,
    "defaultPrice" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clinic_visit_types_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "clinic_visit_types_clinicId_name_key" ON "clinic_visit_types"("clinicId", "name");
CREATE INDEX "clinic_visit_types_clinicId_isActive_idx" ON "clinic_visit_types"("clinicId", "isActive");

ALTER TABLE "clinic_visit_types" ADD CONSTRAINT "clinic_visit_types_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── 4) appointments — price snapshot at booking (spec §17/§31) ───────
ALTER TABLE "appointments" ADD COLUMN "visitTypeId" TEXT;
ALTER TABLE "appointments" ADD COLUMN "visitTypeName" TEXT;
ALTER TABLE "appointments" ADD COLUMN "basePrice" DECIMAL(10,2);
ALTER TABLE "appointments" ADD COLUMN "finalPrice" DECIMAL(10,2);
ALTER TABLE "appointments" ADD COLUMN "priceOverridden" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "appointments" ADD COLUMN "priceOverrideReason" TEXT;
ALTER TABLE "appointments" ADD COLUMN "priceOverriddenById" TEXT;
ALTER TABLE "appointments" ADD COLUMN "priceOverriddenByName" TEXT;
ALTER TABLE "appointments" ADD COLUMN "priceOverriddenAt" TIMESTAMP(3);

CREATE INDEX "appointments_visitTypeId_idx" ON "appointments"("visitTypeId");

ALTER TABLE "appointments" ADD CONSTRAINT "appointments_visitTypeId_fkey"
  FOREIGN KEY ("visitTypeId") REFERENCES "clinic_visit_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ── 5) visits — same snapshot, copied at check-in (spec §31/§32) ─────
ALTER TABLE "visits" ADD COLUMN "visitTypeId" TEXT;
ALTER TABLE "visits" ADD COLUMN "visitTypeName" TEXT;
ALTER TABLE "visits" ADD COLUMN "basePrice" DECIMAL(10,2);
ALTER TABLE "visits" ADD COLUMN "finalPrice" DECIMAL(10,2);
ALTER TABLE "visits" ADD COLUMN "priceOverridden" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "visits" ADD COLUMN "priceOverrideReason" TEXT;
ALTER TABLE "visits" ADD COLUMN "priceOverriddenById" TEXT;
ALTER TABLE "visits" ADD COLUMN "priceOverriddenByName" TEXT;
ALTER TABLE "visits" ADD COLUMN "priceOverriddenAt" TIMESTAMP(3);

CREATE INDEX "visits_visitTypeId_idx" ON "visits"("visitTypeId");

ALTER TABLE "visits" ADD CONSTRAINT "visits_visitTypeId_fkey"
  FOREIGN KEY ("visitTypeId") REFERENCES "clinic_visit_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Done. Historical amounts and visit-type labels are untouched:
-- old rows keep NULL snapshots and their stored notes/labels.