// src/components/super-admin/clinic-wizard.tsx
"use client"

// ✨ MODIFIED (Manual Account Credentials fix — TASK 1 + TASK 2):
// معالج إنشاء عيادة كاملة من 9 خطوات (بمم فيه خطوة الميزات) — بنفس الـ UI
// primitives والألوان، وبيبعت كل حاجة لسيرفر أكشن واحد (createClinicComplete)
// اللي بيحط كل حاجة في transaction واحدة.
//
// ✨ MODIFIED (Smart Clinic Setup):
// - المعالج بيستقبل onboardingImport (من صفحة Setup Clinic عند طلب onboarding)
//   ويملأ الخطوات تلقائيًا من استبيان الدكتور: بيانات العيادة + ملف الطبيب
//   (حساب المدير) + اللوجو + مواعيد العمل + تفضيلات التشغيل + ترشيحات الفريق.
// - كل قيمة مستوردة قابلة للتعديل قبل الإنشاء — المفقود بس هو اللي السوبر
//   أدمن يكمله يدويًا. مفيش أي افتراضات عن قيم الدكتور ملهاش إجابة.
// - بانر ملخص فوق المعالج بيبين أي أقسام مستوردة وأي أقسام فاضية، وخطوة
//   المراجعة بتعرض الخدمات اللي هتتستورد + البيانات اللي النظام مش بيدعمها
//   (بدون ما تتفقد) قبل التأكيد النهائي.
// - تفضيلات الميزات (حجز إلكتروني / شاشة انتظار / إدارة دور) بتتحول لاختيار
//   الميزات في خطوة 8 عبر planFlag بتاع كل ميزة في الكتالوج الموجود — لو
//   الميزة مش موجودة في الكتالوج بتتتجاهل بهدوء (بدون تخمين مفاتيح).
//
// ما تغيّر (سابقًا):
// - ✨ TASK 1: كل خطوة حساب فيها حقل Password مبدئي — بدون أي إيميلات دعوة.
// - ✨ TASK 2: شاشة النجاح بتترندر من الرد الفعلي للسيرفر مع أزرار Copy.
// - كل الحقول والخطوات الأصلية زي ما هي بالظبط.

import { ChangeEvent, useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent } from "@/components/ui/card"
import { showError } from "@/components/shared/feedback-toast"
import { createClinicComplete, type CreateClinicResult } from "@/lib/actions/clinic-provisioning"
import type { OnboardingImportPreview } from "@/lib/onboarding/import-mapper"
import { IMPORT_SECTION_LABELS } from "@/lib/onboarding/import-mapper"
import { cn } from "@/lib/utils"
import {
  Building2, Check, ChevronLeft, ChevronRight, CreditCard, ImagePlus,
  Loader2, Lock, MapPin, Plus, Settings2, ShieldCheck, SlidersHorizontal,
  Stethoscope, Trash2, UserPlus, Users, ClipboardCheck, ExternalLink,
  CheckCircle2, Copy, Eye, EyeOff, KeyRound, Sparkles, UsersRound,
} from "lucide-react"
import { FEATURES, FEATURE_CATEGORIES, type FeatureCategory } from "@/lib/features/catalog"

type PlanOption = { id: string; name: string; slug: string; monthlyPrice: number }

type PersonInput = {
  fullName: string
  email: string
  phone: string
  // ✨ TASK 1: الباسورد المبدئي لكل حساب — بيتخزن في الـ DB hashed فقط
  password: string
  specialty?: string
  degree?: string
}

type WorkingHour = { dayOfWeek: number; startTime: string; endTime: string; isClosed: boolean }

const STEPS = [
  { n: 1, label: "Clinic Info", icon: Building2 },
  { n: 2, label: "Plan", icon: CreditCard },
  { n: 3, label: "Administrator", icon: ShieldCheck },
  { n: 4, label: "Doctors", icon: Stethoscope },
  { n: 5, label: "Receptionists", icon: UserPlus },
  { n: 6, label: "Branch", icon: MapPin },
  { n: 7, label: "Settings", icon: Settings2 },
  { n: 8, label: "Features", icon: SlidersHorizontal },
  { n: 9, label: "Review", icon: ClipboardCheck },
]

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

const PAYMENT_WORKFLOWS = [
  { value: "PAY_BEFORE_VISIT", label: "Pay Before Visit" },
  { value: "PAY_AFTER_VISIT", label: "Pay After Visit" },
  { value: "SPLIT_PAYMENT", label: "Split Payment" },
]

// ✨ TASK 2 (Part 4): كتالوج الميزات لخطوة 8 — كل غير الأساسي مفعّل افتراضيًا.
// الاختيار بيتحول على السيرفر لـ overrides صريحة **فقط للفروقات** عن افتراضي الخطة:
//   - ميزة متاحة في الخطة وسبيبت ON    → بدون override (بتفضل بتابع الخطة مستقبلًا)
//   - ميزة متاحة في الخطة واتشالت OFF → override صريح OFF (إيقاف قاطع)
//   - ميزة مش في الخطة واتشتت ON       → override صريح ON (تمكين فوق الخطة)
//   - ميزة مش في الخطة واتشالت OFF    → بدون override (أصلًا مش مفعّلة)
// الـ core features مش بتتابعت أصلًا — دايمًا مفعّلة (§14)، وإغلاق الاعتماديات
// بيتنفذ على السيرفر (§21) فمش ممكن تطلع تركيبة مكسورة من الـ wizard.
const NON_CORE_FEATURES = FEATURES.filter((f) => !f.isCore)
const CORE_FEATURES = FEATURES.filter((f) => f.isCore)
const FEATURE_CATEGORY_ORDER: FeatureCategory[] = [
  "CORE_PATIENT_MANAGEMENT",
  "CLINIC_OPERATIONS",
  "DOCTOR_STAFF_MANAGEMENT",
  "CLINICAL",
  "FINANCIAL",
  "LABORATORY",
  "COMMUNICATION_INTEGRATIONS",
  "MANAGEMENT_ADMINISTRATION",
]

function defaultFeatureSelection(): Record<string, boolean> {
  const out: Record<string, boolean> = {}
  for (const f of NON_CORE_FEATURES) out[f.key] = true
  return out
}

// ✨ Smart Setup: نلاقي مفتاح الميزة من الكتالوج الموجود عبر planFlag بتاعها
// (نفس عمود الخطة) — من غير أي تخمين لمفاتيح. الميزة غير موجودة → null.
function featureKeyByPlanFlag(planFlag: string): string | null {
  const f = NON_CORE_FEATURES.find((x) => x.planFlag === planFlag)
  return f ? f.key : null
}

// ✨ Smart Setup: تفضيلات الدكتور الصريحة (tri-state) بتتحول لاختيار الميزات —
// القيم غير المجابة (null) بتسيب الافتراضي زي ما هو بدون أي افتراض.
function importAwareFeatureSelection(prefs: OnboardingImportPreview["preferences"]): Record<string, boolean> {
  const selection = defaultFeatureSelection()
  const apply = (planFlag: string, value: boolean | null) => {
    if (value === null) return
    const key = featureKeyByPlanFlag(planFlag)
    if (key) selection[key] = value
  }
  apply("onlineBookingEnabled", prefs.enableOnlineBooking)
  apply("waitingRoomDisplayEnabled", prefs.waitingRoomDisplay)
  apply("queueManagementEnabled", prefs.queueManagement)
  return selection
}

// ✨ Smart Setup: بيانات الاستيراد اللي بتوصل من صفحة Setup Clinic (سيرفر أكشن
// read-only) — كل القيم قابلة للتعديل داخل المعالج قبل الإنشاء.
export type ClinicWizardOnboardingImport = {
  requestId: string
  doctorName: string
  preview: OnboardingImportPreview
}

const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const phoneRe = /^[+\d][\d\s\-()]{5,19}$/

function slugifyHint(name: string): string {
  return name.toLowerCase().trim().replace(/[^a-z0-9\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "")
}

function emptyPerson(): PersonInput {
  return { fullName: "", email: "", phone: "", password: "" }
}

function defaultWorkingHours(): WorkingHour[] {
  return DAY_NAMES.map((_, i) => ({ dayOfWeek: i, startTime: "09:00", endTime: "17:00", isClosed: false }))
}

const inputClass = "h-10 w-full rounded-xl border border-input bg-background px-3 text-sm shadow-sm placeholder:text-muted-foreground focus:outline-none focus:border-[#6B9CFF] focus:shadow-[0_0_0_4px_rgba(107,156,255,0.12)] transition-all"
const selectClass = "h-10 px-4 py-2 text-sm font-medium rounded-xl bg-white/90 dark:bg-[#223247]/50 backdrop-blur-sm border border-input shadow-sm hover:border-[#6B9CFF]/50 transition-all focus:outline-none focus:border-[#6B9CFF] appearance-none cursor-pointer w-full"

// ✨ TASK 2: ألوان الـ role badges في شاشة النجاح — نفس باليتة الـ wizard
const ROLE_BADGE: Record<string, string> = {
  ADMIN: "bg-[#6B9CFF]/10 text-[#6B9CFF] border-[#6B9CFF]/30",
  DOCTOR: "bg-[#A78BFA]/10 text-[#A78BFA] border-[#A78BFA]/30",
  RECEPTIONIST: "bg-[#6BCB77]/10 text-[#6BCB77] border-[#6BCB77]/30",
}

export function ClinicWizard({
  plans,
  onboardingImport = null,
}: {
  plans: PlanOption[]
  onboardingImport?: ClinicWizardOnboardingImport | null
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [step, setStep] = useState(1)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [logoUploading, setLogoUploading] = useState(false)

  // ✨ Smart Setup: الاختصار للبيانات المستوردة (nullable — الوضع العادي بدون استبيان)
  const preview = onboardingImport?.preview ?? null
  const [importServices, setImportServices] = useState<boolean>(true)

  // ✨ TASK 2: نتيجة الإنشاء الفعلية من السيرفر — مصدر الحقيقة الوحيد لشاشة النجاح
  const [createdResult, setCreatedResult] = useState<CreateClinicResult | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [visiblePasswords, setVisiblePasswords] = useState<Record<string, boolean>>({})

  // ── Step 1: Clinic ── (✨ Smart Setup: مبدئيًا من استبيان الدكتور لو موجود)
  const [name, setName] = useState(preview?.clinic.name ?? "")
  const [nameAr, setNameAr] = useState("")
  const [slug, setSlug] = useState("")
  const [phone, setPhone] = useState(preview?.clinic.phone ?? "")
  const [email, setEmail] = useState(preview?.clinic.email ?? "")
  const [address, setAddress] = useState(preview?.clinic.address ?? "")
  const [website, setWebsite] = useState(preview?.clinic.website ?? "")
  const [locationUrl, setLocationUrl] = useState(preview?.clinic.locationUrl ?? "")
  const [taxNumber, setTaxNumber] = useState(preview?.clinic.taxNumber ?? "")
  const [logoUrl, setLogoUrl] = useState(preview?.branding.logoUrl ?? "")

  // ── Step 2: Plan ──
  const [planId, setPlanId] = useState("")
  const [billingCycle, setBillingCycle] = useState<"MONTHLY" | "YEARLY">("MONTHLY")
  const [startWithTrial, setStartWithTrial] = useState(false)

  // ── Step 3: Admin ── (✨ Smart Setup: ملف الطبيب نفسه — الباسورد بيبدأ فاضي دايمًا)
  const [admin, setAdmin] = useState<PersonInput>(
    preview
      ? {
          fullName: preview.administrator.name,
          email: preview.administrator.email,
          phone: preview.administrator.phone,
          password: "",
          specialty: preview.administrator.specialty,
          degree: preview.administrator.degree,
        }
      : emptyPerson()
  )

  // ── Steps 4/5: Staff ──
  const [doctors, setDoctors] = useState<PersonInput[]>([])
  const [doctorDraft, setDoctorDraft] = useState<PersonInput>(emptyPerson())
  const [receptionists, setReceptionists] = useState<PersonInput[]>([])
  const [receptionistDraft, setReceptionistDraft] = useState<PersonInput>(() => {
    // ✨ Smart Setup: ترشيح أول عضو فريق معرّف بالاسم — الإيميل والباسورد بيدخلهم
    // السوبر أدمن (الأعضاء من غير بيانات إلزامية مش بيتأنش لهم حسابات أبدًا)
    const first = preview?.staff.suggestions[0]
    return first ? { ...emptyPerson(), fullName: first.fullName } : emptyPerson()
  })

  // ── Step 6: Branch ──
  const [branchName, setBranchName] = useState("Main Branch")
  const [branchCode, setBranchCode] = useState("MAIN")
  const [branchAddress, setBranchAddress] = useState(preview?.clinic.address ?? "")
  const [branchCity, setBranchCity] = useState(preview?.clinic.city ?? "")
  const [branchPhone, setBranchPhone] = useState(preview?.clinic.phone ?? "")
  const [assignAllStaff, setAssignAllStaff] = useState(true)

  // ── Step 7: Settings ── (✨ Smart Setup: تفضيلات الدكتور — الفاضي بيفضل الافتراضي)
  const [currency, setCurrency] = useState("EGP")
  const [timezone, setTimezone] = useState("Africa/Cairo")
  const [duration, setDuration] = useState(
    preview?.preferences.defaultAppointmentDuration ? String(preview.preferences.defaultAppointmentDuration) : "30"
  )
  const [paymentWorkflow, setPaymentWorkflow] = useState<string>(
    preview?.preferences.paymentWorkflow || "PAY_AFTER_VISIT"
  )
  const [enableNotifications, setEnableNotifications] = useState(true)
  const [enableOnlineBooking, setEnableOnlineBooking] = useState<boolean>(
    preview?.preferences.enableOnlineBooking ?? false
  )
  const [workingHours, setWorkingHours] = useState<WorkingHour[]>(() => {
    if (
      preview?.workingHours.source === "ONBOARDING" &&
      preview.workingHours.days.length === 7
    ) {
      return preview.workingHours.days.map((d) => ({
        dayOfWeek: d.dayOfWeek,
        startTime: d.startTime,
        endTime: d.endTime,
        isClosed: d.isClosed,
      }))
    }
    return defaultWorkingHours()
  })

  // ── Step 8: Features (Task 2) ── (✨ Smart Setup: مبدئيًا من تفضيلات الدكتور)
  const [featureSelection, setFeatureSelection] = useState<Record<string, boolean>>(() =>
    preview ? importAwareFeatureSelection(preview.preferences) : defaultFeatureSelection()
  )

  const selectedPlan = plans.find((p) => p.id === planId)

  const slugHint = useMemo(() => slugifyHint(name), [name])

  function setErrorFor(key: string, message?: string) {
    setErrors((prev) => {
      const next = { ...prev }
      if (message) next[key] = message
      else delete next[key]
      return next
    })
  }

  function validatePerson(p: PersonInput, prefix: string): boolean {
    let ok = true
    if (p.fullName.trim().length < 2) { setErrorFor(`${prefix}.fullName`, "Name is required"); ok = false }
    if (!emailRe.test(p.email.trim())) { setErrorFor(`${prefix}.email`, "Valid email is required"); ok = false }
    else setErrorFor(`${prefix}.email`)
    if (p.fullName.trim().length >= 2) setErrorFor(`${prefix}.fullName`)
    if (p.phone.trim() && !phoneRe.test(p.phone.trim())) { setErrorFor(`${prefix}.phone`, "Invalid phone"); ok = false }
    else setErrorFor(`${prefix}.phone`)
    // ✨ TASK 1: الباسورد المبدئي مطلوب لكل حساب (نفس قاعدة signup: 8+ حروف)
    if (p.password.length < 8) { setErrorFor(`${prefix}.password`, "Password must be at least 8 characters"); ok = false }
    else setErrorFor(`${prefix}.password`)
    return ok
  }

  function validateStep(current: number): boolean {
    let ok = true
    if (current === 1) {
      ok = true
      if (name.trim().length < 2) { setErrorFor("clinic.name", "Clinic name is required"); ok = false } else setErrorFor("clinic.name")
      if (email.trim() && !emailRe.test(email.trim())) { setErrorFor("clinic.email", "Invalid email"); ok = false } else setErrorFor("clinic.email")
      if (phone.trim() && !phoneRe.test(phone.trim())) { setErrorFor("clinic.phone", "Invalid phone"); ok = false } else setErrorFor("clinic.phone")
      if (slug.trim() && !/^[a-z0-9-]+$/.test(slug.trim())) { setErrorFor("clinic.slug", "Lowercase letters, numbers and dashes only"); ok = false } else setErrorFor("clinic.slug")
      // ✨ Smart Setup: الحقول الإضافية من الاستبيان — لو متملة لازم تكون URLs سليمة
      if (website.trim() && !/^https?:\/\/.+\..+/i.test(website.trim())) { setErrorFor("clinic.website", "Must be a valid URL (https://...)"); ok = false } else setErrorFor("clinic.website")
      if (locationUrl.trim() && !/^https?:\/\/.+\..+/i.test(locationUrl.trim())) { setErrorFor("clinic.locationUrl", "Must be a valid URL (https://...)"); ok = false } else setErrorFor("clinic.locationUrl")
    }
    if (current === 2) {
      ok = true
      if (!planId) { setErrorFor("plan", "Please select a plan"); ok = false } else setErrorFor("plan")
    }
    if (current === 3) {
      ok = validatePerson(admin, "admin")
    }
    if (current === 6) {
      ok = true
      if (branchName.trim().length < 2) { setErrorFor("branch.name", "Branch name is required"); ok = false } else setErrorFor("branch.name")
      if (!/^[A-Za-z0-9_-]{1,10}$/.test(branchCode.trim())) { setErrorFor("branch.code", "Code: letters/numbers/dashes, max 10"); ok = false } else setErrorFor("branch.code")
    }
    if (current === 7) {
      ok = true
      const d = Number(duration)
      if (!Number.isFinite(d) || d < 5 || d > 240) { setErrorFor("settings.duration", "Duration must be 5–240 minutes"); ok = false } else setErrorFor("settings.duration")
      for (const h of workingHours) {
        if (!h.isClosed && h.startTime >= h.endTime) {
          setErrorFor(`settings.hours.${h.dayOfWeek}`, "End time must be after start time")
          ok = false
        } else setErrorFor(`settings.hours.${h.dayOfWeek}`)
      }
    }
    return ok
  }

  function goNext() {
    if (!validateStep(step)) return
    setSubmitError(null)
    setStep((s) => Math.min(9, s + 1))
  }

  function goBack() {
    setSubmitError(null)
    setStep((s) => Math.max(1, s - 1))
  }

  function addPerson(kind: "doctor" | "receptionist") {
    const draft = kind === "doctor" ? doctorDraft : receptionistDraft
    const prefix = kind === "doctor" ? "doctorDraft" : "receptionistDraft"
    if (!validatePerson(draft, prefix)) return
    if (kind === "doctor") {
      setDoctors((list) => [...list, { ...draft, fullName: draft.fullName.trim(), email: draft.email.trim().toLowerCase() }])
      setDoctorDraft(emptyPerson())
    } else {
      setReceptionists((list) => [...list, { ...draft, fullName: draft.fullName.trim(), email: draft.email.trim().toLowerCase() }])
      setReceptionistDraft(emptyPerson())
    }
  }

  function removePerson(kind: "doctor" | "receptionist", index: number) {
    if (kind === "doctor") setDoctors((list) => list.filter((_, i) => i !== index))
    else setReceptionists((list) => list.filter((_, i) => i !== index))
  }

  async function uploadLogo(file: File) {
    setLogoUploading(true)
    try {
      const formData = new FormData()
      formData.append("file", file)
      const res = await fetch("/api/upload", { method: "POST", body: formData })
      const data = await res.json()
      if (!res.ok || !data?.url) {
        showError("Upload Failed", data?.error || "Could not upload the logo.")
        return
      }
      setLogoUrl(data.url)
      showUploadOk()
    } catch {
      showError("Upload Failed", "Something went wrong while uploading.")
    } finally {
      setLogoUploading(false)
    }
  }

  function showUploadOk() {
    // feedback بسيط بدون توست إضافي — المعاينة نفسها هي الـ feedback
  }

  function buildPayload() {
    return {
      clinic: { name: name.trim(), nameAr: nameAr.trim(), slug: slug.trim(), phone: phone.trim(), email: email.trim(), address: address.trim(), logoUrl: logoUrl, website: website.trim(), locationUrl: locationUrl.trim(), taxNumber: taxNumber.trim() },
      planId,
      billingCycle,
      startWithTrial,
      // ✨ TASK 1: الباسورد بيتبعت لكل حساب (بيتـhash على السيرفر — عمره ما بيتخزن نصيًا)
      admin: { fullName: admin.fullName.trim(), email: admin.email.trim().toLowerCase(), phone: admin.phone.trim(), password: admin.password, specialty: admin.specialty?.trim() || "", degree: admin.degree?.trim() || "" },
      doctors: doctors.map((d) => ({ fullName: d.fullName.trim(), email: d.email.trim().toLowerCase(), phone: d.phone.trim(), specialty: d.specialty?.trim() || "", degree: d.degree?.trim() || "", password: d.password })),
      receptionists: receptionists.map((r) => ({ fullName: r.fullName.trim(), email: r.email.trim().toLowerCase(), phone: r.phone.trim(), password: r.password })),
      branch: { name: branchName.trim(), code: branchCode.trim(), address: branchAddress.trim(), city: branchCity.trim(), phone: branchPhone.trim() },
      settings: {
        currency: currency.trim() || "EGP",
        timezone: timezone.trim() || "Africa/Cairo",
        defaultAppointmentDuration: Number(duration) || 30,
        paymentWorkflow,
        enableNotifications,
        // ✨ Smart Setup: تفضيل الحجز الإلكتروني الصريح من الاستبيان (أو تعديل السوبر أدمن)
        enableOnlineBooking,
      },
      workingHours,
      assignAllStaffToPrimaryBranch: assignAllStaff,
      // ✨ TASK 2 (Part 4): اختيار الميزات الأول (غير الأساسي فقط — الأساسي دايمًا ON على السيرفر)
      features: { ...featureSelection },
      // ✨ Smart Setup: ربط طلب الـ onboarding + استيراد الخدمات والأسعار
      onboardingRequestId: onboardingImport?.requestId || "",
      importServices,
    }
  }

  function handleSubmit() {
    // التحقق النهائي من كل الخطوات قبل الإرسال
    for (const s of [1, 2, 3, 6, 7]) {
      if (!validateStep(s)) {
        setSubmitError("Please fix the highlighted fields before creating the clinic.")
        return
      }
    }
    setSubmitError(null)
    startTransition(async () => {
      const result = await createClinicComplete(buildPayload())
      if (!result.success || !result.data) {
        setSubmitError(result.error || "Failed to create clinic.")
        showError("Creation Failed", result.error || "Failed to create clinic.")
        return
      }
      // ✨ TASK 2: مفيش redirect قبل عرض الشهادة — شاشة النجاح بتترندر من الرد
      // الفعلي للسيرفر (accounts + counts) والمستخدم بينقل منها يدويًا.
      setCreatedResult(result.data)
    })
  }

  // ✨ TASK 2: نسخ لكل إيميل/باسورد — clipboard فقط، بدون أي تخزين محلي
  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedKey(key)
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000)
    } catch {
      showError("Copy Failed", "Clipboard is not available in this browser.")
    }
  }

  const fieldError = (key: string) => errors[key] && (
    <p className="text-xs text-red-600 mt-1">{errors[key]}</p>
  )

  // ═══ ✨ TASK 2: شاشة النجاح — من الرد الفعلي للسيرفر ═══
  if (createdResult) {
    const accounts = createdResult.accounts
    return (
      <div className="space-y-6">
        <Card className="premium-card border-none border-[#6BCB77]/30">
          <CardContent className="p-6 space-y-5">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-[#6BCB77]/10 shrink-0">
                <CheckCircle2 className="h-6 w-6 text-[#6BCB77]" />
              </div>
              <div className="space-y-1">
                <p className="text-lg font-bold text-foreground">Clinic Created Successfully</p>
                <p className="text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">{createdResult.clinicName}</span> is ready — accounts below were created
                  in the database with the passwords you set. No invitation emails were sent; hand these credentials to each person manually.
                </p>
              </div>
            </div>

            {/* ✨ TASK 2: summary cards من counts السيرفر (نتائج الإنشاء الفعلية) */}
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="p-4 rounded-xl border border-[#6B9CFF]/30 bg-[#6B9CFF]/5">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Administrators</p>
                <p className="text-2xl font-extrabold text-[#6B9CFF] mt-1">{createdResult.counts.admins}</p>
              </div>
              <div className="p-4 rounded-xl border border-[#A78BFA]/30 bg-[#A78BFA]/5">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Doctors</p>
                <p className="text-2xl font-extrabold text-[#A78BFA] mt-1">{createdResult.counts.doctors}</p>
              </div>
              <div className="p-4 rounded-xl border border-[#6BCB77]/30 bg-[#6BCB77]/5">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Receptionists</p>
                <p className="text-2xl font-extrabold text-[#6BCB77] mt-1">{createdResult.counts.receptionists}</p>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-semibold text-foreground flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#F4B860]" /> Login credentials (shown only once — copy now)
              </p>
              {accounts.map((a) => (
                <div key={a.id} className="p-3 rounded-xl bg-muted/30 border border-border/50 space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={cn("text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border", ROLE_BADGE[a.role] || "bg-muted text-muted-foreground border-border")}>
                      {a.role}
                    </span>
                    <span className="text-sm font-semibold text-foreground">{a.name}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 text-xs font-mono bg-background border border-border/50 rounded-lg px-3 py-2 truncate" dir="ltr">{a.email}</code>
                    <Button variant="outline" size="sm" className="h-8 shrink-0 rounded-lg" onClick={() => copyText(`email-${a.id}`, a.email)}>
                      <Copy className="h-3.5 w-3.5 mr-1" /> {copiedKey === `email-${a.id}` ? "Copied!" : "Copy"}
                    </Button>
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 text-xs font-mono bg-background border border-border/50 rounded-lg px-3 py-2 truncate" dir="ltr">
                      {visiblePasswords[a.id] ? a.temporaryPassword : "••••••••••"}
                    </code>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 shrink-0 rounded-lg"
                      onClick={() => setVisiblePasswords((prev) => ({ ...prev, [a.id]: !prev[a.id] }))}
                    >
                      {visiblePasswords[a.id] ? <EyeOff className="h-3.5 w-3.5 mr-1" /> : <Eye className="h-3.5 w-3.5 mr-1" />}
                      {visiblePasswords[a.id] ? "Hide" : "Show"}
                    </Button>
                    <Button variant="outline" size="sm" className="h-8 shrink-0 rounded-lg" onClick={() => copyText(`pass-${a.id}`, a.temporaryPassword)}>
                      <Copy className="h-3.5 w-3.5 mr-1" /> {copiedKey === `pass-${a.id}` ? "Copied!" : "Copy"}
                    </Button>
                  </div>
                </div>
              ))}
              <p className="text-xs text-muted-foreground">
                These credentials live only on this screen — they are never stored in the browser. Anyone can sign in immediately with
                their email and this password, then change it later from Users &amp; Roles.
              </p>
            </div>

            <div className="flex justify-end pt-2 border-t border-border/50">
              <Button
                onClick={() => router.push(`/super-admin/clinics/${createdResult.clinicId}?created=1`)}
                className="rounded-xl bg-[#6BCB77] hover:bg-[#6BCB77]/90 text-white gap-2"
              >
                <CheckCircle2 className="h-4 w-4" /> Go to clinic page
              </Button>
            </div>

            {/* ✨ Smart Setup: ملخص الاستيراد الفعلي من الرد + رابط مراجعة طلب الـ onboarding */}
            {createdResult.onboarding && (
              <div className="p-4 rounded-xl bg-[#6B9CFF]/5 border border-[#6B9CFF]/20 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">
                  <Sparkles className="h-3.5 w-3.5 inline text-[#6B9CFF] mr-1" />
                  Smart Setup completed — imported {createdResult.onboarding.visitTypesImported} visit type(s) and{" "}
                  {createdResult.onboarding.servicesImported} service(s) &amp; prices from{" "}
                  Dr. {createdResult.onboarding.doctorName}&apos;s submission. The onboarding record is kept for the audit trail.
                </p>
                <Button variant="outline" size="sm" className="h-8 rounded-lg shrink-0" onClick={() => router.push(`/super-admin/onboarding/${createdResult.onboarding!.requestId}`)}>
                  <ExternalLink className="h-3.5 w-3.5 mr-1" /> View onboarding request
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* ── ✨ Smart Setup: ملخص الاستيراد من استبيان الدكتور ── */}
      {onboardingImport && preview && (
        <Card className="premium-card border-none border-[#6B9CFF]/30 bg-[#6B9CFF]/[0.03]">
          <CardContent className="p-5 space-y-3">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-[#6B9CFF]/10 shrink-0">
                <Sparkles className="h-5 w-5 text-[#6B9CFF]" />
              </div>
              <div className="space-y-1 min-w-0">
                <p className="text-sm font-bold text-foreground">
                  Smart Setup — importing from Dr. {onboardingImport.doctorName}&apos;s onboarding submission
                </p>
                <p className="text-xs text-muted-foreground">
                  Everything the doctor shared is pre-filled below and stays fully editable. Only the missing
                  mandatory pieces (plan, emails, initial passwords) need to be completed. Nothing is created until
                  the final confirmation on the Review step.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {onboardingImport.preview.filledSections.length === 0 && (
                <span className="text-[11px] font-semibold text-[#F4B860] px-2 py-1 rounded-md border border-[#F4B860]/30 bg-[#F4B860]/10">
                  The doctor submitted an empty form — all fields below are manual
                </span>
              )}
              {preview.filledSections.map((section) => (
                <span key={section} className="text-[11px] font-semibold text-[#6BCB77] px-2 py-1 rounded-md border border-[#6BCB77]/30 bg-[#6BCB77]/10">
                  ✓ {IMPORT_SECTION_LABELS[section]} — imported
                </span>
              ))}
              {preview.missingSections.map((section) => (
                <span key={section} className="text-[11px] font-semibold text-muted-foreground px-2 py-1 rounded-md border border-dashed border-border/60">
                  {IMPORT_SECTION_LABELS[section]} — not provided
                </span>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step indicator */}
      <div className="flex items-center gap-1 overflow-x-auto pb-2">
        {STEPS.map((s, i) => (
          <div key={s.n} className="flex items-center shrink-0">
            <div
              className={cn(
                "flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold transition-all",
                step === s.n && "bg-[#6B9CFF]/10 border-[#6B9CFF]/40 text-[#6B9CFF]",
                step > s.n && "bg-[#6BCB77]/10 border-[#6BCB77]/30 text-[#6BCB77]",
                step < s.n && "bg-muted/30 border-border/50 text-muted-foreground"
              )}
            >
              <div className={cn(
                "h-6 w-6 rounded-full flex items-center justify-center text-[10px] font-bold border",
                step === s.n && "bg-[#6B9CFF] text-white border-[#6B9CFF]",
                step > s.n && "bg-[#6BCB77] text-white border-[#6BCB77]",
                step < s.n && "bg-background border-border"
              )}>
                {step > s.n ? <Check className="h-3 w-3" /> : s.n}
              </div>
              <span className="hidden md:inline">{s.label}</span>
            </div>
            {i < STEPS.length - 1 && <ChevronRight className="h-3 w-3 mx-1 text-muted-foreground/50 shrink-0" />}
          </div>
        ))}
      </div>

      <Card className="premium-card border-none">
        <CardContent className="p-6 space-y-5">
          {/* ── STEP 1: Clinic Information ── */}
          {step === 1 && (
            <div className="space-y-5 animate-fade">
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <Label htmlFor="clinic-name">Clinic Name *</Label>
                  <Input id="clinic-name" className={cn("mt-2", inputClass)} value={name} onChange={(e: ChangeEvent<HTMLInputElement>) => setName(e.target.value)} placeholder="e.g. Al-Shifa Dental Clinic" />
                  {fieldError("clinic.name")}
                </div>
                <div>
                  <Label htmlFor="clinic-name-ar">Arabic Clinic Name</Label>
                  <Input id="clinic-name-ar" className={cn("mt-2", inputClass)} value={nameAr} onChange={(e: ChangeEvent<HTMLInputElement>) => setNameAr(e.target.value)} placeholder="مثال: عيادة الشفاء" dir="rtl" />
                </div>
                <div>
                  <Label htmlFor="clinic-slug">Clinic Slug (URL)</Label>
                  <Input id="clinic-slug" className={cn("mt-2", inputClass)} value={slug} onChange={(e: ChangeEvent<HTMLInputElement>) => setSlug(e.target.value)} placeholder={slugHint || "auto-generated"} />
                  {!slug && slugHint && <p className="text-xs text-muted-foreground mt-1">Will default to: <span className="font-mono">{slugHint}</span></p>}
                  {fieldError("clinic.slug")}
                </div>
                <div>
                  <Label htmlFor="clinic-phone">Phone Number</Label>
                  <Input id="clinic-phone" className={cn("mt-2", inputClass)} value={phone} onChange={(e: ChangeEvent<HTMLInputElement>) => setPhone(e.target.value)} placeholder="+20 100 000 0000" />
                  {fieldError("clinic.phone")}
                </div>
                <div>
                  <Label htmlFor="clinic-email">Email Address</Label>
                  <Input id="clinic-email" type="email" className={cn("mt-2", inputClass)} value={email} onChange={(e: ChangeEvent<HTMLInputElement>) => setEmail(e.target.value)} placeholder="info@clinic.com" />
                  {fieldError("clinic.email")}
                </div>
                <div>
                  <Label htmlFor="clinic-address">Address</Label>
                  <Input id="clinic-address" className={cn("mt-2", inputClass)} value={address} onChange={(e: ChangeEvent<HTMLInputElement>) => setAddress(e.target.value)} placeholder="Street, district" />
                </div>
                {/* ✨ Smart Setup: تفاصيل إضافية من الاستبيان → ClinicSettings */}
                <div>
                  <Label htmlFor="clinic-website">Website</Label>
                  <Input id="clinic-website" className={cn("mt-2", inputClass)} value={website} onChange={(e: ChangeEvent<HTMLInputElement>) => setWebsite(e.target.value)} placeholder="https://clinic.com" dir="ltr" />
                  {fieldError("clinic.website")}
                </div>
                <div>
                  <Label htmlFor="clinic-location">Map Location URL</Label>
                  <Input id="clinic-location" className={cn("mt-2", inputClass)} value={locationUrl} onChange={(e: ChangeEvent<HTMLInputElement>) => setLocationUrl(e.target.value)} placeholder="https://maps.google.com/..." dir="ltr" />
                  {fieldError("clinic.locationUrl")}
                </div>
                <div>
                  <Label htmlFor="clinic-tax">Tax Number</Label>
                  <Input id="clinic-tax" className={cn("mt-2", inputClass)} value={taxNumber} onChange={(e: ChangeEvent<HTMLInputElement>) => setTaxNumber(e.target.value)} placeholder="Optional" dir="ltr" />
                </div>
              </div>

              {/* Logo upload عبر /api/upload الموجودة (Cloudinary) */}
              <div>
                <Label>Clinic Logo</Label>
                <div className="mt-2 flex items-center gap-4">
                  {logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logoUrl} alt="Clinic logo preview" className="h-16 w-16 rounded-xl object-cover border border-border/50" />
                  ) : (
                    <div className="h-16 w-16 rounded-xl bg-muted/40 border border-dashed border-border flex items-center justify-center">
                      <Building2 className="h-6 w-6 text-muted-foreground" />
                    </div>
                  )}
                  <div>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <span className={cn(
                        "inline-flex items-center gap-2 rounded-xl border border-input bg-background px-4 h-10 text-sm font-medium hover:border-[#6B9CFF]/50 transition-all",
                        logoUploading && "opacity-50 pointer-events-none"
                      )}>
                        {logoUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
                        {logoUrl ? "Change Logo" : "Upload Logo"}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/gif,image/webp"
                        className="hidden"
                        onChange={(e: ChangeEvent<HTMLInputElement>) => {
                          const f = e.target.files?.[0]
                          if (f) uploadLogo(f)
                        }}
                      />
                    </label>
                    {logoUrl && (
                      <Button variant="ghost" size="sm" className="ml-2 text-xs text-red-600" onClick={() => setLogoUrl("")}>
                        Remove
                      </Button>
                    )}
                    <p className="text-xs text-muted-foreground mt-1">JPG, PNG, GIF or WEBP</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── STEP 2: Plan ── */}
          {step === 2 && (
            <div className="space-y-5 animate-fade">
              {plans.length === 0 ? (
                <p className="text-sm text-muted-foreground">No active plans found. Create a plan first from Plans management.</p>
              ) : (
                <div className="grid gap-3 md:grid-cols-3">
                  {plans.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => { setPlanId(p.id); setErrorFor("plan") }}
                      className={cn(
                        "text-left p-4 rounded-xl border transition-all",
                        planId === p.id ? "border-[#6B9CFF] bg-[#6B9CFF]/5 shadow-[0_0_0_4px_rgba(107,156,255,0.12)]" : "border-border/50 hover:border-[#6B9CFF]/50 bg-muted/20"
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <p className="font-semibold text-foreground">{p.name}</p>
                        {planId === p.id && <Check className="h-4 w-4 text-[#6B9CFF]" />}
                      </div>
                      <p className="text-sm text-muted-foreground mt-1">{p.monthlyPrice} EGP / month</p>
                    </button>
                  ))}
                </div>
              )}
              {fieldError("plan")}

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex bg-muted/50 p-1 rounded-lg border">
                  {(["MONTHLY", "YEARLY"] as const).map((c) => (
                    <Button key={c} variant={billingCycle === c ? "default" : "ghost"} size="sm" className="text-xs h-8 rounded-md" onClick={() => setBillingCycle(c)}>
                      {c === "MONTHLY" ? "Monthly" : "Yearly"}
                    </Button>
                  ))}
                </div>
                <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
                  <input type="checkbox" className="h-4 w-4 rounded border-input" checked={startWithTrial} onChange={(e: ChangeEvent<HTMLInputElement>) => setStartWithTrial(e.target.checked)} />
                  Start with a 7-day free trial instead
                </label>
              </div>
              <p className="text-xs text-muted-foreground">
                The selected plan comes from the existing subscription system — its limits, features and prices are applied exactly as defined.
              </p>
            </div>
          )}

          {/* ── STEP 3: Administrator ── */}
          {step === 3 && (
            <div className="space-y-5 animate-fade">
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <Label htmlFor="admin-name">Full Name *</Label>
                  <Input id="admin-name" className={cn("mt-2", inputClass)} value={admin.fullName} onChange={(e: ChangeEvent<HTMLInputElement>) => setAdmin({ ...admin, fullName: e.target.value })} placeholder="e.g. Ahmed Hassan" />
                  {fieldError("admin.fullName")}
                </div>
                <div>
                  <Label htmlFor="admin-email">Email *</Label>
                  <Input id="admin-email" type="email" className={cn("mt-2", inputClass)} value={admin.email} onChange={(e: ChangeEvent<HTMLInputElement>) => setAdmin({ ...admin, email: e.target.value })} placeholder="admin@clinic.com" autoComplete="email" />
                  {fieldError("admin.email")}
                </div>
                <div>
                  <Label htmlFor="admin-password">Initial Password *</Label>
                  <Input id="admin-password" type="password" className={cn("mt-2", inputClass)} value={admin.password} onChange={(e: ChangeEvent<HTMLInputElement>) => setAdmin({ ...admin, password: e.target.value })} placeholder="At least 8 characters" autoComplete="new-password" />
                  {fieldError("admin.password")}
                </div>
                <div>
                  <Label htmlFor="admin-phone">Phone</Label>
                  <Input id="admin-phone" className={cn("mt-2", inputClass)} value={admin.phone} onChange={(e: ChangeEvent<HTMLInputElement>) => setAdmin({ ...admin, phone: e.target.value })} placeholder="+20 100 000 0000" />
                  {fieldError("admin.phone")}
                </div>
                {/* ✨ Smart Setup: التخصص والدرجة العلمية من ملف الطبيب (اختياري) */}
                <div>
                  <Label htmlFor="admin-specialty">Specialty</Label>
                  <Input id="admin-specialty" className={cn("mt-2", inputClass)} value={admin.specialty || ""} onChange={(e: ChangeEvent<HTMLInputElement>) => setAdmin({ ...admin, specialty: e.target.value })} placeholder="e.g. Cardiology" />
                </div>
                <div>
                  <Label htmlFor="admin-degree">Degree</Label>
                  <Input id="admin-degree" className={cn("mt-2", inputClass)} value={admin.degree || ""} onChange={(e: ChangeEvent<HTMLInputElement>) => setAdmin({ ...admin, degree: e.target.value })} placeholder="e.g. MBBCh" />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                ✨ You set the initial password yourself — the account is created immediately and can sign in with this email and password.
                No invitation email is sent. Copy the credentials from the success screen after creation and hand them over manually.
              </p>
            </div>
          )}

          {/* ── STEP 4: Doctors ── */}
          {step === 4 && (
            <div className="space-y-5 animate-fade">
              <div className="p-4 rounded-xl bg-muted/30 border border-border/50 grid gap-3 md:grid-cols-3">
                <div>
                  <Label>Full Name *</Label>
                  <Input className={cn("mt-2", inputClass)} value={doctorDraft.fullName} onChange={(e: ChangeEvent<HTMLInputElement>) => setDoctorDraft({ ...doctorDraft, fullName: e.target.value })} placeholder="Dr. name" />
                  {fieldError("doctorDraft.fullName")}
                </div>
                <div>
                  <Label>Email *</Label>
                  <Input type="email" className={cn("mt-2", inputClass)} value={doctorDraft.email} onChange={(e: ChangeEvent<HTMLInputElement>) => setDoctorDraft({ ...doctorDraft, email: e.target.value })} placeholder="doctor@clinic.com" autoComplete="email" />
                  {fieldError("doctorDraft.email")}
                </div>
                <div>
                  <Label>Initial Password *</Label>
                  <Input type="password" className={cn("mt-2", inputClass)} value={doctorDraft.password} onChange={(e: ChangeEvent<HTMLInputElement>) => setDoctorDraft({ ...doctorDraft, password: e.target.value })} placeholder="At least 8 characters" autoComplete="new-password" />
                  {fieldError("doctorDraft.password")}
                </div>
                <div>
                  <Label>Specialty</Label>
                  <Input className={cn("mt-2", inputClass)} value={doctorDraft.specialty || ""} onChange={(e: ChangeEvent<HTMLInputElement>) => setDoctorDraft({ ...doctorDraft, specialty: e.target.value })} placeholder="e.g. Cardiology" />
                </div>
                <div>
                  <Label>Phone</Label>
                  <Input className={cn("mt-2", inputClass)} value={doctorDraft.phone} onChange={(e: ChangeEvent<HTMLInputElement>) => setDoctorDraft({ ...doctorDraft, phone: e.target.value })} />
                  {fieldError("doctorDraft.phone")}
                </div>
                <div>
                  <Label>Degree</Label>
                  <Input className={cn("mt-2", inputClass)} value={doctorDraft.degree || ""} onChange={(e: ChangeEvent<HTMLInputElement>) => setDoctorDraft({ ...doctorDraft, degree: e.target.value })} placeholder="e.g. MBBS" />
                </div>
                <div className="flex items-end md:col-span-3">
                  <Button className="w-full gap-2 rounded-xl" onClick={() => addPerson("doctor")}>
                    <Plus className="h-4 w-4" /> Add Doctor
                  </Button>
                </div>
              </div>

              {doctors.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">No doctors added yet (optional — you can add more later).</p>
              ) : (
                <div className="space-y-2">
                  {doctors.map((d, i) => (
                    <div key={`${d.email}-${i}`} className="flex items-center justify-between p-3 rounded-xl bg-muted/30 border border-border/50">
                      <div>
                        <p className="text-sm font-semibold text-foreground">{d.fullName}</p>
                        <p className="text-xs text-muted-foreground">{d.email}{d.specialty ? ` • ${d.specialty}` : ""}</p>
                      </div>
                      <Button variant="ghost" size="sm" className="text-red-600 h-8 w-8 p-0" onClick={() => removePerson("doctor", i)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                Each doctor signs in with their email and the initial password you set — no invitation emails.
              </p>
            </div>
          )}

          {/* ── STEP 5: Receptionists ── */}
          {step === 5 && (
            <div className="space-y-5 animate-fade">
              <div className="p-4 rounded-xl bg-muted/30 border border-border/50 grid gap-3 md:grid-cols-3">
                <div>
                  <Label>Full Name *</Label>
                  <Input className={cn("mt-2", inputClass)} value={receptionistDraft.fullName} onChange={(e: ChangeEvent<HTMLInputElement>) => setReceptionistDraft({ ...receptionistDraft, fullName: e.target.value })} placeholder="Receptionist name" />
                  {fieldError("receptionistDraft.fullName")}
                </div>
                <div>
                  <Label>Email *</Label>
                  <Input type="email" className={cn("mt-2", inputClass)} value={receptionistDraft.email} onChange={(e: ChangeEvent<HTMLInputElement>) => setReceptionistDraft({ ...receptionistDraft, email: e.target.value })} placeholder="reception@clinic.com" autoComplete="email" />
                  {fieldError("receptionistDraft.email")}
                </div>
                <div>
                  <Label>Initial Password *</Label>
                  <Input type="password" className={cn("mt-2", inputClass)} value={receptionistDraft.password} onChange={(e: ChangeEvent<HTMLInputElement>) => setReceptionistDraft({ ...receptionistDraft, password: e.target.value })} placeholder="At least 8 characters" autoComplete="new-password" />
                  {fieldError("receptionistDraft.password")}
                </div>
                <div>
                  <Label>Phone</Label>
                  <Input className={cn("mt-2", inputClass)} value={receptionistDraft.phone} onChange={(e: ChangeEvent<HTMLInputElement>) => setReceptionistDraft({ ...receptionistDraft, phone: e.target.value })} />
                  {fieldError("receptionistDraft.phone")}
                </div>
                <div className="flex items-end md:col-span-2">
                  <Button className="w-full gap-2 rounded-xl" onClick={() => addPerson("receptionist")}>
                    <Plus className="h-4 w-4" /> Add Receptionist
                  </Button>
                </div>
              </div>

              {receptionists.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">No receptionists added yet (optional).</p>
              ) : (
                <div className="space-y-2">
                  {receptionists.map((r, i) => (
                    <div key={`${r.email}-${i}`} className="flex items-center justify-between p-3 rounded-xl bg-muted/30 border border-border/50">
                      <div>
                        <p className="text-sm font-semibold text-foreground">{r.fullName}</p>
                        <p className="text-xs text-muted-foreground">{r.email}</p>
                      </div>
                      <Button variant="ghost" size="sm" className="text-red-600 h-8 w-8 p-0" onClick={() => removePerson("receptionist", i)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              {/* ✨ Smart Setup: ترشيحات فريق العمل من الاستبيان — الأسماء فقط؛
                  الحسابات بتتأنش لما الإيميل والباسورد الإلزاميين يتملوا يدويًا */}
              {preview && preview.staff.source === "ONBOARDING" && (preview.staff.suggestions.length > 0 || preview.staff.unnamedCount > 0 || preview.staff.expectedTeamSize) && (
                <div className="p-4 rounded-xl bg-[#6B9CFF]/5 border border-[#6B9CFF]/20 space-y-2">
                  <p className="text-xs font-bold text-[#6B9CFF] flex items-center gap-1.5">
                    <UsersRound className="h-3.5 w-3.5" /> From the onboarding submission — Staff &amp; Team
                  </p>
                  {preview.staff.expectedTeamSize && (
                    <p className="text-xs text-muted-foreground">Expected team size: {preview.staff.expectedTeamSize}</p>
                  )}
                  {preview.staff.suggestions.length > 0 && (
                    <div className="space-y-1">
                      {preview.staff.suggestions.map((s, i) => (
                        <p key={i} className="text-xs text-muted-foreground">
                          • {s.fullName}{s.role ? ` — ${s.role}` : ""} <span className="text-[10px]">(add email + password above to create the account)</span>
                        </p>
                      ))}
                    </div>
                  )}
                  {preview.staff.unnamedCount > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {preview.staff.unnamedCount} team entr{preview.staff.unnamedCount === 1 ? "y" : "ies"} had no name — no account can be created for them (mandatory info missing).
                    </p>
                  )}
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                Receptionists get the standard RECEPTIONIST permissions only — no administrator access. They sign in with the email and
                initial password you set; no invitation emails.
              </p>
            </div>
          )}

          {/* ── STEP 6: Branch ── */}
          {step === 6 && (
            <div className="space-y-5 animate-fade">
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <Label htmlFor="branch-name">Branch Name *</Label>
                  <Input id="branch-name" className={cn("mt-2", inputClass)} value={branchName} onChange={(e: ChangeEvent<HTMLInputElement>) => setBranchName(e.target.value)} />
                  {fieldError("branch.name")}
                </div>
                <div>
                  <Label htmlFor="branch-code">Branch Code *</Label>
                  <Input id="branch-code" className={cn("mt-2", inputClass)} value={branchCode} onChange={(e: ChangeEvent<HTMLInputElement>) => setBranchCode(e.target.value.toUpperCase())} />
                  {fieldError("branch.code")}
                </div>
                <div>
                  <Label htmlFor="branch-city">City</Label>
                  <Input id="branch-city" className={cn("mt-2", inputClass)} value={branchCity} onChange={(e: ChangeEvent<HTMLInputElement>) => setBranchCity(e.target.value)} placeholder="e.g. Cairo" />
                </div>
                <div>
                  <Label htmlFor="branch-phone">Branch Phone</Label>
                  <Input id="branch-phone" className={cn("mt-2", inputClass)} value={branchPhone} onChange={(e: ChangeEvent<HTMLInputElement>) => setBranchPhone(e.target.value)} />
                </div>
                <div className="md:col-span-2">
                  <Label htmlFor="branch-address">Branch Address</Label>
                  <Input id="branch-address" className={cn("mt-2", inputClass)} value={branchAddress} onChange={(e: ChangeEvent<HTMLInputElement>) => setBranchAddress(e.target.value)} />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
                <input type="checkbox" className="h-4 w-4 rounded border-input" checked={assignAllStaff} onChange={(e: ChangeEvent<HTMLInputElement>) => setAssignAllStaff(e.target.checked)} />
                Assign all doctors and receptionists to this primary branch
              </label>
            </div>
          )}

          {/* ── STEP 7: Settings ── */}
          {step === 7 && (
            <div className="space-y-5 animate-fade">
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <Label htmlFor="set-currency">Currency</Label>
                  <Input id="set-currency" className={cn("mt-2", inputClass)} value={currency} onChange={(e: ChangeEvent<HTMLInputElement>) => setCurrency(e.target.value)} placeholder="EGP" />
                </div>
                <div>
                  <Label htmlFor="set-timezone">Time Zone</Label>
                  <Input id="set-timezone" className={cn("mt-2", inputClass)} value={timezone} onChange={(e: ChangeEvent<HTMLInputElement>) => setTimezone(e.target.value)} placeholder="Africa/Cairo" />
                </div>
                <div>
                  <Label htmlFor="set-duration">Default Appointment Duration (minutes)</Label>
                  <Input id="set-duration" type="number" min={5} max={240} className={cn("mt-2", inputClass)} value={duration} onChange={(e: ChangeEvent<HTMLInputElement>) => setDuration(e.target.value)} />
                  {fieldError("settings.duration")}
                </div>
                <div>
                  <Label>Visit Payment Workflow</Label>
                  <select className={cn("mt-2", selectClass)} value={paymentWorkflow} onChange={(e: ChangeEvent<HTMLSelectElement>) => setPaymentWorkflow(e.target.value)}>
                    {PAYMENT_WORKFLOWS.map((w) => (
                      <option key={w.value} value={w.value}>{w.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
                <input type="checkbox" className="h-4 w-4 rounded border-input" checked={enableNotifications} onChange={(e: ChangeEvent<HTMLInputElement>) => setEnableNotifications(e.target.checked)} />
                Enable in-app notifications
              </label>

              {/* ✨ Smart Setup: تفضيل الحجز الإلكتروني الصريح من الدكتور — قابل للتعديل */}
              <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
                <input type="checkbox" className="h-4 w-4 rounded border-input" checked={enableOnlineBooking} onChange={(e: ChangeEvent<HTMLInputElement>) => setEnableOnlineBooking(e.target.checked)} />
                {preview?.preferences.enableOnlineBooking !== null && preview?.preferences.enableOnlineBooking !== undefined
                  ? "Enable online booking (doctor explicitly opted in — toggle freely)"
                  : "Enable online booking"}
              </label>

              <div>
                <Label>Working Hours</Label>
                <div className="mt-2 space-y-2">
                  {workingHours.map((h) => (
                    <div key={h.dayOfWeek} className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-muted/30 border border-border/50">
                      <span className="text-sm font-medium w-24">{DAY_NAMES[h.dayOfWeek]}</span>
                      <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded border-input"
                          checked={h.isClosed}
                          onChange={(e: ChangeEvent<HTMLInputElement>) => setWorkingHours((list) => list.map((x) => x.dayOfWeek === h.dayOfWeek ? { ...x, isClosed: e.target.checked } : x))}
                        />
                        Closed
                      </label>
                      {!h.isClosed && (
                        <div className="flex items-center gap-2">
                          <input
                            type="time"
                            className="h-9 rounded-lg border border-input bg-background px-2 text-sm"
                            value={h.startTime}
                            onChange={(e: ChangeEvent<HTMLInputElement>) => setWorkingHours((list) => list.map((x) => x.dayOfWeek === h.dayOfWeek ? { ...x, startTime: e.target.value } : x))}
                          />
                          <span className="text-muted-foreground text-xs">to</span>
                          <input
                            type="time"
                            className="h-9 rounded-lg border border-input bg-background px-2 text-sm"
                            value={h.endTime}
                            onChange={(e: ChangeEvent<HTMLInputElement>) => setWorkingHours((list) => list.map((x) => x.dayOfWeek === h.dayOfWeek ? { ...x, endTime: e.target.value } : x))}
                          />
                        </div>
                      )}
                      {fieldError(`settings.hours.${h.dayOfWeek}`)}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ── STEP 8: Features (Task 2) ── */}
          {step === 8 && (
            <div className="space-y-5 animate-fade">
              <div className="p-4 rounded-xl bg-[#6B9CFF]/5 border border-[#6B9CFF]/20">
                <p className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-[#6B9CFF]" />
                  Initial Feature Selection
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Tick what this clinic should start with. Features left ON simply follow the plan — only deviations are
                  stored as explicit overrides (enabling something the plan doesn&apos;t include, or disabling something it
                  does). Everything stays manageable later from the clinic&apos;s Feature Management page.
                </p>
              </div>

              {FEATURE_CATEGORY_ORDER.map((cat) => {
                const catFeatures = NON_CORE_FEATURES.filter((f) => f.category === cat)
                if (catFeatures.length === 0) return null
                const label = FEATURE_CATEGORIES[cat]
                return (
                  <div key={cat} className="space-y-2">
                    <p className="text-xs font-bold text-foreground uppercase tracking-wider">
                      {label.nameEn}
                      <span className="text-muted-foreground normal-case font-medium" dir="rtl"> — {label.nameAr}</span>
                    </p>
                    {catFeatures.map((f) => (
                      <div key={f.key} className="flex items-start justify-between gap-3 p-3 rounded-xl bg-muted/30 border border-border/50">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-semibold text-foreground">{f.nameEn}</p>
                            <span className="text-xs text-muted-foreground" dir="rtl">{f.nameAr}</span>
                            {f.dependencies.length > 0 && (
                              <span className="font-mono text-[10px] text-muted-foreground/70">
                                depends: {f.dependencies.join(", ")}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">{f.descriptionEn}</p>
                        </div>
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded border-input mt-1 shrink-0"
                          checked={featureSelection[f.key] ?? true}
                          onChange={(e: ChangeEvent<HTMLInputElement>) => setFeatureSelection((prev) => ({ ...prev, [f.key]: e.target.checked }))}
                        />
                      </div>
                    ))}
                  </div>
                )
              })}

              <div className="p-4 rounded-xl bg-[#A78BFA]/5 border border-[#A78BFA]/20">
                <p className="text-xs font-semibold text-[#A78BFA] flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5" /> Always on — mandatory platform capabilities
                </p>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {CORE_FEATURES.map((f) => (
                    <span key={f.key} className="text-[11px] px-2 py-1 rounded-md bg-background border border-border/50 text-muted-foreground">
                      {f.nameEn}
                    </span>
                  ))}
                </div>
                <p className="text-[11px] text-muted-foreground mt-2">
                  A feature stays off if any of its dependencies is off — the server enforces dependency closure automatically.
                </p>
              </div>
            </div>
          )}

          {/* ── STEP 9: Review ── */}
          {step === 9 && (
            <div className="space-y-5 animate-fade">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="p-4 rounded-xl bg-muted/30 border border-border/50">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Clinic</p>
                  <p className="text-sm font-semibold text-foreground">{name}</p>
                  {nameAr && <p className="text-sm text-muted-foreground" dir="rtl">{nameAr}</p>}
                  <p className="text-xs text-muted-foreground mt-1">Slug: <span className="font-mono">{slug || slugHint || "auto"}</span></p>
                  {(phone || email) && <p className="text-xs text-muted-foreground">{[phone, email].filter(Boolean).join(" • ")}</p>}
                  {logoUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logoUrl} alt="logo" className="h-10 w-10 rounded-lg object-cover border border-border/50 mt-2" />
                  )}
                </div>
                <div className="p-4 rounded-xl bg-muted/30 border border-border/50">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Plan</p>
                  <p className="text-sm font-semibold text-foreground">{selectedPlan?.name || "—"}</p>
                  <p className="text-xs text-muted-foreground">
                    {startWithTrial ? "7-day free trial" : `${billingCycle === "YEARLY" ? "Yearly" : "Monthly"} billing`}
                    {selectedPlan ? ` • ${selectedPlan.monthlyPrice} EGP/mo` : ""}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-muted/30 border border-border/50">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Administrator</p>
                  <p className="text-sm font-semibold text-foreground">{admin.fullName}</p>
                  <p className="text-xs text-muted-foreground">{admin.email}</p>
                </div>
                <div className="p-4 rounded-xl bg-muted/30 border border-border/50">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Staff</p>
                  <p className="text-xs text-muted-foreground flex items-center gap-1"><Stethoscope className="h-3 w-3" /> {doctors.length} doctor(s)</p>
                  <p className="text-xs text-muted-foreground flex items-center gap-1"><Users className="h-3 w-3" /> {receptionists.length} receptionist(s)</p>
                </div>
                <div className="p-4 rounded-xl bg-muted/30 border border-border/50">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Primary Branch</p>
                  <p className="text-sm font-semibold text-foreground">{branchName} <span className="font-mono text-xs text-muted-foreground">({branchCode})</span></p>
                  {(branchCity || branchAddress) && <p className="text-xs text-muted-foreground">{[branchAddress, branchCity].filter(Boolean).join(", ")}</p>}
                </div>
                <div className="p-4 rounded-xl bg-muted/30 border border-border/50">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Settings</p>
                  <p className="text-xs text-muted-foreground">
                    {currency} • {timezone} • {duration} min • {PAYMENT_WORKFLOWS.find((w) => w.value === paymentWorkflow)?.label}
                  </p>
                </div>
                {/* ✨ TASK 2 (Part 4): ملخص الميزات في الـ Review */}
                <div className="p-4 rounded-xl bg-muted/30 border border-border/50 md:col-span-2">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Features</p>
                  <p className="text-xs text-muted-foreground">
                    {Object.values(featureSelection).filter(Boolean).length}/{NON_CORE_FEATURES.length} feature(s) selected —
                    deviations from the plan defaults are stored as explicit overrides (visible in Feature Management).
                  </p>
                </div>

                {/* ── ✨ Smart Setup: ملخص الاستيراد قبل التأكيد النهائي ── */}
                {onboardingImport && preview && (
                  <div className="p-4 rounded-xl bg-[#6B9CFF]/5 border border-[#6B9CFF]/20 md:col-span-2 space-y-3">
                    <p className="text-xs font-semibold text-[#6B9CFF] uppercase tracking-wider flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5" /> Imported from Dr. {onboardingImport.doctorName}&apos;s onboarding
                    </p>
                    <div className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
                      <p>
                        <span className="font-semibold text-foreground">Working hours:</span>{" "}
                        {preview.workingHours.source === "ONBOARDING"
                          ? `from the submission (${preview.workingHours.days.filter((d) => !d.isClosed).length} open day(s))`
                          : "not provided — standard week kept (editable in Settings)"}
                      </p>
                      <p>
                        <span className="font-semibold text-foreground">Preferences:</span>{" "}
                        {preview.preferences.paymentWorkflow
                          ? preview.preferences.paymentWorkflow.replaceAll("_", " ").toLowerCase()
                          : "payment workflow not specified"}{" "}
                        • {preview.preferences.defaultAppointmentDuration ?? "no"} duration
                        {preview.preferences.enableOnlineBooking === null ? " • online booking unanswered" : ""}
                      </p>
                    </div>

                    {preview.services.source === "ONBOARDING" && (
                      <div className="space-y-2">
                        {preview.services.importable.length > 0 && (
                          <label className="flex items-start gap-2 text-xs text-muted-foreground cursor-pointer">
                            <input
                              type="checkbox"
                              className="h-4 w-4 rounded border-input mt-0.5"
                              checked={importServices}
                              onChange={(e: ChangeEvent<HTMLInputElement>) => setImportServices(e.target.checked)}
                            />
                            <span>
                              Create <span className="font-semibold text-foreground">{preview.services.importable.length} service(s) &amp; prices</span> from the
                              submission ({preview.services.importable.map((s) => `${s.name} — ${s.price}`).slice(0, 4).join(", ")}
                              {preview.services.importable.length > 4 ? ` +${preview.services.importable.length - 4} more` : ""}) into the visit types and services catalogs.
                            </span>
                          </label>
                        )}
                        {preview.services.skipped.length > 0 && (
                          <p className="text-xs text-[#F4B860]">
                            {preview.services.skipped.length} listed item(s) skipped — no numeric price was given (e.g. &quot;upon request&quot;). They stay in the
                            onboarding record for you to handle manually.
                          </p>
                        )}
                      </div>
                    )}

                    {preview.unmapped.length > 0 && (
                      <details className="text-xs text-muted-foreground">
                        <summary className="cursor-pointer font-semibold text-foreground">
                          {preview.unmapped.length} answered field(s) have no matching Nexora setting — kept in the onboarding record only
                        </summary>
                        <div className="mt-2 space-y-1 ps-4">
                          {preview.unmapped.map((u, i) => (
                            <p key={i}>• {IMPORT_SECTION_LABELS[u.section]} › {u.label}: <span className="italic">{u.value.slice(0, 120)}{u.value.length > 120 ? "…" : ""}</span></p>
                          ))}
                        </div>
                      </details>
                    )}
                  </div>
                )}
              </div>

              <p className="text-xs text-muted-foreground">
                ✨ All accounts are created immediately with the initial passwords you set — no invitation emails are sent.
                After creation, a success screen shows every email/password with copy buttons (displayed once, never stored in the browser).
                Nothing is created until you press the button below — everything goes in one safe transaction.
              </p>

              {submitError && (
                <div className="p-3 rounded-xl bg-red-500/5 border border-red-500/20 text-sm text-red-600">{submitError}</div>
              )}
            </div>
          )}

          {/* ── Navigation ── */}
          <div className="flex items-center justify-between pt-2 border-t border-border/50">
            <Button variant="outline" onClick={goBack} disabled={step === 1 || isPending} className="rounded-xl">
              <ChevronLeft className="h-4 w-4 mr-1" /> Back
            </Button>

            {step < 9 ? (
              <Button onClick={goNext} className="rounded-xl">
                Next <ChevronRight className="h-4 w-4 ml-1" />
              </Button>
            ) : (
              <Button
                onClick={handleSubmit}
                disabled={isPending || plans.length === 0 || !planId}
                className="rounded-xl bg-[#6BCB77] hover:bg-[#6BCB77]/90 text-white gap-2"
              >
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {/* ✨ Smart Setup: نص التحميل بيعكس العملية الفعلية (Setup Clinic) */}
                {isPending ? (onboardingImport ? "Setting up clinic..." : "Creating...") : onboardingImport ? "Confirm Setup Clinic" : "Create Clinic & Set Up Accounts"}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}