"use client"

// src/components/super-admin/clinic-features-client.tsx
// ✨ NEW (Task 2 Part 4): شاشة إدارة ميزات عيادة واحدة للسوبر أدمن (§12).
//
// - الجدول مبني على ClinicFeatureMatrix من محرك الاستحقاق نفسه — العمود
//   «Effective» هو القرار الفعلي النهائي (بعد قواعد المنصة + الاشتراك +
//   الـ override + افتراضي الخطة + إغلاق الاعتماديات)، مش مجرد حالة زرار.
// - 3 حالات لكل ميزة غير أساسية (§13):
//     Default  → بدون override: الميزة بترجع لافتراضي الخطة الحالي.
//     Enable   → override صريح ON  (بيظهر كـ chip + audit log بإيد السوبر أدمن).
//     Disable  → override صريح OFF (بيشتغل حتى لو الخطة بتشمله — إيقاف قاطع).
//   الحالة بتتخزن فورًا عبر setClinicFeatureOverride / clearClinicFeatureOverride —
//   الأكشن بيحط audit log وبيمسح الكاش (§27) ويعمل revalidate، وبعدها router.refresh
//   يجيب matrix جديد من السيرفر فالأعمدة تعكس الحقيقة من غير أي حساب محلي.
// - Core features (§14): مقفولة — عرض فقط بدون تحكم.
// - Reset to plan defaults: مسح كل الـ overrides دفعة واحدة (resetClinicFeaturesToPlan).
// - قسم إضافي: «أدمن بقدرة طبيب» (isDoctor) عبر setDoctorCapability (§5/§9/§10).
// - Responsive + dark-mode safe بنفس tokens السوبر أدمن (#6B9CFF / #6BCB77 / …).

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { showError } from "@/components/shared/feedback-toast"
import { cn } from "@/lib/utils"
import {
  setClinicFeatureOverride,
  clearClinicFeatureOverride,
  resetClinicFeaturesToPlan,
} from "@/lib/actions/clinic-features"
import { setDoctorCapability } from "@/lib/actions/doctor-capability"
import { FEATURE_CATEGORIES, type FeatureCategory } from "@/lib/features/catalog"
import type { ClinicFeatureMatrix, FeatureMatrixRow } from "@/lib/features/entitlements"
import {
  AlertTriangle, Layers, Loader2, Lock, RotateCcw, Stethoscope,
} from "lucide-react"

type Choice = "inherit" | "on" | "off"
type AdminDoctor = { id: string; name: string; email: string; status: string; isDoctor: boolean }

// ترتيب عرض الفئات — الطبي/التشغيلي الأول والإداري آخر حاجة
const CATEGORY_ORDER: FeatureCategory[] = [
  "CORE_PATIENT_MANAGEMENT",
  "CLINIC_OPERATIONS",
  "DOCTOR_STAFF_MANAGEMENT",
  "CLINICAL",
  "FINANCIAL",
  "LABORATORY",
  "COMMUNICATION_INTEGRATIONS",
  "MANAGEMENT_ADMINISTRATION",
]

function initialChoices(matrix: ClinicFeatureMatrix): Record<string, Choice> {
  const out: Record<string, Choice> = {}
  for (const row of matrix.rows) {
    if (row.isCore) continue
    out[row.key] = row.isOverridden ? (row.overrideEnabled ? "on" : "off") : "inherit"
  }
  return out
}

// ── 3-state segmented control (Default / Enable / Disable) ──────────────────
function StateControl({
  value, disabled, loading, onChange,
}: {
  value: Choice
  disabled?: boolean
  loading?: boolean
  onChange: (c: Choice) => void
}) {
  const options: { key: Choice; label: string; activeClass: string }[] = [
    { key: "inherit", label: "Default", activeClass: "bg-foreground/80 text-background" },
    { key: "on", label: "Enable", activeClass: "bg-[#6BCB77] text-white" },
    { key: "off", label: "Disable", activeClass: "bg-[#EF6B6B] text-white" },
  ]
  return (
    <div className={cn(
      "inline-flex rounded-lg border border-border/60 bg-muted/40 p-0.5",
      disabled && "opacity-50 pointer-events-none"
    )}>
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          disabled={disabled || loading}
          onClick={() => onChange(o.key)}
          className={cn(
            "min-w-[62px] px-2.5 h-7 rounded-md text-xs font-semibold transition-all inline-flex items-center justify-center gap-1",
            value === o.key ? o.activeClass : "text-muted-foreground hover:text-foreground"
          )}
        >
          {loading && value === o.key && <Loader2 className="h-3 w-3 animate-spin" />}
          {o.label}
        </button>
      ))}
    </div>
  )
}

// ── One feature row ──────────────────────────────────────────────────────────
function FeatureRow({
  row, choice, loading, onChoose,
}: {
  row: FeatureMatrixRow
  choice: Choice
  loading: boolean
  onChoose: (c: Choice) => void
}) {
  const category = FEATURE_CATEGORIES[row.category as FeatureCategory]
  const notOperationalBlocked = row.planIncluded && !row.effective && row.missingDependencies.length === 0

  return (
    <div className={cn(
      "p-4 rounded-xl border bg-muted/20",
      row.isCore ? "border-[#A78BFA]/20 bg-[#A78BFA]/5" : "border-border/50"
    )}>
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
        {/* Text side */}
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-bold text-foreground">{row.nameEn}</p>
            <span className="text-xs text-muted-foreground" dir="rtl">{row.nameAr}</span>
            <span className="font-mono text-[10px] text-muted-foreground/70 bg-muted/60 px-1.5 py-0.5 rounded border border-border/40">
              {row.key}
            </span>
            {row.isCore && (
              <Badge variant="outline" className="text-[10px] border-[#A78BFA]/30 text-[#A78BFA] bg-[#A78BFA]/10 gap-1">
                <Lock className="h-2.5 w-2.5" /> Core — always on
              </Badge>
            )}
          </div>

          <p className="text-xs text-muted-foreground">{row.descriptionEn}</p>
          <p className="text-xs text-muted-foreground" dir="rtl">{row.descriptionAr}</p>

          {/* Status chips */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {row.effective ? (
              <Badge variant="outline" className="text-[10px] border-[#6BCB77]/30 text-[#6BCB77] bg-[#6BCB77]/10">
                Effective: ON
              </Badge>
            ) : row.missingDependencies.length > 0 ? (
              <Badge variant="outline" className="text-[10px] border-[#F4B860]/30 text-[#F4B860] bg-[#F4B860]/10">
                Blocked by dependency: {row.missingDependencies.join(", ")}
              </Badge>
            ) : !row.planIncluded ? (
              <Badge variant="outline" className="text-[10px] border-[#EF6B6B]/30 text-[#EF6B6B] bg-[#EF6B6B]/10">
                Not included in plan
              </Badge>
            ) : (
              <Badge variant="outline" className="text-[10px] border-[#EF6B6B]/30 text-[#EF6B6B] bg-[#EF6B6B]/10">
                Effective: OFF
              </Badge>
            )}

            {row.planIncluded && !row.isCore && (
              <Badge variant="outline" className="text-[10px] border-border/50 text-muted-foreground">
                In plan
              </Badge>
            )}

            {row.isOverridden && (
              <Badge variant="outline" className="text-[10px] border-[#6B9CFF]/30 text-[#6B9CFF] bg-[#6B9CFF]/10">
                Override: {row.overrideEnabled ? "ON" : "OFF"}
                {row.overrideExpiresAt ? ` • until ${new Date(row.overrideExpiresAt).toLocaleDateString()}` : ""}
              </Badge>
            )}
            {row.isOverridden && row.overrideNote && (
              <span className="text-[10px] text-muted-foreground italic max-w-[240px] truncate" title={row.overrideNote}>
                “{row.overrideNote}”
              </span>
            )}

            {row.dependencies.length > 0 && (
              <span className="text-[10px] text-muted-foreground/70 font-mono">
                depends: {row.dependencies.join(", ")}
              </span>
            )}
          </div>

          {notOperationalBlocked && (
            <p className="text-[11px] text-[#F4B860]">
              Included and enabled, but not effective — check subscription / clinic operational status above.
            </p>
          )}
        </div>

        {/* Control side */}
        <div className="shrink-0 flex items-center gap-2 md:pt-1">
          {row.isCore ? (
            <span className="text-xs text-muted-foreground italic px-3">Mandatory</span>
          ) : (
            <StateControl value={choice} loading={loading} onChange={onChoose} />
          )}
        </div>
      </div>
    </div>
  )
}

// ── Main client ──────────────────────────────────────────────────────────────
export function ClinicFeaturesClient({
  clinicId,
  clinicName,
  matrix,
  adminDoctors: initialAdminDoctors,
}: {
  clinicId: string
  clinicName: string
  matrix: ClinicFeatureMatrix
  adminDoctors: AdminDoctor[]
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const [choices, setChoices] = useState<Record<string, Choice>>(() => initialChoices(matrix))
  const [pendingKey, setPendingKey] = useState<string | null>(null)
  const [savingReset, setSavingReset] = useState(false)

  const [adminDoctors, setAdminDoctors] = useState<AdminDoctor[]>(initialAdminDoctors)
  const [pendingDoctor, setPendingDoctor] = useState<string | null>(null)

  const nonCoreRows = matrix.rows.filter((r) => !r.isCore)
  const effectiveCount = nonCoreRows.filter((r) => r.effective).length
  const overriddenCount = matrix.rows.filter((r) => r.isOverridden).length
  const notOperational = !matrix.subscriptionActive || matrix.clinicOperationalStatus !== "ACTIVE"

  // ── تغيير حالة ميزة واحدة (فوري + audit على السيرفر) ──
  function choose(featureKey: string, next: Choice) {
    const row = matrix.rows.find((r) => r.key === featureKey)
    const previous: Choice = row?.isOverridden ? (row.overrideEnabled ? "on" : "off") : "inherit"
    if (next === previous) return

    setPendingKey(featureKey)
    setChoices((prev) => ({ ...prev, [featureKey]: next })) // optimistic

    startTransition(async () => {
      const res =
        next === "inherit"
          ? await clearClinicFeatureOverride(clinicId, featureKey)
          : await setClinicFeatureOverride({ clinicId, featureKey, enabled: next === "on" })

      setPendingKey(null)
      if (!res.success) {
        showError("Feature Update Failed", res.error || "Could not update the feature.")
        setChoices((prev) => ({ ...prev, [featureKey]: previous })) // revert
        return
      }
      router.refresh() // الـ matrix الجديد يجي من السيرفر — نفس مصدر الحراس
    })
  }

  // ── Reset: مسح كل الـ overrides (§12) ──
  function resetAll() {
    if (!window.confirm(
      `Remove ALL feature overrides for "${clinicName}" and fall back to the current plan defaults?\n\nThis affects every non-core feature of this clinic. The action is audit-logged.`
    )) return

    setSavingReset(true)
    startTransition(async () => {
      const res = await resetClinicFeaturesToPlan({ clinicId })
      setSavingReset(false)
      if (!res.success) {
        showError("Reset Failed", res.error || "Could not reset clinic features.")
        return
      }
      setChoices((prev) => {
        const next = { ...prev }
        for (const key of Object.keys(next)) next[key] = "inherit"
        return next
      })
      router.refresh()
    })
  }

  // ── تفعيل/إزالة قدرة الطبيب لحساب أدمن (§5/§9/§10) ──
  function toggleDoctor(doc: AdminDoctor) {
    const next = !doc.isDoctor
    setPendingDoctor(doc.id)
    startTransition(async () => {
      const res = await setDoctorCapability({ userId: doc.id, isDoctor: next })
      setPendingDoctor(null)
      if (!res.success) {
        showError("Update Failed", res.error || "Could not update the doctor capability.")
        return
      }
      // §10: الإزالة ممكن تنجح والمريض لسه مسجل باسمه كطبيب مسؤول — تنبيه إعادة إسناد
      if (!next && res.data?.primaryPatients && res.data.primaryPatients > 0) {
        showError(
          "Reassignment Notice",
          `${res.data.primaryPatients} patient(s) still list "${doc.name}" as their primary doctor — reassign them from the patient profile.`
        )
      }
      setAdminDoctors((list) => list.map((d) => (d.id === doc.id ? { ...d, isDoctor: next } : d)))
      router.refresh()
    })
  }

  return (
    <div className="space-y-6">
      {/* Subscription / operational warning — overrides بتتخزن بس مش بتشتغل */}
      {notOperational && (
        <div className="p-4 rounded-xl bg-[#EF6B6B]/5 border border-[#EF6B6B]/20 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-[#EF6B6B] shrink-0 mt-0.5" />
          <div className="text-sm space-y-1">
            <p className="font-semibold text-[#EF6B6B]">
              Subscription is {matrix.subscriptionStatus || "missing"}
              {matrix.clinicOperationalStatus !== "ACTIVE" ? ` • clinic operational status: ${matrix.clinicOperationalStatus}` : ""}
            </p>
            <p className="text-muted-foreground">
              Only the mandatory core features are effective right now. Your overrides are stored and audit-logged, but they stay inert until the subscription and the clinic are active again.
            </p>
          </div>
        </div>
      )}

      {/* ── Feature Matrix ── */}
      <Card className="premium-card border-none">
        <CardHeader className="space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Layers className="h-5 w-5 text-[#6B9CFF]" />
              Feature Matrix
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="border-[#6BCB77]/30 text-[#6BCB77] bg-[#6BCB77]/10 font-bold">
                {effectiveCount}/{nonCoreRows.length} active
              </Badge>
              <Badge variant="outline" className="border-[#6B9CFF]/30 text-[#6B9CFF] bg-[#6B9CFF]/10 font-bold">
                {overriddenCount} override(s)
              </Badge>
              <Badge variant="outline" className="border-border/50 text-muted-foreground">
                Plan: {matrix.planName || "None"}
              </Badge>
              <Button
                variant="outline"
                size="sm"
                onClick={resetAll}
                disabled={savingReset || isPending}
                className="gap-2 rounded-xl text-xs"
              >
                {savingReset ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                Reset to plan defaults
              </Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">Default</span> = follow the plan (no override) •{" "}
            <span className="font-semibold text-[#6BCB77]">Enable</span> = explicit ON override •{" "}
            <span className="font-semibold text-[#EF6B6B]">Disable</span> = explicit OFF override (blocks the feature even if the plan includes it).
            Every change is audit-logged and applied immediately.
          </p>
        </CardHeader>
        <CardContent className="space-y-6">
          {CATEGORY_ORDER.map((cat) => {
            const rows = matrix.rows.filter((r) => r.category === cat)
            if (rows.length === 0) return null
            const label = FEATURE_CATEGORIES[cat]
            return (
              <section key={cat} className="space-y-2">
                <h3 className="text-sm font-bold text-foreground">
                  {label.nameEn}
                  <span className="text-muted-foreground font-medium" dir="rtl"> — {label.nameAr}</span>
                  <span className="text-muted-foreground/60 font-normal text-xs ml-2">({rows.length})</span>
                </h3>
                <div className="space-y-2">
                  {rows.map((row) => (
                    <FeatureRow
                      key={row.key}
                      row={row}
                      choice={choices[row.key] ?? "inherit"}
                      loading={pendingKey === row.key}
                      onChoose={(c) => choose(row.key, c)}
                    />
                  ))}
                </div>
              </section>
            )
          })}
        </CardContent>
      </Card>

      {/* ── Admin accounts with doctor capability (§5/§9/§10) ── */}
      <Card className="premium-card border-none">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Stethoscope className="h-5 w-5 text-[#6BCB77]" />
            Admin Accounts With Doctor Capability
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-muted-foreground">
            ADMIN accounts can be granted the doctor capability — they then appear as eligible primary doctors for patients
            (role DOCTOR users are always doctors). Removing the capability is blocked server-side while the account still has
            upcoming appointments — reassign or cancel those first.
          </p>
          {adminDoctors.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">No ADMIN accounts in this clinic.</p>
          ) : (
            <div className="space-y-2">
              {adminDoctors.map((doc) => (
                <div key={doc.id} className="flex items-center justify-between p-3 rounded-xl bg-muted/30 border border-border/50 gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">{doc.name}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {doc.email}
                      {doc.status !== "ACTIVE" && ` • ${doc.status.toLowerCase()}`}
                    </p>
                  </div>
                  <div className="shrink-0 flex items-center gap-3">
                    <span className={cn(
                      "text-[10px] font-bold px-2 py-1 rounded-md border",
                      doc.isDoctor
                        ? "border-[#6BCB77]/30 text-[#6BCB77] bg-[#6BCB77]/10"
                        : "border-border/50 text-muted-foreground"
                    )}>
                      {doc.isDoctor ? "Doctor-capable" : "Admin only"}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={doc.isDoctor}
                      disabled={doc.status !== "ACTIVE" || pendingDoctor === doc.id}
                      onClick={() => toggleDoctor(doc)}
                      className={cn(
                        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors",
                        doc.isDoctor ? "bg-[#6BCB77]" : "bg-muted-foreground/30",
                        (doc.status !== "ACTIVE" || pendingDoctor === doc.id) && "opacity-50 cursor-not-allowed"
                      )}
                    >
                      <span className={cn(
                        "inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform",
                        doc.isDoctor ? "translate-x-6" : "translate-x-1"
                      )} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}