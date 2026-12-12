// src/lib/permissions/receptionist-nav.ts
//
// Task 3 Part 3 — sidebar filtering for Receptionist permissions.
// Client-safe pure functions (no server imports) so SidebarNav can use them.
//
// Spec §22: the Receptionist sidebar shows only what this specific account may
// use. ADMIN / DOCTOR / SUPER_ADMIN sidebars are never touched by this filter.

export interface PermissionNavItem {
  name: string
  href: string
  /** permission key required to SEE this item (receptionist permission layer) */
  permissionKey?: string
  /** existing clinic feature key (feature entitlement layer — unchanged) */
  featureKey?: string
}

/**
 * Filters nav items for a RECEPTIONIST by the effective permission set.
 * Items without a permissionKey stay visible (dashboard, account section).
 * Returns the same array shape/order — pure, no mutation.
 */
export function filterNavByReceptionistPermissions<T extends PermissionNavItem>(
  items: T[],
  effectivePermissionKeys: Set<string>
): T[] {
  return items.filter(item => {
    if (!item.permissionKey) return true
    return effectivePermissionKeys.has(item.permissionKey)
  })
}