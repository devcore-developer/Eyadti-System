// src/lib/features/access.ts
//
// CENTRALIZED CLINIC FEATURE AVAILABILITY (§9 — single source of truth)
// Also the definitive fix for §2 (Audit Logs toggle not respected).
//
// Answers ONE question for the whole platform: "Is feature X enabled for
// clinic Y?" — resolved in this exact order:
//
//   1. Core platform features          → always enabled (cannot be disabled).
//   2. Plan defaults                   → a feature is included when its
//                                        planFlag column on the clinic's
//                                        current subscription plan is true.
//                                        Features WITHOUT a planFlag are
//                                        included by default (same rule the
//                                        provisioning engine uses).
//   3. ClinicFeatureOverride rows      → explicit per-clinic ON/OFF decisions
//                                        (clinic creation wizard / Feature
//                                        Management). The LATEST non-expired
//                                        override per feature wins. An
//                                        explicit OFF row is respected exactly
//                                        like an explicit ON row — this is the
//                                        bug class that made "Audit Logs OFF"
//                                        keep rendering (consumers that treat
//                                        "no row" or "row not true" as ON).
//
// Role/permission enforcement stays in its own layer (requireRole /
// permission helpers). This module NEVER widens access — it only narrows it
// by feature. Both gates must pass.
//
// IMPORTANT SCOPE NOTE (§2): the clinic-facing "Audit Logs" VIEWER module is
// gated by this file. Internal security auditing — the auditLog() writes that
// server actions perform — is completely independent and MUST stay enabled
// regardless of any feature toggle. Gating the module never disables the
// internal audit trail.
//
// Consumers:
//   - Sidebar navigation  → filterNavByFeatures (never the only guard).
//   - Pages               → requireFeaturePage (redirect when disabled).
//   - Server actions      → assertClinicFeatureEnabled (early return).
//   - APIs                → same assert + their own auth checks.

import { cache } from "react"
import { redirect } from "next/navigation"
import { prisma } from "@/lib/db"
import { auth } from "@/lib/auth"
import { FEATURES, getFeature } from "@/lib/features/catalog"
import { AuthenticationError } from "@/lib/permissions"
import type { ActionResult } from "@/types"

// ── Resolution types ──────────────────────────────────────────────

export interface ClinicFeatureState {
  clinicId: string
  planName: string | null
  subscriptionStatus: string | null
  /** Feature keys currently usable by this clinic (core + plan + overrides). */
  enabled: Set<string>
  /** Feature keys included purely by the plan, before any override. */
  planIncluded: Set<string>
  /** Explicit override decisions that exist for this clinic: key → enabled. */
  overrides: Map<string, boolean>
}

export interface CurrentUserContext {
  id: string
  name: string
  role: string
  clinicId: string | null
}

export class FeatureAccessError extends Error {
  constructor(public readonly featureKey: string) {
    super(`The "${featureKey}" feature is not enabled for this clinic.`)
    this.name = "FeatureAccessError"
  }
}

// ── Session helpers (defensive against session-shape differences) ──
//
// The NextAuth session shape is not touched structurally here: the user id is
// read from either top-level `userId` or `user.id`, then everything else
// (role, clinicId) is loaded from the database — the DB is authoritative.

function extractSessionUserId(session: unknown): string | null {
  if (!session || typeof session !== "object") return null
  const top = session as { userId?: unknown }
  if (typeof top.userId === "string" && top.userId) return top.userId
  const user = (session as { user?: { id?: unknown } }).user
  if (user && typeof user.id === "string" && user.id) return user.id
  return null
}

export async function getCurrentUserClinicId(): Promise<string | null> {
  const session = await auth()
  const userId = extractSessionUserId(session)
  if (!userId) return null
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { clinicId: true },
  })
  return user?.clinicId ?? null
}

export async function getCurrentSessionUser(): Promise<CurrentUserContext | null> {
  const session = await auth()
  const userId = extractSessionUserId(session)
  if (!userId) return null
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, role: true, clinicId: true },
  })
  return user ?? null
}

// ── Plan defaults (same rule as the provisioning engine) ──────────

function planDefaultForFeature(plan: Record<string, unknown> | null, featureKey: string): boolean {
  const feature = getFeature(featureKey)
  if (!feature) return false
  if (feature.isCore) return true
  if (!feature.planFlag) return true
  if (!plan) return false
  return plan[feature.planFlag] === true
}

// ── Core resolver (memoized per request via react cache) ─────────

export const resolveClinicFeatures = cache(
  async (clinicId: string): Promise<ClinicFeatureState> => {
    const clinic = await prisma.clinic.findUnique({
      where: { id: clinicId },
      select: {
        subscription: {
          select: {
            status: true,
            plan: { select: { id: true, name: true } },
          },
        },
      },
    })

    // Full plan row is needed because planFlag columns are read dynamically
    // (cast through unknown — never `any`).
    let planRow: Record<string, unknown> | null = null
    let planName: string | null = null
    if (clinic?.subscription?.plan) {
      planName = clinic.subscription.plan.name
      const fullPlan = await prisma.plan.findUnique({
        where: { id: clinic.subscription.plan.id },
      })
      planRow = (fullPlan as unknown as Record<string, unknown>) ?? null
    }

    // Non-expired overrides. Column set (clinicId, featureKey, enabled,
    // expiresAt) is the one already written by createClinicComplete.
    const overrideRows = await prisma.clinicFeatureOverride.findMany({
      where: {
        clinicId,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
    })

    // Latest row per feature wins. createdAt is read defensively so this file
    // compiles against any shape of the existing override model.
    const latestByKey = new Map<string, { enabled: boolean; at: number }>()
    for (const row of overrideRows) {
      if (!getFeature(row.featureKey)) continue // unknown key → ignore
      const meta = row as unknown as { createdAt?: Date }
      const at = meta.createdAt instanceof Date ? meta.createdAt.getTime() : 0
      const prev = latestByKey.get(row.featureKey)
      if (!prev || at >= prev.at) latestByKey.set(row.featureKey, { enabled: row.enabled, at })
    }
    const overrides = new Map<string, boolean>()
    for (const [key, value] of latestByKey) overrides.set(key, value.enabled)

    const planIncluded = new Set<string>()
    const enabled = new Set<string>()
    for (const feature of FEATURES) {
      if (feature.isCore) {
        enabled.add(feature.key)
        continue
      }
      if (planDefaultForFeature(planRow, feature.key)) planIncluded.add(feature.key)
      const override = overrides.get(feature.key)
      if (override !== undefined) {
        if (override) enabled.add(feature.key)
        continue
      }
      if (planIncluded.has(feature.key)) enabled.add(feature.key)
    }

    return {
      clinicId,
      planName,
      subscriptionStatus: clinic?.subscription?.status ?? null,
      enabled,
      planIncluded,
      overrides,
    }
  }
)

// ── Public gates ──────────────────────────────────────────────────

export async function hasClinicFeature(clinicId: string, featureKey: string): Promise<boolean> {
  const state = await resolveClinicFeatures(clinicId)
  return state.enabled.has(featureKey)
}

/**
 * Throwing variant — for actions that already catch AuthenticationError /
 * AuthorizationError and convert them into ActionResult errors. Add
 * FeatureAccessError to the same catch for a friendly message.
 */
export async function requireClinicFeature(featureKey: string, clinicId?: string): Promise<void> {
  const targetClinicId = clinicId ?? (await getCurrentUserClinicId())
  if (!targetClinicId) throw new AuthenticationError("Not authenticated.")
  if (!(await hasClinicFeature(targetClinicId, featureKey))) {
    throw new FeatureAccessError(featureKey)
  }
}

/**
 * Non-throwing variant — returns an ActionResult error when the feature is
 * disabled, or null when OK, so actions can `if (guard) return guard`.
 */
export async function assertClinicFeatureEnabled(
  featureKey: string,
  clinicId?: string
): Promise<ActionResult | null> {
  const targetClinicId = clinicId ?? (await getCurrentUserClinicId())
  if (!targetClinicId) {
    return { success: false, error: "Not authenticated." }
  }
  if (!(await hasClinicFeature(targetClinicId, featureKey))) {
    return {
      success: false,
      error: "This feature is not enabled for your clinic. Contact the clinic administrator or the Nexora team.",
    }
  }
  return null
}

/**
 * Server-component gate for feature pages. Redirects unauthenticated users to
 * /login and blocks disabled features with a clear query-string marker the
 * dashboard can render as a banner.
 */
export async function requireFeaturePage(
  featureKey: string,
  redirectTo = "/dashboard"
): Promise<{ clinicId: string; state: ClinicFeatureState }> {
  const clinicId = await getCurrentUserClinicId()
  if (!clinicId) redirect("/login")
  const state = await resolveClinicFeatures(clinicId)
  if (!state.enabled.has(featureKey)) {
    redirect(`${redirectTo}?feature=${encodeURIComponent(featureKey)}&blocked=1`)
  }
  return { clinicId, state }
}