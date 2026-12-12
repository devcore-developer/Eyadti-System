"use client"

// src/components/patients/age-dob-input.tsx
// ✨ TASK 4 (spec §2/§3/§4): قسم "Age & Date of Birth" المرن.
//
// مكوّن client drop-in يعمل جوه أي فورم موجود (PatientForm أو فورم الزيارة)
// من غير ما يكسر تصميمه: بيبعت حقول form عادية بأسماء ثابتة، والـ server action
// هي اللي بتحللها عبر resolveFlexibleAge() من "@/lib/patients/patient-age".
//
// الحقول اللي بيتبعتها للفورم (plain inputs — تشتغل مع أي FormData action):
//   ageMode: "AGE" | "BIRTH_YEAR" | "FULL_DOB"
//   ageYears     (وضع Age)
//   birthYear    (وضع Birth Year)
//   dobYear / dobMonth / dobDay (وضع Full DOB — اليوم والشهر اختياريين)
//
// تصميم متوافق مع النظام الحالي: نفس ألوان/حدود الحقول (input classes الشائعة
// في Nexora) + segmented control بسيط + dark mode + موبايل (grid عمود واحد).

import { useMemo, useState } from "react"
import { Cake } from "lucide-react"

export type AgeDobDefaults = {
  mode?: "AGE" | "BIRTH_YEAR" | "FULL_DOB"
  ageYears?: string | number | null
  birthYear?: string | number | null
  dobYear?: string | number | null
  dobMonth?: string | number | null
  dobDay?: string | number | null
}

type Props = {
  defaults?: AgeDobDefaults
  /** اسم الحقول في الفورم — الافتراضي زي ما الـ actions بتتوقعه بالظبط */
  fieldPrefix?: string
}

const MODES = [
  { key: "AGE", label: "Enter Age" },
  { key: "BIRTH_YEAR", label: "Enter Birth Year" },
  { key: "FULL_DOB", label: "Enter Full Date of Birth (Optional)" },
] as const

function toStr(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return ""
  return String(v)
}

export function AgeDobInput({ defaults, fieldPrefix = "" }: Props) {
  const initialMode =
    defaults?.mode === "BIRTH_YEAR" || defaults?.mode === "FULL_DOB" || defaults?.mode === "AGE"
      ? defaults.mode
      : "AGE"
  const [mode, setMode] = useState<"AGE" | "BIRTH_YEAR" | "FULL_DOB">(initialMode)

  const ageYears = toStr(defaults?.ageYears)
  const birthYear = toStr(defaults?.birthYear)
  const dobYear = toStr(defaults?.dobYear)
  const dobMonth = toStr(defaults?.dobMonth)
  const dobDay = toStr(defaults?.dobDay)

  const currentYear = useMemo(() => new Date().getFullYear(), [])

  // تحذير الاتساق §4 — عرض فقط، مش منع حفظ (السيرفر بيعمل نفس الفحص)
  const consistencyWarning = useMemo(() => {
    const age = Number(ageYears)
    const year = Number(birthYear)
    if (mode !== "AGE" || !ageYears || !birthYear) return null
    if (!Number.isFinite(age) || !Number.isFinite(year)) return null
    const diff = Math.abs(currentYear - year - age)
    return diff >= 2
      ? `Age (${age}) and birth year (${year}) differ by about ${diff} years — please confirm both are correct.`
      : null
  }, [mode, ageYears, birthYear, currentYear])

  const inputCls =
    "h-10 w-full rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#223247] px-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring"

  return (
    <div className="rounded-xl border border-gray-200/70 dark:border-white/[0.06] p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Cake className="h-4 w-4 text-[#6B9CFF]" />
        <span className="text-sm font-semibold text-foreground">Age &amp; Date of Birth</span>
        <span className="text-xs text-muted-foreground">(day and month are optional)</span>
      </div>

      {/* Segmented control — tabs بسيطة متوافقة مع تصميم الفورمات الحالي */}
      <div className="flex flex-wrap gap-1.5 rounded-lg bg-gray-50 dark:bg-white/[0.04] p-1">
        {MODES.map((m) => (
          <button
            key={m.key}
            type="button"
            onClick={() => setMode(m.key)}
            className={
              "px-3 py-1.5 rounded-md text-xs font-medium transition-all " +
              (mode === m.key
                ? "bg-white dark:bg-[#223247] shadow-sm text-foreground border border-gray-200/70 dark:border-white/[0.08]"
                : "text-muted-foreground hover:text-foreground")
            }
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* الحقول المخفية الثابتة — الأوضاع غير النشطة تبعت فاضي عشان السيرفر يعرف المصدر */}
      <input type="hidden" name={`${fieldPrefix}ageMode`} value={mode} />

      {mode === "AGE" && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="number"
            name={`${fieldPrefix}ageYears`}
            defaultValue={ageYears}
            min={0}
            max={130}
            step={1}
            placeholder="72"
            className={`${inputCls} max-w-[120px]`}
          />
          <span className="text-sm text-muted-foreground">years</span>
          <input type="hidden" name={`${fieldPrefix}birthYear`} value="" />
          <input type="hidden" name={`${fieldPrefix}dobYear`} value="" />
          <input type="hidden" name={`${fieldPrefix}dobMonth`} value="" />
          <input type="hidden" name={`${fieldPrefix}dobDay`} value="" />
        </div>
      )}

      {mode === "BIRTH_YEAR" && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="number"
            name={`${fieldPrefix}birthYear`}
            defaultValue={birthYear}
            min={1900}
            max={currentYear}
            step={1}
            placeholder="1954"
            className={`${inputCls} max-w-[140px]`}
          />
          <span className="text-sm text-muted-foreground">
            Age is calculated approximately from the current year ({currentYear}).
          </span>
          <input type="hidden" name={`${fieldPrefix}ageYears`} value="" />
          <input type="hidden" name={`${fieldPrefix}dobYear`} value="" />
          <input type="hidden" name={`${fieldPrefix}dobMonth`} value="" />
          <input type="hidden" name={`${fieldPrefix}dobDay`} value="" />
        </div>
      )}

      {mode === "FULL_DOB" && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1">
              Day <span className="font-normal">(Optional)</span>
            </label>
            <input
              type="number"
              name={`${fieldPrefix}dobDay`}
              defaultValue={dobDay}
              min={1}
              max={31}
              step={1}
              placeholder="Optional"
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1">
              Month <span className="font-normal">(Optional)</span>
            </label>
            <input
              type="number"
              name={`${fieldPrefix}dobMonth`}
              defaultValue={dobMonth}
              min={1}
              max={12}
              step={1}
              placeholder="Optional"
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1">
              Year <span className="text-red-500">*</span> <span className="font-normal">(required for a birth date)</span>
            </label>
            <input
              type="number"
              name={`${fieldPrefix}dobYear`}
              defaultValue={dobYear}
              min={1900}
              max={currentYear}
              step={1}
              placeholder="1954"
              className={inputCls}
            />
          </div>
          <input type="hidden" name={`${fieldPrefix}ageYears`} value="" />
          <input type="hidden" name={`${fieldPrefix}birthYear`} value="" />
        </div>
      )}

      {consistencyWarning && (
        <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-400/[0.06] border border-amber-200/60 dark:border-amber-400/20 rounded-lg px-3 py-2">
          {consistencyWarning}
        </p>
      )}

      <p className="text-xs text-muted-foreground">
        No artificial birth date is ever created — if only the age is known, it is stored with the date it was recorded.
      </p>
    </div>
  )
}