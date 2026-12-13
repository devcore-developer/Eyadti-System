-- ═══════════════════════════════════════════════════════════════
-- Doctor Onboarding Portal — additive migration
-- Safe: creates one enum + one table + indexes. Touches nothing else.
-- ═══════════════════════════════════════════════════════════════

CREATE TYPE "DoctorOnboardingStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'SUBMITTED', 'SUBMITTED_INCOMPLETE', 'UNDER_REVIEW', 'APPROVED', 'ACTIVATED');

CREATE TABLE "doctor_onboarding_requests" (
    "id" TEXT NOT NULL,
    "doctorName" TEXT NOT NULL,
    "contactEmail" TEXT,
    "contactPhone" TEXT,
    "specialty" TEXT,
    "notes" TEXT,
    "status" "DoctorOnboardingStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "tokenHash" TEXT NOT NULL,
    "tokenExpiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "lastAccessedAt" TIMESTAMP(3),
    "accessCount" INTEGER NOT NULL DEFAULT 0,
    "draftData" JSONB,
    "missingSections" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "completionPercent" INTEGER NOT NULL DEFAULT 0,
    "currentStep" INTEGER NOT NULL DEFAULT 0,
    "maxStepReached" INTEGER NOT NULL DEFAULT 0,
    "submittedAt" TIMESTAMP(3),
    "isPartialSubmission" BOOLEAN NOT NULL DEFAULT false,
    "reviewedAt" TIMESTAMP(3),
    "reviewNotes" TEXT,
    "provisionedClinicId" TEXT,
    "provisionedUserId" TEXT,
    "activatedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "doctor_onboarding_requests_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "doctor_onboarding_requests_tokenHash_key" ON "doctor_onboarding_requests"("tokenHash");

CREATE INDEX "doctor_onboarding_requests_status_idx" ON "doctor_onboarding_requests"("status");
CREATE INDEX "doctor_onboarding_requests_createdById_idx" ON "doctor_onboarding_requests"("createdById");
CREATE INDEX "doctor_onboarding_requests_tokenExpiresAt_idx" ON "doctor_onboarding_requests"("tokenExpiresAt");