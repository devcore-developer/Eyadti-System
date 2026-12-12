// src/lib/permissions/user-permissions.ts
//
// Task 3 Part 3 — server-side enforcement of granular Receptionist permissions.
//
// Effective authorization rule (spec §20):
//   Clinic Feature Enabled (Task 2 / feature layers) AND Role Allows (requireRole)
//   AND User Permission Allows (this file)
//
// Backward compatibility (spec §18):
//   A receptionist account WITHOUT a UserPermissionProfile row (mode LEGACY)
//   keeps exactly the capabilities the RECEPTIONIST role has today
//   (RECEPTIONIST_LEGACY_PERMISSION_KEYS). Only when a Clinic ADMIN explicitly
//   customizes an account (mode CUSTOM) do the stored rows decide access.
//   In CUSTOM mode any catalog key without a granted row is DENIED (fail-closed).
//
// Caching: identical pattern to src/lib/features/entitlements.ts — a short TTL
// safety net, while every mutation calls invalidateUserPermissions() explicitly.

import { auth } from "@/lib/auth"
import { prisma } from "@/lib/db"
import { AuthorizationError, AuthenticationError } from "@/lib/permissions"
import {
  RECEPTIONIST_LEGACY_PERMISSION_KEYS,
  isValidReceptionistPermissionKey,
} from "@/lib/permissions/receptionist-catalog"
import { redirect } from "next/navigation"

export type ReceptionistPermissionMode = "LEGACY" | "CUSTOM"

const CACHE_TTL_MS = 15_000 // safety net only — mutations call invalidateUserPermissions()
const cache = new Map<string, { keys: Set<string>; mode: ReceptionistPermissionMode; expiresAt: number }>()

export function invalidateUserPermissions(userId: string): void {
  cache.delete(userId)
}

export function invalidateAllUserPermissions(): void {
  cache.clear()
}

// ── Resolution ───────────────────────────────────────────────────────────────

async function resolveUserPermissions(userId: string): Promise<{ keys: Set<string>; mode: ReceptionistPermissionMode }> {
  const profile = await prisma.userPermissionProfile.findUnique({
    where: { userId },
    select: {
      mode: true,
      permissions: { select: { permissionKey: true, granted: true } },
    },
  })

  // No profile (or LEGACY) → the current role behavior, unchanged.
  if (!profile || profile.mode !== "CUSTOM") {
    return { keys: new Set(RECEPTIONIST_LEGACY_PERMISSION_KEYS), mode: "LEGACY" }
  }

  const keys = new Set<string>()
  for (const row of profile.permissions) {
    if (row.granted && isValidReceptionistPermissionKey(row.permissionKey)) {
      keys.add(row.permissionKey)
    }
  }
  return { keys, mode: "CUSTOM" }
}

export async function getEffectiveUserPermissions(userId: string): Promise<Set<string>> {
  const now = Date.now()
  const hit = cache.get(userId)
  if (hit && hit.expiresAt > now) return hit.keys

  const { keys, mode } = await resolveUserPermissions(userId)
  cache.set(userId, { keys, mode, expiresAt: now + CACHE_TTL_MS })
  return keys
}

export async function getUserPermissionMode(userId: string): Promise<ReceptionistPermissionMode> {
  const now = Date.now()
  const hit = cache.get(userId)
  if (hit && hit.expiresAt > now) return hit.mode
  const { keys, mode } = await resolveUserPermissions(userId)
  cache.set(userId, { keys, mode, expiresAt: now + CACHE_TTL_MS })
  return mode
}

/** Non-throwing check usable for conditional queries. Unknown keys are denied. */
export async function hasUserPermission(userId: string, permissionKey: string): Promise<boolean> {
  const keys = await getEffectiveUserPermissions(userId)
  return keys.has(permissionKey)
}

// ── Server Action guard ──────────────────────────────────────────────────────

/**
 * Guard for Server Actions. Behavior by role:
 *   - RECEPTIONIST: requires the individual permission; throws AuthorizationError.
 *   - ADMIN / DOCTOR / SUPER_ADMIN: passes through — the existing role layer
 *     (requireRole lists / requireFinancialAccess / …) continues to govern them
 *     unchanged (spec §22: do not change the experience of other roles).
 *
 * Resolves the user + clinic context from the trusted server session — never
 * from client-provided identifiers (spec §20).
 */
export async function requireUserPermission(permissionKey: string): Promise<{
  userId: string
  clinicId: string | null
  role: string
}> {
  const session = await auth()
  if (!session?.user) throw new AuthenticationError()

  const { id: userId, role, clinicId } = session.user

  if (role === "RECEPTIONIST") {
    const keys = await getEffectiveUserPermissions(userId)
    if (!keys.has(permissionKey)) {
      throw new AuthorizationError(
        "You do not have permission to perform this action. Ask your clinic administrator for access."
      )
    }
  }

  return { userId, clinicId: clinicId ?? null, role }
}

// ── Page-route guard ─────────────────────────────────────────────────────────

/**
 * Guard for dashboard PAGE routes (spec §21 — direct URL access is rejected
 * server-side). For a RECEPTIONIST without the permission, redirects to the
 * dashboard with a `denied` marker. Other roles pass through unchanged.
 */
export async function requireReceptionistPagePermission(permissionKey: string): Promise<void> {
  const session = await auth()
  if (!session?.user) redirect("/login")
  if (session.user.role !== "RECEPTIONIST") return

  const keys = await getEffectiveUserPermissions(session.user.id)
  if (!keys.has(permissionKey)) {
    redirect("/dashboard?denied=" + encodeURIComponent(permissionKey))
  }
}

// ── Convenience for server components (sidebar / layout) ─────────────────────

/** Flat list of effective permission keys for one user (for client props). */
export async function getEffectiveUserPermissionList(userId: string): Promise<string[]> {
  const keys = await getEffectiveUserPermissions(userId)
  return [...keys]
}