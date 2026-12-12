"use server"

// ── Clinic Feature Management — Super Admin actions (Task 2 §12 → §23) ──
//
// كل أكشن هنا بيلتزم بنفس الترتيب:
//   1. requireSuperAdmin() — السوبر أدمن بس (الصلاحيات).
//   2. zod validation + فحص الميزة في الكتالوج + رفض الـ core features.
//   3. تنفيذ العملية.
//   4. auditLog — كل تغيير مسجل بإيد السوبر أدمن اللي عمله (§14).
//   5. invalidateClinicFeatures(clinicId) — مسح الكاش فورًا عشان التغيير يسري
//      حالًا ومفيش كاش قديم يخلي ميزة مطفية شغالة (§27).
//   6. revalidatePath — تحديث واجهة العيادة والسوبر أدمن.
//
// تغيير الخطة (§22/§23) — سيناريوهين جاهزين هنا:
//   (أ) عايز العيادات تتأثر بتغيير الخطة؟  → بعد تعديل الـ Plan نادي
//       syncClinicFeaturesWithPlan(clinicId) لكل عيادة: بيشيل أي override
//       بقى متطابق مع افتراضي الخطة الجديد (نضفة بدل تراكم).
//   (ب) عايز عيادة معينة متتأثرش؟        → قبل تعديل الخطة نادي
//       pinClinicFeaturesToCurrentEffective(clinicId): بيثبّت وضعها الحالي
//       كـ overrides صريحة، فتغيير الخطة مش هيغير حاجة عندها.

import { z } from "zod"
import { prisma } from "@/lib/db"
import { requireRole, AuthorizationError } from "@/lib/permissions"
import { revalidatePath } from "next/cache"
import { auditLog } from "@/lib/services/audit"
import {
  invalidateClinicFeatures,
  getClinicFeatureMatrix,
  getClinicFeatureContext,
  type ClinicFeatureMatrix,
} from "@/lib/features/entitlements"
import { FEATURES, getFeature, FEATURE_CATEGORIES } from "@/lib/features/catalog"
import type { ActionResult } from "@/types"

// ── Super Admin guard ───────────────────────────────────────────────────────

async function requireSuperAdmin() {
  // requireRole() بدون أدوار: السوبر أدمن بيعدي دايمًا، وأي دور تاني بيضرب AuthorizationError.
  const ctx = await requireRole()
  if (ctx.role !== "SUPER_ADMIN") throw new AuthorizationError("Super admin access required.")
  return ctx
}

// ── Cache + UI refresh (§27) ────────────────────────────────────────────────

function refreshFeaturePaths(clinicId: string) {
  revalidatePath("/dashboard", "layout") // كل صفحات العيادة: سايدبار + gating + كروت
  revalidatePath("/dashboard/super-admin/clinics")
  revalidatePath(`/dashboard/super-admin/clinics/${clinicId}`)
}

// ── Schemas ─────────────────────────────────────────────────────────────────

const setOverrideSchema = z.object({
  clinicId: z.string().min(1),
  featureKey: z.string().min(1),
  enabled: z.boolean(),
  note: z.string().max(500).nullish(),
  expiresAt: z.string().nullish(), // ISO string — اختياري (override مؤقت)
})

const bulkSetSchema = z.object({
  clinicId: z.string().min(1),
  items: z
    .array(
      z.object({
        featureKey: z.string().min(1),
        enabled: z.boolean(),
        note: z.string().max(500).nullish(),
        expiresAt: z.string().nullish(),
      })
    )
    .min(1),
})

const clinicIdSchema = z.object({ clinicId: z.string().min(1) })

function parseExpiry(expiresAt?: string | null): { ok: true; date: Date | null } | { ok: false; error: string } {
  if (!expiresAt) return { ok: true, date: null }
  const date = new Date(expiresAt)
  if (isNaN(date.getTime())) return { ok: false, error: "Invalid expiry date." }
  if (date.getTime() <= Date.now()) return { ok: false, error: "Expiry date must be in the future." }
  return { ok: true, date }
}

// ── Catalog (للواجهة: أسماء عربي/إنجليزي + الاعتماديات + الفلانات) ──────────

export async function getFeatureCatalog(): Promise<
  ActionResult<{ features: Array<{
    key: string
    nameEn: string
    nameAr: string
    descriptionEn: string
    descriptionAr: string
    category: string
    categoryLabel: { nameEn: string; nameAr: string }
    planFlag: string | null
    isCore: boolean
    dependencies: string[]
  }> }>
> {
  try {
    await requireSuperAdmin()
    const features = FEATURES.map((f) => ({
      key: f.key,
      nameEn: f.nameEn,
      nameAr: f.nameAr,
      descriptionEn: f.descriptionEn,
      descriptionAr: f.descriptionAr,
      category: f.category,
      categoryLabel: FEATURE_CATEGORIES[f.category],
      planFlag: f.planFlag,
      isCore: f.isCore,
      dependencies: f.dependencies,
    }))
    return { success: true, data: { features } }
  } catch (error: any) {
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: "Failed to load feature catalog." }
  }
}

// ── Matrix عيادة واحدة (قراءة — للصفحة والـ wizard) ──────────────────────────

export async function getClinicFeatures(
  clinicId: string
): Promise<ActionResult<{ matrix: ClinicFeatureMatrix }>> {
  try {
    await requireSuperAdmin()
    if (!clinicId) return { success: false, error: "Clinic id is required." }
    const matrix = await getClinicFeatureMatrix(clinicId)
    return { success: true, data: { matrix } }
  } catch (error: any) {
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: "Failed to load clinic features." }
  }
}

// ── Set / Update override واحد ──────────────────────────────────────────────

export async function setClinicFeatureOverride(input: unknown): Promise<ActionResult> {
  try {
    const { userId } = await requireSuperAdmin()

    const parsed = setOverrideSchema.safeParse(input)
    if (!parsed.success) {
      return {
        success: false,
        error: "Validation failed",
        fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
      }
    }
    const { clinicId, featureKey, enabled, note, expiresAt } = parsed.data

    const feature = getFeature(featureKey)
    if (!feature) return { success: false, error: `Unknown feature "${featureKey}".` }
    if (feature.isCore) {
      return { success: false, error: `"${feature.nameEn}" is a mandatory platform feature and cannot be overridden.` }
    }

    const clinic = await prisma.clinic.findUnique({ where: { id: clinicId }, select: { id: true, name: true } })
    if (!clinic) return { success: false, error: "Clinic not found" }

    const expiry = parseExpiry(expiresAt ?? null)
    if (!expiry.ok) return { success: false, error: expiry.error }

    const existing = await prisma.clinicFeatureOverride.findUnique({
      where: { clinicId_featureKey: { clinicId, featureKey } },
    })

    const row = await prisma.clinicFeatureOverride.upsert({
      where: { clinicId_featureKey: { clinicId, featureKey } },
      create: {
        clinicId,
        featureKey,
        enabled,
        note: note ?? null,
        expiresAt: expiry.date,
        createdByUserId: userId,
      },
      update: {
        enabled,
        note: note ?? null,
        expiresAt: expiry.date,
        createdByUserId: userId,
      },
    })

    await auditLog({
      clinicId,
      userId,
      action: existing ? "UPDATE" : "CREATE",
      entityType: "CLINIC_FEATURE_OVERRIDE",
      entityId: row.id,
      oldValues: existing ?? null,
      newValues: row,
    })

    invalidateClinicFeatures(clinicId)
    refreshFeaturePaths(clinicId)
    return { success: true }
  } catch (error: any) {
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: "Failed to set feature override." }
  }
}

// ── Remove override (الميزة بترجع لافتراضي الخطة) ────────────────────────────

export async function clearClinicFeatureOverride(
  clinicId: string,
  featureKey: string
): Promise<ActionResult<{ removed: boolean }>> {
  try {
    const { userId } = await requireSuperAdmin()

    const feature = getFeature(featureKey)
    if (!feature) return { success: false, error: `Unknown feature "${featureKey}".` }

    const clinic = await prisma.clinic.findUnique({ where: { id: clinicId }, select: { id: true } })
    if (!clinic) return { success: false, error: "Clinic not found" }

    const existing = await prisma.clinicFeatureOverride.findUnique({
      where: { clinicId_featureKey: { clinicId, featureKey } },
    })
    if (!existing) return { success: true, data: { removed: false } }

    await prisma.clinicFeatureOverride.delete({ where: { id: existing.id } })

    await auditLog({
      clinicId,
      userId,
      action: "DELETE",
      entityType: "CLINIC_FEATURE_OVERRIDE",
      entityId: existing.id,
      oldValues: existing,
    })

    invalidateClinicFeatures(clinicId)
    refreshFeaturePaths(clinicId)
    return { success: true, data: { removed: true } }
  } catch (error: any) {
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: "Failed to remove feature override." }
  }
}

// ── Bulk (حفظ جماعي من صفحة الميزات أو الـ wizard) ───────────────────────────

export async function bulkSetClinicFeatureOverrides(
  input: unknown
): Promise<ActionResult<{ count: number }>> {
  try {
    const { userId } = await requireSuperAdmin()

    const parsed = bulkSetSchema.safeParse(input)
    if (!parsed.success) {
      return {
        success: false,
        error: "Validation failed",
        fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
      }
    }
    const { clinicId, items } = parsed.data

    const unknownKeys = items.filter((i) => !getFeature(i.featureKey)).map((i) => i.featureKey)
    if (unknownKeys.length > 0) return { success: false, error: `Unknown feature(s): ${unknownKeys.join(", ")}` }
    const coreKeys = items.filter((i) => getFeature(i.featureKey)?.isCore).map((i) => i.featureKey)
    if (coreKeys.length > 0) {
      return { success: false, error: `Mandatory platform feature(s) cannot be overridden: ${coreKeys.join(", ")}` }
    }

    const clinic = await prisma.clinic.findUnique({ where: { id: clinicId }, select: { id: true } })
    if (!clinic) return { success: false, error: "Clinic not found" }

    const expiries = items.map((i) => parseExpiry(i.expiresAt ?? null))
    const badExpiry = expiries.find((e) => !e.ok)
    if (badExpiry && !badExpiry.ok) return { success: false, error: badExpiry.error }

    const rows = await prisma.$transaction(
      items.map((item, index) => {
        const expiry = expiries[index]
        const expiresAt = expiry.ok ? expiry.date : null
        return prisma.clinicFeatureOverride.upsert({
          where: { clinicId_featureKey: { clinicId, featureKey: item.featureKey } },
          create: {
            clinicId,
            featureKey: item.featureKey,
            enabled: item.enabled,
            note: item.note ?? null,
            expiresAt,
            createdByUserId: userId,
          },
          update: {
            enabled: item.enabled,
            note: item.note ?? null,
            expiresAt,
            createdByUserId: userId,
          },
        })
      })
    )

    await auditLog({
      clinicId,
      userId,
      action: "BULK_UPDATE",
      entityType: "CLINIC_FEATURE_OVERRIDE",
      entityId: clinicId,
      newValues: { count: rows.length, keys: items.map((i) => `${i.featureKey}=${i.enabled}`) },
    })

    invalidateClinicFeatures(clinicId)
    refreshFeaturePaths(clinicId)
    return { success: true, data: { count: rows.length } }
  } catch (error: any) {
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: "Failed to save feature overrides." }
  }
}

// ── Reset: امسح كل الـ overrides → العيادة بترجع لافتراضي الخطة (§12) ────────

export async function resetClinicFeaturesToPlan(
  input: unknown
): Promise<ActionResult<{ removedCount: number }>> {
  try {
    const { userId } = await requireSuperAdmin()

    const parsed = clinicIdSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: "Validation failed" }
    const { clinicId } = parsed.data

    const clinic = await prisma.clinic.findUnique({ where: { id: clinicId }, select: { id: true } })
    if (!clinic) return { success: false, error: "Clinic not found" }

    const deleted = await prisma.clinicFeatureOverride.deleteMany({ where: { clinicId } })

    await auditLog({
      clinicId,
      userId,
      action: "RESET",
      entityType: "CLINIC_FEATURES",
      entityId: clinicId,
      oldValues: { removedCount: deleted.count },
    })

    invalidateClinicFeatures(clinicId)
    refreshFeaturePaths(clinicId)
    return { success: true, data: { removedCount: deleted.count } }
  } catch (error: any) {
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: "Failed to reset clinic features." }
  }
}

// ── §22: بعد تغيير الخطة — شيل الـ overrides اللي بقت مطابقة للخطة ───────────

export async function syncClinicFeaturesWithPlan(
  input: unknown
): Promise<ActionResult<{ removed: string[] }>> {
  try {
    const { userId } = await requireSuperAdmin()

    const parsed = clinicIdSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: "Validation failed" }
    const { clinicId } = parsed.data

    const clinic = await prisma.clinic.findUnique({ where: { id: clinicId }, select: { id: true } })
    if (!clinic) return { success: false, error: "Clinic not found" }

    const rows = await prisma.clinicFeatureOverride.findMany({ where: { clinicId } })
    const context = await getClinicFeatureContext(clinicId)

    // الـ override بقى "ردة" لما قيمته تساوي افتراضي الخطة الحالي — ننضفه.
    // (والصفوف المنتهية صلاحيتها بتتنضف كمان لأنها أصلاً بنتجاهل من المحرك.)
    const removable = rows
      .filter((row) => {
        const expired = row.expiresAt ? row.expiresAt.getTime() <= Date.now() : false
        if (expired) return true
        return row.enabled === context.planIncluded.has(row.featureKey)
      })
      .map((row) => row.featureKey)

    if (removable.length > 0) {
      await prisma.clinicFeatureOverride.deleteMany({
        where: { clinicId, featureKey: { in: removable } },
      })
    }

    await auditLog({
      clinicId,
      userId,
      action: "SYNC_WITH_PLAN",
      entityType: "CLINIC_FEATURES",
      entityId: clinicId,
      newValues: { removed: removable },
    })

    invalidateClinicFeatures(clinicId)
    refreshFeaturePaths(clinicId)
    return { success: true, data: { removed: removable } }
  } catch (error: any) {
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: "Failed to sync clinic features with plan." }
  }
}

// ── §23: قبل تغيير الخطة — ثبّت وضع عيادة لازم متتأثرش ───────────────────────

export async function pinClinicFeaturesToCurrentEffective(
  input: unknown
): Promise<ActionResult<{ pinned: number }>> {
  try {
    const { userId } = await requireSuperAdmin()

    const parsed = clinicIdSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: "Validation failed" }
    const { clinicId } = parsed.data

    const clinic = await prisma.clinic.findUnique({ where: { id: clinicId }, select: { id: true } })
    if (!clinic) return { success: false, error: "Clinic not found" }

    const context = await getClinicFeatureContext(clinicId)

    // لكل ميزة غير core: حط override صريح بنفس وضعها الفعلي حالًا.
    // بعد كده أي تغيير في الخطة مش هيغير حاجة عند العيادة دي.
    // (لو الاشتراك وقع أو العيادة اتعلقت، المحرك بيرجّع core-only — الثبات
    //  هنا بيخص افتراضيات الخطة بس، مش قواعد المنصة الإلزامية.)
    const pinKeys = FEATURES.filter((f) => !f.isCore).map((f) => f.key)
    const pinRows = FEATURES.filter((f) => !f.isCore).map((f) => ({
      clinicId,
      featureKey: f.key,
      enabled: context.effective.has(f.key),
      note: "Pinned to current effective state before plan change",
      expiresAt: null,
      createdByUserId: userId,
    }))

    await prisma.$transaction([
      prisma.clinicFeatureOverride.deleteMany({ where: { clinicId, featureKey: { in: pinKeys } } }),
      prisma.clinicFeatureOverride.createMany({ data: pinRows }),
    ])

    await auditLog({
      clinicId,
      userId,
      action: "PIN_CURRENT_STATE",
      entityType: "CLINIC_FEATURES",
      entityId: clinicId,
      newValues: { pinned: pinRows.length, keys: pinRows.map((r) => `${r.featureKey}=${r.enabled}`) },
    })

    invalidateClinicFeatures(clinicId)
    refreshFeaturePaths(clinicId)
    return { success: true, data: { pinned: pinRows.length } }
  } catch (error: any) {
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: "Failed to pin clinic features." }
  }
}

// ── §19: فحص جاهزية العيادة (wizard / verification) ──────────────────────────

export async function verifyClinicFeatureSetup(
  clinicId: string
): Promise<ActionResult<{ matrix: ClinicFeatureMatrix; warnings: string[] }>> {
  try {
    await requireSuperAdmin()
    if (!clinicId) return { success: false, error: "Clinic id is required." }

    const matrix = await getClinicFeatureMatrix(clinicId)
    const warnings: string[] = []

    if (!matrix.subscriptionActive) {
      warnings.push("Subscription is not active — only mandatory core features are effective.")
    }
    if (matrix.clinicOperationalStatus !== "ACTIVE") {
      warnings.push("Clinic is not operationally active — only mandatory core features are effective.")
    }
    for (const row of matrix.rows) {
      if (row.missingDependencies.length > 0) {
        warnings.push(
          `"${row.key}" is included but not effective because its dependencies are off: ${row.missingDependencies.join(", ")}.`
        )
      }
    }

    return { success: true, data: { matrix, warnings } }
  } catch (error: any) {
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: "Failed to verify clinic feature setup." }
  }
}