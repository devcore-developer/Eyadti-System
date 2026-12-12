// components/patients/primary-doctor-select.tsx
// ✨ TASK 2 (§5/§6/§7): قايمة الطبيب المسؤول — القايمة الواحدة المستخدمة في
// كل واجهات اختيار الطبيب (نموذج المريض، الفلاتر، إلخ).
//
// المصدر: getEligibleDoctorsForClinic() من actions/patients.ts (حارس ميزة +
// أطباء ACTIVE + أدمن بقدرة طبيب + ضمن نفس العيادة).
//
// استخدامين:
//   1) جوّا PatientForm — الصفحات بتجيب الدكاترة server-side وتبعتهم prop جاهز.
//   2) جوّا أي فورم قديم عندك — سيب doctors فاضي والدروب داون هيجيب القايمة
//      لوحده من الـ server action (مفيد لتوصيل نموذج Task 1 الحالي بأقل تعديل).

"use client"

import { useEffect, useState } from "react"
import { getEligibleDoctorsForClinic } from "@/lib/actions/patients"
import { Loader2, Stethoscope, ShieldCheck } from "lucide-react"

/** نسخة estructural من EligibleDoctor (من غير import لملف فيه prisma — client-safe) */
export type DoctorOption = {
  id: string
  displayName: string
  specialty: string | null
  isAdminDoctor: boolean
  branches: { id: string; name: string }[]
}

type Props = {
  value: string
  onChange: (doctorId: string) => void
  /** create → إجباري (§7) • edit → اختياري (القيمة الفاضية = من غير تغيير) */
  required?: boolean
  disabled?: boolean
  /** لو متبعت من الـ server page مش هنجيب القايمة من الأكشن خالص */
  doctors?: DoctorOption[]
  /** النص الجانبي للاختيار الفاضي */
  emptyLabel?: string
}

const selectClass = "h-10 w-full rounded-xl border border-input bg-background px-3 text-sm shadow-sm transition-all focus:outline-none focus:border-[#6B9CFF] focus:shadow-[0_0_0_4px_rgba(107,156,255,0.12)] disabled:opacity-50 appearance-none cursor-pointer"

export function PrimaryDoctorSelect({ value, onChange, required, disabled, doctors: preloaded, emptyLabel }: Props) {
  const [doctors, setDoctors] = useState<DoctorOption[]>(preloaded ?? [])
  const [loading, setLoading] = useState(!preloaded)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (preloaded) {
      setDoctors(preloaded)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    getEligibleDoctorsForClinic()
      .then((res) => {
        if (cancelled) return
        if (res.success && res.data) setDoctors(res.data)
        else setLoadError(res.error || "Failed to load doctors.")
      })
      .catch(() => { if (!cancelled) setLoadError("Failed to load doctors.") })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [preloaded])

  function doctorLabel(d: DoctorOption): string {
    const parts = [`Dr. ${d.displayName}`]
    if (d.specialty) parts.push(d.specialty)
    if (d.isAdminDoctor) parts.push("Admin Doctor")
    else if (d.branches.length > 0) parts.push(d.branches[0].name)
    return parts.join(" — ")
  }

  return (
    <div>
      <label className="text-sm font-medium text-foreground flex items-center gap-1">
        <Stethoscope className="h-4 w-4 text-[#6B9CFF]" />
        Responsible Doctor {required && <span className="text-red-500">*</span>}
      </label>
      <select
        className={`${selectClass} mt-2`}
        value={value}
        disabled={disabled || loading}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{loading ? "Loading doctors…" : (emptyLabel ?? "Select a doctor")}</option>
        {doctors.map((d) => (
          <option key={d.id} value={d.id}>{doctorLabel(d)}</option>
        ))}
      </select>

      {loading && (
        <p className="mt-1.5 text-xs text-muted-foreground flex items-center gap-1.5">
          <Loader2 className="h-3 w-3 animate-spin" /> Fetching eligible doctors…
        </p>
      )}

      {!loading && !loadError && doctors.length === 0 && (
        <p className="mt-1.5 text-xs text-amber-600">
          No eligible doctors yet — active DOCTOR accounts (and admins with doctor capability) appear here automatically.
        </p>
      )}

      {!loading && !loadError && doctors.length > 0 && (
        <p className="mt-1.5 text-xs text-muted-foreground flex items-center gap-1.5">
          <ShieldCheck className="h-3 w-3 text-[#6BCB77]" />
          {doctors.length} eligible doctor(s) — normal doctors plus admin accounts with doctor capability.
        </p>
      )}

      {loadError && (
        <p className="mt-1.5 text-xs text-red-600">{loadError}</p>
      )}
    </div>
  )
}