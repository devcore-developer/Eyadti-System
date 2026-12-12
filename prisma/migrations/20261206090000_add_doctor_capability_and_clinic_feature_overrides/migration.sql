-- Task 2 — ADMIN + Doctor capability & Super Admin per-clinic feature overrides
-- Apply with: npx prisma migrate deploy

-- 1) ADMIN accounts can optionally hold doctor capability (role stays ADMIN)
ALTER TABLE "users" ADD COLUMN "isDoctor" BOOLEAN NOT NULL DEFAULT false;

-- 2) Patient responsible-doctor assignment (nullable: existing patients stay untouched)
ALTER TABLE "patients" ADD COLUMN "primaryDoctorId" TEXT;
CREATE INDEX "patients_primaryDoctorId_idx" ON "patients"("primaryDoctorId");

-- 3) Per-clinic feature overrides (Super Admin granular feature control)
CREATE TABLE "clinic_feature_overrides" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "featureKey" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "note" TEXT,
    "expiresAt" TIMESTAMP(3),
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clinic_feature_overrides_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "clinic_feature_overrides_clinicId_featureKey_key" ON "clinic_feature_overrides"("clinicId", "featureKey");
CREATE INDEX "clinic_feature_overrides_clinicId_idx" ON "clinic_feature_overrides"("clinicId");

-- Foreign keys
ALTER TABLE "patients" ADD CONSTRAINT "patients_primaryDoctorId_fkey" FOREIGN KEY ("primaryDoctorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "clinic_feature_overrides" ADD CONSTRAINT "clinic_feature_overrides_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "clinic_feature_overrides" ADD CONSTRAINT "clinic_feature_overrides_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;