// src/lib/features/nav.ts
//
// Sidebar feature filtering (§9). PURE functions — no server dependencies —
// so both server components and client sidebar components can use them.
//
// ⚠ ONE integration constant to verify against YOUR repo:
//   - featureKey values must match the keys in src/lib/features/catalog.ts.
//   - "DOCTOR_ATTENDANCE" is guaranteed (this change adds it to the catalog).
//   - The others below are the conventional keys — run
//       grep -n "key:" src/lib/features/catalog.ts
//     and adjust if your catalog named them differently.
//   - navId must match how your sidebar items are identified (item.id, item
//     key, or the href segment). The matcher accepts all three shapes.

export interface NavFeatureRule {
  /** Identifier of the sidebar item this rule hides. */
  navId: string
  /** Feature key that must be enabled for the item to render. */
  featureKey: string
}

export const NAV_FEATURE_RULES: readonly NavFeatureRule[] = [
  // §2 — Audit Logs viewer module (NOT internal auditLog() writes).
  { navId: "audit-logs", featureKey: "AUDIT_LOGS" },
  // §3 — Doctor Attendance (added by this change).
  { navId: "doctor-attendance", featureKey: "DOCTOR_ATTENDANCE" },
  // §9 — apply the same centralized approach to other optional modules.
  { navId: "online-booking", featureKey: "ONLINE_BOOKING" },
  { navId: "waiting-room", featureKey: "WAITING_ROOM_DISPLAY" },
  { navId: "queue-management", featureKey: "QUEUE_MANAGEMENT" },
]

interface NavItemShape {
  id?: string
  key?: string
  href?: string
}

function slugFromHref(href: string): string {
  return href
    .split("?")[0]
    .split("#")[0]
    .replace(/^\/+|\/+$/g, "")
    .split("/")
    .pop() || ""
}

function navItemId(item: NavItemShape): string {
  if (item.id) return item.id
  if (item.key) return item.key
  if (item.href) return slugFromHref(item.href)
  return ""
}

/**
 * Filters navigation items by the clinic's enabled feature set. An item is
 * kept when NO rule targets it, or when every rule targeting it has its
 * feature enabled.
 */
export function filterNavByFeatures<T extends NavItemShape>(
  items: readonly T[],
  enabledFeatures: ReadonlySet<string>,
  rules: readonly NavFeatureRule[] = NAV_FEATURE_RULES
): T[] {
  return items.filter((item) => {
    const id = navItemId(item)
    const applicable = rules.filter((rule) => rule.navId === id)
    if (applicable.length === 0) return true
    return applicable.every((rule) => enabledFeatures.has(rule.featureKey))
  })
}

/**
 * Server-side convenience: convert the resolved Set into a plain array so it
 * can cross the server→client boundary as a prop.
 */
export function enabledFeatureKeysToArray(enabled: ReadonlySet<string>): string[] {
  return Array.from(enabled)
}

export function enabledFeatureKeysToSet(keys: readonly string[]): Set<string> {
  return new Set(keys)
}