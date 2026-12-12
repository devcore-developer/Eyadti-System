// ── Nexora Entitlement Engine (Task 2 — ONE reliable source of truth, spec §16) ──
//
// Precedence (highest → lowest):
//   1. Mandatory platform rules: core features (ACCOUNT_ACCESS, DASHBOARD) are always on.
//   2. Existing clinic activation & subscription-state rules — suspension / expiry are
//      NOT bypassable by overrides: an inactive subscription or a suspended clinic
//      falls back to core-only access.
//   3. Explicit Super Admin per-clinic override (ClinicFeatureOverride row).
//   4. Current subscription plan defaults (Plan booleans + catalog defaults).
//
// Dependency closure (§21): a feature is effective only when ALL its dependencies are
// effective — broken combinations can never be produced, even if a plan change leaves
// a stale override behind.
//
// Caching (§27): per-clinic in-memory cache with a short TTL used ONLY as a safety net.
// Every override / plan / suspension change MUST call invalidateClinicFeatures(clinicId)
// so a disabled feature never stays accessible from a stale cache entry.

import { prisma } from "@/lib/db"
import { requireRole, AuthorizationError } from "@/lib/permissions"
import { FEATURES, getFeature, type PlanFeatureFlag } from "@/lib/features/catalog"

// ── Error ──────────────────────────────────────────────────────────────────

export class FeatureDisabledError extends Error {
  readonly featureKey: string
  readonly clinicId: string

  constructor(featureKey: string, clinicId: string, message?: string) {
    super(message ?? `The feature "${featureKey}" is not available for this clinic.`)
    this.name = "FeatureDisabledError"
    this.featureKey = featureKey
    this.clinicId = clinicId
  }
}

// ── Types ──────────────────────────────────────────────────────────────────

export interface ClinicFeatureOverrideInfo {
  enabled: boolean
  note: string | null
  expiresAt: Date | null
}

export interface ClinicFeatureContext {
  clinicId: string
  clinicOperational: boolean
  operationalStatus: string
  subscriptionActive: boolean
  subscriptionStatus: string | null
  planId: string | null
  planName: string | null
  /** What the current plan would provide (shown in the Super Admin UI even when inactive). */
  planIncluded: Set<string>
  /** Explicit super-admin overrides (expired ones excluded). */
  overrides: Map<string, ClinicFeatureOverrideInfo>
  /** The ONE final decision set used by hasClinicFeature / requireClinicFeature. */
  effective: Set<string>
}

interface PlanBooleans
  extends Record<PlanFeatureFlag, boolean> {
  id: string
  name: string
}

// ── Cache ──────────────────────────────────────────────────────────────────

const CACHE_TTL_MS = 15_000 // safety net only — mutations call invalidateClinicFeatures()
const cache = new Map<string, { context: ClinicFeatureContext; expiresAt: number }>()

export function invalidateClinicFeatures(clinicId: string): void {
  cache.delete(clinicId)
}

export function invalidateAllClinicFeatures(): void {
  cache.clear()
}

// ── Resolution internals ───────────────────────────────────────────────────

function buildPlanIncluded(plan: PlanBooleans | null): Set<string> {
  const included = new Set<string>()
  for (const f of FEATURES) {
    if (f.isCore) {
      included.add(f.key)
      continue
    }
    if (!plan) continue
    if (f.planFlag) {
      if (plan[f.planFlag]) included.add(f.key)
    } else {
      // No plan flag → included by default in every active subscription.
      included.add(f.key)
    }
  }
  return included
}

/** A feature is enabled only when it is in the base set AND all dependencies are enabled. */
function isEffectivelyEnabled(key: string, base: Set<string>): boolean {
  const f = getFeature(key)
  if (!f) return false // unknown key can never be effective
  if (!base.has(key)) return false
  for (const dep of f.dependencies) {
    if (!isEffectivelyEnabled(dep, base)) return false
  }
  return true
}

async function resolveClinicFeatureContext(clinicId: string): Promise<ClinicFeatureContext> {
  const clinic = await prisma.clinic.findUnique({
    where: { id: clinicId },
    select: {
      id: true,
      operationalStatus: true,
      subscription: {
        select: {
          status: true,
          trialEndsAt: true,
          plan: {
            select: {
              id: true,
              name: true,
              onlineBookingEnabled: true,
              analyticsEnabled: true,
              whatsappEnabled: true,
              auditLogsEnabled: true,
              galleryEnabled: true,
              advancedInvoicesEnabled: true,
              doctorSchedulesEnabled: true,
              queueManagementEnabled: true,
              waitingRoomDisplayEnabled: true,
              doctorAttendanceEnabled: true,
            },
          },
        },
      },
      featureOverrides: {
        select: { featureKey: true, enabled: true, note: true, expiresAt: true },
      },
    },
  })

  const plan = clinic?.subscription?.plan ?? null
  const operationalStatus = clinic?.operationalStatus ?? "INACTIVE"
  const clinicOperational = operationalStatus === "ACTIVE"
  const subscriptionStatus = clinic?.subscription?.status ?? null
  const trialEndsAt = clinic?.subscription?.trialEndsAt ?? null
  const now = Date.now()

  // Existing subscription-state rules must not be bypassed (§16).
  // ACTIVE subscriptions are treated as active — period-end/renewal enforcement stays
  // with the existing subscription logic; the resolver introduces no new expiry rules.
  const subscriptionActive =
    clinicOperational &&
    (subscriptionStatus === "ACTIVE" ||
      (subscriptionStatus === "TRIAL" && (!trialEndsAt || trialEndsAt.getTime() > now)))

  const planIncluded = buildPlanIncluded(plan)

  // Explicit overrides — expired overrides are ignored (feature falls back to plan default).
  const overrides = new Map<string, ClinicFeatureOverrideInfo>()
  for (const row of clinic?.featureOverrides ?? []) {
    if (row.expiresAt && row.expiresAt.getTime() <= now) continue
    overrides.set(row.featureKey, {
      enabled: row.enabled,
      note: row.note,
      expiresAt: row.expiresAt,
    })
  }

  // Effective base set.
  const merged = new Set<string>()
  for (const f of FEATURES) if (f.isCore) merged.add(f.key) // mandatory platform rules
  if (subscriptionActive) {
    for (const key of planIncluded) merged.add(key)
    for (const [key, override] of overrides) {
      if (override.enabled) merged.add(key)
      else merged.delete(key)
    }
  }

  // Dependency closure — the final, guaranteed-consistent decision set.
  const effective = new Set<string>()
  for (const f of FEATURES) {
    if (isEffectivelyEnabled(f.key, merged)) effective.add(f.key)
  }

  return {
    clinicId,
    clinicOperational,
    operationalStatus,
    subscriptionActive,
    subscriptionStatus,
    planId: plan?.id ?? null,
    planName: plan?.name ?? null,
    planIncluded,
    overrides,
    effective,
  }
}

// ── Public API ─────────────────────────────────────────────────────────────

export async function getClinicFeatureContext(clinicId: string): Promise<ClinicFeatureContext> {
  const cached = cache.get(clinicId)
  if (cached && cached.expiresAt > Date.now()) return cached.context
  const context = await resolveClinicFeatureContext(clinicId)
  cache.set(clinicId, { context, expiresAt: Date.now() + CACHE_TTL_MS })
  return context
}

export async function getEffectiveFeatures(clinicId: string): Promise<Set<string>> {
  const context = await getClinicFeatureContext(clinicId)
  return context.effective
}

/** Explicit-clinic check — for server logic that already resolved the clinic context. */
export async function clinicHasFeature(clinicId: string, featureKey: string): Promise<boolean> {
  const context = await getClinicFeatureContext(clinicId)
  return context.effective.has(featureKey)
}

/**
 * Session-based boolean check — for navigation / UI conditionals (§25).
 * Authentication errors still propagate; role/feature failures simply yield false.
 */
export async function hasClinicFeature(featureKey: string): Promise<boolean> {
  try {
    const ctx = await requireRole("ADMIN", "DOCTOR", "RECEPTIONIST")
    if (ctx.role === "SUPER_ADMIN") return true // super admins administer — no clinic gating
    if (!ctx.clinicId) return false
    return (await getEffectiveFeatures(ctx.clinicId)).has(featureKey)
  } catch (error) {
    const name = (error as Error).name
    if (name === "AuthenticationError") throw error
    return false // wrong role or disabled feature → the UI must not show the entry
  }
}

/**
 * Session-based guard for Server Actions / API routes / pages (§20).
 * Effective rule: Clinic Feature Enabled AND User Has Required Permission —
 * requireRole enforces the permission part, this guard enforces the feature part.
 * SUPER_ADMIN passes through (they administer clinics).
 */
export async function requireClinicFeature(featureKey: string) {
  const ctx = await requireRole("ADMIN", "DOCTOR", "RECEPTIONIST")
  if (ctx.role === "SUPER_ADMIN") return ctx
  if (!ctx.clinicId) throw new AuthorizationError("No clinic context for feature check.")
  const features = await getEffectiveFeatures(ctx.clinicId)
  if (!features.has(featureKey)) {
    throw new FeatureDisabledError(featureKey, ctx.clinicId)
  }
  return ctx
}

// ── Matrix for the Super Admin feature-management UI (§12) ─────────────────

export interface FeatureMatrixRow {
  key: string
  nameEn: string
  nameAr: string
  descriptionEn: string
  descriptionAr: string
  category: string
  planFlag: PlanFeatureFlag | null
  isCore: boolean
  dependencies: string[]
  /** Included in the currently selected plan. */
  planIncluded: boolean
  /** There is an explicit override row for this clinic + feature. */
  isOverridden: boolean
  overrideEnabled: boolean
  overrideNote: string | null
  overrideExpiresAt: string | null
  /** Final effective decision for this clinic. */
  effective: boolean
  /** Dependencies that are not effective (explains why an override is not effective). */
  missingDependencies: string[]
}

export interface ClinicFeatureMatrix {
  clinicId: string
  planId: string | null
  planName: string | null
  subscriptionStatus: string | null
  subscriptionActive: boolean
  clinicOperationalStatus: string
  rows: FeatureMatrixRow[]
}

export async function getClinicFeatureMatrix(clinicId: string): Promise<ClinicFeatureMatrix> {
  const ctx = await getClinicFeatureContext(clinicId)
  const rows: FeatureMatrixRow[] = FEATURES.map((f) => {
    const override = ctx.overrides.get(f.key) ?? null
    const planIncluded = ctx.planIncluded.has(f.key)
    const effective = ctx.effective.has(f.key)
    return {
      key: f.key,
      nameEn: f.nameEn,
      nameAr: f.nameAr,
      descriptionEn: f.descriptionEn,
      descriptionAr: f.descriptionAr,
      category: f.category,
      planFlag: f.planFlag,
      isCore: f.isCore,
      dependencies: f.dependencies,
      planIncluded,
      isOverridden: override !== null,
      overrideEnabled: override?.enabled ?? false,
      overrideNote: override?.note ?? null,
      overrideExpiresAt: override?.expiresAt ? override.expiresAt.toISOString() : null,
      effective,
      missingDependencies: planIncluded && !effective
        ? f.dependencies.filter((dep) => !ctx.effective.has(dep))
        : [],
    }
  })
  return {
    clinicId,
    planId: ctx.planId,
    planName: ctx.planName,
    subscriptionStatus: ctx.subscriptionStatus,
    subscriptionActive: ctx.subscriptionActive,
    clinicOperationalStatus: ctx.operationalStatus,
    rows,
  }
}