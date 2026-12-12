// components/patients/patient-form.tsx
// ✨ TASK 2 (§7/§8) + TASK 4 (العمر المرن): نموذج المريض — نفس حقول Task 1
// (fullName, phone, email, gender, address) + اختيار الطبيب المسؤول
// (primaryDoctorId) + قسم العمر المرن AgeDobInput (عمر / سنة ميلاد / تاريخ كامل
// — أي مصدر واحد كافي وبدون أي تواريخ ميلاد مصطنعة).
//
// قواعد السيرفر (التحقق الحقيقي — §20):
//   - create → الطبيب المسؤول إجباري + requireEligibleDoctor سيرفر سايد
//   - edit   → الطبيب المسؤول اختياري؛ الفاضي = يفضل القديم زي ما هو
//   - العمر  → createPatient/updatePatient بيقرأوا ageMode وأخواتها من الفورم
//              مباشرة (resolveFlexibleAge سيرفر سايد) — الفورم طبقة تجربة مستخدم بس.
//
// ملاحظة تكامل مهمة: AgeDobInput بيتمثل جوه <form> حقيقية عشان حقوله المخفية
// (ageMode/ageYears/birthYear/dobYear/dobMonth/dobDay) تتبعت مع FormData تلقائيًا —
// وباقي الحقول المتحكَّمة بيها name عشان تُقرأ من نفس الفورم، والطبيب المسؤول
// بيتضاف يدويًا من الـ state (المكوّن متحكَّم ومالوش name).

"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { createPatient, updatePatient } from "@/lib/actions/patients"
import { PrimaryDoctorSelect, type DoctorOption } from "./primary-doctor-select"
import { AgeDobInput, type AgeDobDefaults } from "./age-dob-input" // ✨ TASK 4
import { Button } from "@/components/ui/button"
import { ArrowLeft, Loader2, Save, UserPlus } from "lucide-react"

export type PatientFormDefaults = {
  fullName: string
  phone: string
  email: string
  gender: string
  dateOfBirth: string // yyyy-mm-dd — للتوافق مع الصفحات القديمة (العرض الفعلي بقى عبر AgeDobInput)
  address: string
  primaryDoctorId: string
}

type Props = {
  mode: "create" | "edit"
  patientId?: string
  doctors?: DoctorOption[]
  defaults?: PatientFormDefaults
  /** ✨ TASK 4 (§7): إرجاع قسم العمر المرن بنفس دقة التخزين في وضع التعديل */
  ageDefaults?: AgeDobDefaults
}

const inputClass = "h-10 w-full rounded-xl border border-input bg-background px-3 text-sm shadow-sm transition-all focus:outline-none focus:border-[#6B9CFF] focus:shadow-[0_0_0_4px_rgba(107,156,255,0.12)]"

const emptyDefaults: PatientFormDefaults = {
  fullName: "", phone: "", email: "", gender: "", dateOfBirth: "", address: "", primaryDoctorId: "",
}

export function PatientForm({ mode, patientId, doctors, defaults, ageDefaults }: Props) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [values, setValues] = useState<PatientFormDefaults>(defaults ?? emptyDefaults)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitError, setSubmitError] = useState<string | null>(null)

  function set(key: keyof PatientFormDefaults, v: string) {
    setValues((prev) => ({ ...prev, [key]: v }))
    setErrors((prev) => {
      const next = { ...prev }
      delete next[key]
      return next
    })
  }

  // الفحص المحلي للحقول النصية فقط — قسم العمر المرن والتحقق الحقيقي على السيرفر
  // (resolveFlexibleAge هيشتكى لو قيمة خارج النطاق، والسكيمة بتقبل "مفيش عمر").
  function validate(): boolean {
    const next: Record<string, string> = {}
    if (values.fullName.trim().length < 2) next.fullName = "Patient name is required"
    if (!values.phone.trim()) next.phone = "Phone is required"
    if (!values.gender) next.gender = "Gender is required"
    // §7: عند الإنشاء الطبيب المسؤول إجباري — وعند التعديل الفاضي يعني "من غير تغيير"
    if (mode === "create" && !values.primaryDoctorId) next.primaryDoctorId = "A responsible doctor is required"
    setErrors(next)
    return Object.keys(next).length === 0
  }

  function handleSubmit(formData: FormData) {
    setSubmitError(null)
    if (!validate()) return

    startTransition(async () => {
      // نفس مفاتيح FormData اللي createPatient/updatePatient بتقراها حرفيًا.
      // الحقول النصية جاية من الفورم نفسها (عندها name)، وقسم العمر المرن
      // بيتبعت تلقائيًا من حقول AgeDobInput المخفية. الطبيب المسؤول متحكَّم
      // في الـ state فبيتضاف هنا بقيمة مضمونة واحدة.
      const fd = new FormData()
      fd.append("fullName", String(formData.get("fullName") || "").trim())
      fd.append("phone", String(formData.get("phone") || "").trim())
      fd.append("email", String(formData.get("email") || "").trim())
      fd.append("gender", String(formData.get("gender") || ""))
      fd.append("address", String(formData.get("address") || "").trim())
      // ✨ TASK 4: مفاتيح العمر المرن — نمررها زي ما هي (السيرفر بيحللها)
      for (const key of ["ageMode", "ageYears", "birthYear", "dobYear", "dobMonth", "dobDay"]) {
        const v = formData.get(key)
        if (v !== null && String(v) !== "") fd.append(key, String(v))
      }
      fd.append("primaryDoctorId", values.primaryDoctorId.trim())

      const result = mode === "create"
        ? await createPatient(fd)
        : await updatePatient(patientId || "", fd)

      if (!result.success) {
        setSubmitError(result.error || "Something went wrong.")
        if (result.fieldErrors) {
          const mapped: Record<string, string> = {}
          for (const [key, msgs] of Object.entries(result.fieldErrors)) {
            if (msgs && msgs.length > 0) mapped[key] = msgs[0]
          }
          setErrors(mapped)
        }
        return
      }

      router.push("/patients")
      router.refresh()
    })
  }

  const fieldError = (key: string) => errors[key] ? (
    <p className="text-xs text-red-600 mt-1">{errors[key]}</p>
  ) : null

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        handleSubmit(new FormData(e.currentTarget))
      }}
    >
      <div className="premium-card border-none p-6 space-y-6 animate-fade max-w-3xl">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="text-sm font-medium text-foreground">Full Name *</label>
            <input
              name="fullName"
              className={`${inputClass} mt-2`}
              value={values.fullName}
              onChange={(e) => set("fullName", e.target.value)}
              placeholder="e.g. Mohamed Ali"
            />
            {fieldError("fullName")}
          </div>
          <div>
            <label className="text-sm font-medium text-foreground">Phone *</label>
            <input
              name="phone"
              className={`${inputClass} mt-2`}
              value={values.phone}
              onChange={(e) => set("phone", e.target.value)}
              placeholder="+20 100 000 0000"
            />
            {fieldError("phone")}
          </div>
          <div>
            <label className="text-sm font-medium text-foreground">Email</label>
            <input
              name="email"
              type="email"
              className={`${inputClass} mt-2`}
              value={values.email}
              onChange={(e) => set("email", e.target.value)}
              placeholder="patient@email.com"
            />
            {fieldError("email")}
          </div>
          <div>
            <label className="text-sm font-medium text-foreground">Gender *</label>
            <select
              name="gender"
              className={`${inputClass} mt-2 appearance-none cursor-pointer`}
              value={values.gender}
              onChange={(e) => set("gender", e.target.value)}
            >
              <option value="">Select gender</option>
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
              <option value="OTHER">Other</option>
            </select>
            {fieldError("gender")}
          </div>

          {/* ✨ TASK 4 (§7): قسم العمر المرن — عمر / سنة ميلاد / تاريخ كامل.
              أي مصدر واحد كافي، ومفيش أي تواريخ مصطنعة. بيتمثل جوه الفورم
              فحقوله المخفية بتتبعت مع FormData تلقائيًا. */}
          <div className="md:col-span-2">
            <AgeDobInput defaults={ageDefaults} />
          </div>

          <div>
            <label className="text-sm font-medium text-foreground">Address</label>
            <input
              name="address"
              className={`${inputClass} mt-2`}
              value={values.address}
              onChange={(e) => set("address", e.target.value)}
              placeholder="Street, district, city"
            />
            {fieldError("address")}
          </div>

          {/* ✨ TASK 2: الطبيب المسؤول — create إجباري (§7) / edit اختياري (§8) */}
          <div className="md:col-span-2">
            <PrimaryDoctorSelect
              value={values.primaryDoctorId}
              onChange={(id) => set("primaryDoctorId", id)}
              required={mode === "create"}
              disabled={isPending}
              doctors={doctors}
              emptyLabel={mode === "edit" ? "No change (keep current doctor)" : "Select a doctor"}
            />
            {fieldError("primaryDoctorId")}
            <p className="mt-1.5 text-xs text-muted-foreground">
              {mode === "create"
                ? "The responsible doctor drives this patient's follow-ups and appears in doctor eligibility lists. You can change it later from the patient profile."
                : "Leave empty to keep the current responsible doctor — assigning a new one re-activates future follow-ups for them."}
            </p>
          </div>
        </div>

        {submitError && (
          <div className="p-3 rounded-xl bg-red-500/5 border border-red-500/20 text-sm text-red-600">{submitError}</div>
        )}

        <div className="flex items-center justify-between pt-4 border-t border-border/50">
          <Link href="/patients">
            <Button type="button" variant="outline" className="rounded-xl gap-2" disabled={isPending}>
              <ArrowLeft className="h-4 w-4" /> Back to Patients
            </Button>
          </Link>
          <Button type="submit" disabled={isPending} className="rounded-xl gap-2 shadow-[0_4px_12px_rgba(107,156,255,0.20)]">
            {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : mode === "create" ? <UserPlus className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            {isPending ? "Saving…" : mode === "create" ? "Create Patient" : "Save Changes"}
          </Button>
        </div>
      </div>
    </form>
  )
}