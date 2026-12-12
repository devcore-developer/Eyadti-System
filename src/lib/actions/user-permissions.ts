// src/lib/actions/user-permissions.ts
//
// Task 3 Part 3 (spec §17/§24/§25) — Clinic ADMIN permission management for
// Receptionist accounts, usable after creation (Staff Management →
// Receptionist → Manage Permissions). All operations are:
//   - ADMIN/SUPER_ADMIN only (requireUserManagement)
//   - tenant-isolated (target must belong to the acting admin's clinic)
//   - RECEPTIONIST-only targets
//   - audit-logged with acting admin, target, previous and new values

"use server"

import { prisma } from "@/lib/db"
import { requireUserManagement, AuthenticationError, AuthorizationError } from "@/lib/permissions"
import { auditLog } from "@/lib/services/audit"
import { writeUserPermissions } from "@/lib/services/user-permissions-write"
import { getEffectiveUserPermissions, invalidateUserPermissions } from "@/lib/permissions/user-permissions"
import { RECEPTIONIST_PERMISSION_KEYS } from "@/lib/permissions/receptionist-catalog"
import { revalidatePath } from "next/cache"
import type { ActionResult } from "@/types"

type ReceptionistPermissionConfig = {
  success: boolean
  error?: string
  data?: {
    userId: string
    userName: string
    email: string
    mode: "LEGACY" | "CUSTOM"
    grantedKeys: string[]
    effectiveKeys: string[]
  }
}

function handleAuthError(error: unknown): ActionResult {
  if (error instanceof AuthenticationError) return { success: false, error: error.message }
  if (error instanceof AuthorizationError) return { success: false, error: error.message }
  return { success: false, error: "An unexpected error occurred" }
}

async function loadTargetReceptionist(clinicId: string, userId: string) {
  return prisma.user.findFirst({
    where: { id: userId, clinicId, role: "RECEPTIONIST" },
    select: { id: true, name: true, email: true, role: true },
  })
}

// ─── Read current configuration ──────────────────────────────────────────────
export async function getReceptionistPermissionConfig(userId: string): Promise<ReceptionistPermissionConfig> {
  try {
    const session = await requireUserManagement()
    const target = await loadTargetReceptionist(session.clinicId, userId)
    if (!target) return { success: false, error: "Receptionist not found in your clinic." }

    const profile = await prisma.userPermissionProfile.findUnique({
      where: { userId },
      select: {
        mode: true,
        permissions: { select: { permissionKey: true, granted: true } },
      },
    })

    const mode = profile?.mode === "CUSTOM" ? "CUSTOM" : "LEGACY"
    const grantedKeys =
      mode === "CUSTOM"
        ? profile!.permissions.filter(r => r.granted).map(r => r.permissionKey)
        : []
    const effectiveKeys = [...(await getEffectiveUserPermissions(userId))]

    return {
      success: true,
      data: {
        userId: target.id,
        userName: target.name,
        email: target.email,
        mode,
        grantedKeys,
        effectiveKeys,
      },
    }
  } catch (error) {
    if ((error as any)?.name === "AuthenticationError" || (error as any)?.name === "AuthorizationError") {
      return { success: false, error: (error as Error).message }
    }
    console.error("getReceptionistPermissionConfig error:", error)
    return { success: false, error: "Failed to load permission configuration." }
  }
}

// ─── Save configuration (grant/revoke/change — spec §17) ────────────────────
export async function updateReceptionistPermissions(
  userId: string,
  mode: "LEGACY" | "CUSTOM",
  grantedKeys: string[]
): Promise<ActionResult> {
  try {
    const session = await requireUserManagement()
    if (!session.clinicId) return { success: false, error: "Clinic context is required." }

    // A Clinic ADMIN must never be able to manage permissions outside the clinic,
    // and only Receptionist accounts are permission-managed (spec §24).
    const target = await loadTargetReceptionist(session.clinicId, userId)
    if (!target) return { success: false, error: "Receptionist not found in your clinic." }

    if (mode !== "LEGACY" && mode !== "CUSTOM") {
      return { success: false, error: "Invalid permission mode." }
    }

    if (mode === "CUSTOM") {
      const unknown = grantedKeys.filter(k => !RECEPTIONIST_PERMISSION_KEYS.includes(k))
      if (unknown.length > 0) {
        return { success: false, error: "Unknown permission keys rejected." }
      }
    }

    const { granted, revoked } = await writeUserPermissions(
      userId,
      mode,
      grantedKeys,
      session.userId
    )

    // ── Audit trail (spec §25): one entry per changed permission ──
    for (const key of granted) {
      await auditLog({
        clinicId: session.clinicId,
        userId: session.userId,
        action: "PERMISSION_GRANTED",
        entityType: "USER",
        entityId: userId,
        newValues: { permissionKey: key, targetUser: target.email, mode },
      })
    }
    for (const key of revoked) {
      await auditLog({
        clinicId: session.clinicId,
        userId: session.userId,
        action: "PERMISSION_REVOKED",
        entityType: "USER",
        entityId: userId,
        oldValues: { permissionKey: key, targetUser: target.email },
        newValues: { mode },
      })
    }

    invalidateUserPermissions(userId)
    revalidatePath("/admin/users")
    revalidatePath(`/admin/users/${userId}/permissions`)
    revalidatePath("/dashboard")
    return { success: true, message: "Permissions updated." }
  } catch (error) {
    if ((error as any)?.name === "AuthenticationError" || (error as any)?.name === "AuthorizationError") {
      return handleAuthError(error)
    }
    console.error("updateReceptionistPermissions error:", error)
    return { success: false, error: "Failed to update permissions." }
  }
}

// ─── Back to role default (clears all custom selections) ────────────────────
export async function resetReceptionistPermissions(userId: string): Promise<ActionResult> {
  try {
    const session = await requireUserManagement()
    if (!session.clinicId) return { success: false, error: "Clinic context is required." }

    const target = await loadTargetReceptionist(session.clinicId, userId)
    if (!target) return { success: false, error: "Receptionist not found in your clinic." }

    const { revoked } = await writeUserPermissions(userId, "LEGACY", [], session.userId)

    if (revoked.length > 0) {
      await auditLog({
        clinicId: session.clinicId,
        userId: session.userId,
        action: "PERMISSION_REVOKED",
        entityType: "USER",
        entityId: userId,
        oldValues: { permissionKeys: revoked, targetUser: target.email },
        newValues: { mode: "LEGACY" },
      })
    }

    invalidateUserPermissions(userId)
    revalidatePath("/admin/users")
    revalidatePath(`/admin/users/${userId}/permissions`)
    return { success: true, message: "Permissions reset to the receptionist default." }
  } catch (error) {
    if ((error as any)?.name === "AuthenticationError" || (error as any)?.name === "AuthorizationError") {
      return handleAuthError(error)
    }
    console.error("resetReceptionistPermissions error:", error)
    return { success: false, error: "Failed to reset permissions." }
  }
}