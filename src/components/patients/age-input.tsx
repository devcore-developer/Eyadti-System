"use client"

// src/components/patients/age-input.tsx
//
// §7 — Age / date-of-birth entry for New Visit and patient registration.
//
// Drop-in replacement for the current mandatory full-DOB field:
//   - Mode "dob" → full date of birth (optional, but validated when given).
//   - Mode "age" → age only (e.g. 70). NO fake date of birth is generated.
//   - Switching modes preserves the values already typed — the inactive mode's
//     value is shown as a note instead of being silently discarded, so nothing
//     is ever overwritten without the user seeing it.
//
// Integration (New Visit form):
//   const [ageValue, setAgeValue] = useState<AgeValue>({ mode: "dob", dateOfBirth: "", age: "" })
//   ...
//   <AgeInput value={ageValue} onChange={setAgeValue} locale="en" idPrefix="visit" />
//   // payload:
//   {
//     dateOfBirth: ageValue.mode === "dob" ? ageValue.dateOfBirth || undefined : undefined,
//     ageAtRegistration: ageValue.mode === "age" && ageValue.age !== "" ? Number(ageValue.age) : undefined,
//   }
// Then validate the payload with patientAgeSchema (src/lib/validations/patient-age.ts)
// and persist with planPatientAgeWrite.

import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { Info } from "lucide-react"

export interface AgeValue {
  mode: "dob" | "age"
  dateOfBirth: string
  age: string
}

interface Props {
  value: AgeValue
  onChange: (value: AgeValue) => void
  locale?: "ar" | "en"
  disabled?: boolean
  idPrefix?: string
}

const inputClass =
  "h-11 w-full rounded-[14px] border border-slate-200 bg-white px-3 text-sm focus:outline-none focus:border-[#6B9CFF] transition-all disabled:opacity-50"

export function AgeInput({ value, onChange, locale = "en", disabled = false, idPrefix = "age-input" }: Props) {
  const ar = locale === "ar"
  const bothPresent = !!(value.dateOfBirth && value.age)

  const copy = {
    dobLabel: ar ? "تاريخ الميلاد (كامل — اختياري)" : "Date of birth (full — optional)",
    ageLabel: ar ? "العمر فقط" : "Age only",
    modeDob: ar ? "تاريخ ميلاد" : "Date of birth",
    modeAge: ar ? "عمر" : "Age",
    agePlaceholder: ar ? "مثال: 70" : "e.g. 70",
    ageUnit: ar ? "سنة" : "years",
    ageOnlyNote: ar
      ? "أدخل العمر فقط — لن يقوم النظام بإنشاء تاريخ ميلاد تقديري"
      : "Enter the age only — the system will not create an estimated date of birth",
    preservedDob: ar ? "تاريخ الميلاد المدخل محفوظ ولن يتغير" : "The entered date of birth is preserved and will not change",
    preservedAge: ar ? "العمر المدخل محفوظ كعمر عند التسجيل ولن يتغير" : "The entered age is preserved as the age at registration",
    bothNote: ar
      ? "التاريخ والعمر مسجلان معًا: العمر الحالي يُحسب من تاريخ الميلاد، ويبقى العمر المدخل محفوظًا كسجل عند التسجيل"
      : "Both recorded: the current age is derived from the date of birth, and the entered age is kept as the age at registration",
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Label className="text-[13px] font-semibold text-slate-700">
          {value.mode === "dob" ? copy.dobLabel : copy.ageLabel}
        </Label>
        {/* Mode toggle — never fabricates a date from the age */}
        <div className="flex bg-slate-50 border border-slate-200 rounded-xl p-0.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange({ ...value, mode: "dob" })}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-bold transition-all",
              value.mode === "dob" ? "bg-gradient-to-br from-[#5BC0BE] to-[#6B9CFF] text-white" : "text-slate-500 hover:text-slate-700"
            )}
          >
            {copy.modeDob}
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange({ ...value, mode: "age" })}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-bold transition-all",
              value.mode === "age" ? "bg-gradient-to-br from-[#5BC0BE] to-[#6B9CFF] text-white" : "text-slate-500 hover:text-slate-700"
            )}
          >
            {copy.modeAge}
          </button>
        </div>
      </div>

      {value.mode === "dob" ? (
        <input
          id={`${idPrefix}-dob`}
          type="date"
          dir="ltr"
          disabled={disabled}
          value={value.dateOfBirth}
          onChange={(e) => onChange({ ...value, dateOfBirth: e.target.value })}
          className={inputClass}
        />
      ) : (
        <div className="space-y-1">
          <div className="relative">
            <input
              id={`${idPrefix}-age`}
              type="number"
              min={0}
              max={130}
              dir="ltr"
              disabled={disabled}
              value={value.age}
              onChange={(e) => onChange({ ...value, age: e.target.value })}
              placeholder={copy.agePlaceholder}
              className={cn(inputClass, "pr-16")}
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
              {copy.ageUnit}
            </span>
          </div>
          <p className="text-[11px] text-slate-500">{copy.ageOnlyNote}</p>
        </div>
      )}

      {bothPresent ? (
        <p className="text-[11px] font-semibold text-[#6B9CFF] flex items-start gap-1.5">
          <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" /> {copy.bothNote}
        </p>
      ) : value.mode === "dob" && value.age ? (
        <p className="text-[11px] text-slate-400 flex items-start gap-1.5">
          <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" /> {copy.preservedAge}
        </p>
      ) : value.mode === "age" && value.dateOfBirth ? (
        <p className="text-[11px] text-slate-400 flex items-start gap-1.5">
          <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" /> {copy.preservedDob}
        </p>
      ) : null}
    </div>
  )
}