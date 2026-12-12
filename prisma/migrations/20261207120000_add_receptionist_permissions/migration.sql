-- prisma/migrations/20261207120000_add_receptionist_permissions/migration.sql
-- Task 3 Part 3 — Granular Receptionist Permissions.
-- SAFE, ADDITIVE migration: creates two new tables only. No existing column,
-- table, index or row is modified or dropped. Existing receptionist accounts
-- are untouched and keep their current effective access (no profile row =
-- LEGACY mode = the role's existing behavior).

-- CreateEnum is not needed: mode is validated at the application layer and
-- stored as a constrained text value ("LEGACY" | "CUSTOM").

-- ── 1) Per-user permission profile (mode marker) ─────────────────────────────
CREATE TABLE "user_permission_profiles" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'LEGACY',
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_permission_profiles_pkey" PRIMARY KEY ("id")
);

-- ── 2) Individual permission rows (only meaningful when mode = 'CUSTOM') ─────
CREATE TABLE "user_permissions" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "permissionKey" TEXT NOT NULL,
    "granted" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_permissions_pkey" PRIMARY KEY ("id")
);

-- ── Unique constraints ────────────────────────────────────────────────────────
CREATE UNIQUE INDEX "user_permission_profiles_userId_key" ON "user_permission_profiles"("userId");
CREATE UNIQUE INDEX "user_permissions_profileId_permissionKey_key" ON "user_permissions"("profileId", "permissionKey");

-- ── Lookup indexes ────────────────────────────────────────────────────────────
CREATE INDEX "user_permissions_profileId_idx" ON "user_permissions"("profileId");
CREATE INDEX "user_permission_profiles_updatedById_idx" ON "user_permission_profiles"("updatedById");

-- ── Foreign keys ──────────────────────────────────────────────────────────────
-- Cascade on the target user: deleting a user removes their permission rows
-- (same semantics as the user's other personal records).
ALTER TABLE "user_permission_profiles"
  ADD CONSTRAINT "user_permission_profiles_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "user_permission_profiles"
  ADD CONSTRAINT "user_permission_profiles_updatedById_fkey"
  FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "user_permissions"
  ADD CONSTRAINT "user_permissions_profileId_fkey"
  FOREIGN KEY ("profileId") REFERENCES "user_permission_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;