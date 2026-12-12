// src/lib/services/user-permissions-write.ts
//
// Task 3 Part 3 — write-side service for granular Receptionist permissions.
// Shared by the account-creation flow (src/actions/admin.ts) and the
// permissions management flow (src/lib/actions/user-permissions.ts) so both
// paths persist identical shapes. Not a "use server" file — plain service
// module, matching the existing src/lib/services/* conventions.

import { prisma } from "@/lib/db"
import {
  RECEPTIONIST_LEGACY_PERMISSION_KEYS,
  isValidReceptionistPermissionKey,
} from "@/lib/permissions/receptionist-catalog"
import { invalidateUserPermissions } from "@/lib/permissions/user-permissions"
import type { Prisma } from "@prisma/client"

export interface WritePermissionsResult {
  previousEffective: string[]
  granted: string[]
  revoked: string[]
}

/**
 * Upsert the profile (mode marker) and replace the permission rows.
 * Keys are filtered against the catalog — unknown/tampered keys are dropped.
 * In LEGACY mode no rows are stored (empty profile = role default).
 */
export async function writeUserPermissions(
  userId: string,
  mode: "LEGACY" | "CUSTOM",
  grantedKeys: string[],
  updatedById: string,
  tx?: Prisma.TransactionClient
): Promise<WritePermissionsResult> {
  const db = tx ?? prisma

  // previous effective set (before this write) for the audit diff
  const existingProfile = await db.userPermissionProfile.findUnique({
    where: { userId },
    select: {
      mode: true,
      permissions: { select: { permissionKey: true, granted: true } },
    },
  })
  const previousEffective =
    !existingProfile || existingProfile.mode !== "CUSTOM"
      ? RECEPTIONIST_LEGACY_PERMISSION_KEYS
      : existingProfile.permissions.filter(r => r.granted).map(r => r.permissionKey)

  if (mode === "LEGACY") {
    await db.userPermissionProfile.upsert({
      where: { userId },
      create: { userId, mode: "LEGACY", updatedById },
      update: { mode: "LEGACY", updatedById },
    })
    await db.userPermission.deleteMany({ where: { profile: { userId } } })
    invalidateUserPermissions(userId)
    return { previousEffective, granted: [], revoked: [] }
  }

  const cleanKeys = [...new Set(grantedKeys)].filter(isValidReceptionistPermissionKey)

  const profile = await db.userPermissionProfile.upsert({
    where: { userId },
    create: { userId, mode: "CUSTOM", updatedById },
    update: { mode: "CUSTOM", updatedById },
  })

  await db.userPermission.deleteMany({ where: { profileId: profile.id } })
  if (cleanKeys.length > 0) {
    await db.userPermission.createMany({
      data: cleanKeys.map(permissionKey => ({
        profileId: profile.id,
        permissionKey,
        granted: true,
      })),
    })
  }

  invalidateUserPermissions(userId)
  const granted = cleanKeys.filter(k => !previousEffective.includes(k))
  const revoked = previousEffective.filter(k => !cleanKeys.includes(k))
  return { previousEffective, granted, revoked }
}

/** Remove the custom profile entirely → account falls back to LEGACY behavior. */
export async function resetUserPermissions(userId: string): Promise<WritePermissionsResult> {
  return writeUserPermissions(userId, "LEGACY", [], "system")
}