"use client"

// src/app/onboard/[token]/onboarding-wizard.tsx
//
// Public multi-step Doctor Onboarding wizard.
// Product rules baked in:
//   - Every step is skippable and every field optional.
//   - Free backward/forward navigation between visited steps.
//   - Server-side Save & Resume: explicit "Save Draft" + debounced autosave.
//   - Submitting works for complete AND incomplete forms — empty stays empty.
//   - No account, clinic, subscription, or email is created here.

import { useState, useEffect, useRef, useCallback, useMemo } from "react"
import { motion, AnimatePresence } from "framer-motion"
import {
  Building2, User, Palette, Clock, Wallet, Users, Settings2, CheckCircle2,
  ChevronLeft, ChevronRight, Loader2, Save, ShieldCheck, Globe, Image as ImageIcon,
  Trash2, Lock, AlertTriangle,
} from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import type { OnboardingDraft } from "@/lib/validations/onboarding"
import { saveOnboardingDraft, submitOnboarding, uploadOnboardingLogo } from "@/lib/actions/onboarding-public"
import { getCompletionPercent, getMissingSections, getSectionLabel, getSectionLabelAr, isSectionFilled, type OnboardingSection } from "@/lib/onboarding/completion"
import { t, isRTL, type Lang } from "./wizard-localization"
import {
  TextField, TextAreaField, SwitchRow, ColorField, DayRow, ServiceRow, StaffRow, AddRowButton, OptionalBadge,
} from "./wizard-fields"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"

/* ───────── Step config ───────── */

const STEPS = [
  { key: "clinic", icon: Building2 },
  { key: "doctor", icon: User },
  { key: "branding", icon: Palette },
  { key: "workingHours", icon: Clock },
  { key: "services", icon: Wallet },
  { key: "staff", icon: Users },
  { key: "preferences", icon: Settings2 },
  { key: "review", icon: CheckCircle2 },
] as const

type StepKey = (typeof STEPS)[number]["key"]

/* ───────── Per-step accent identity ─────────
   Each step carries its own color (header chip, side rail, progress bar,
   continue button, ambient glow) so the deeper you go the fresher the flow
   feels — the late steps are no longer "more of the same". */
const ACCENTS: Record<StepKey, { from: string; to: string }> = {
  clinic: { from: "#5BC0BE", to: "#2E9D9A" },       // teal
  doctor: { from: "#6B9CFF", to: "#4F7FE8" },       // blue
  branding: { from: "#A78BFA", to: "#7C5CE8" },     // violet
  workingHours: { from: "#F4B860", to: "#E08E2B" }, // amber
  services: { from: "#34D399", to: "#0EA365" },     // emerald
  staff: { from: "#818CF8", to: "#5B63E0" },        // indigo
  preferences: { from: "#FB7185", to: "#E4536B" },  // rose
  review: { from: "#5BC0BE", to: "#6B9CFF" },       // brand
}

type Accent = { from: string; to: string }

const gradientOf = (a: Accent) => `linear-gradient(135deg, ${a.from}, ${a.to})`

interface Props {
  token: string
  doctorName: string
  initialDraft: OnboardingDraft | null
  initialStep: number
  initialMaxStep: number
  expiresAt: string
}

interface SubmitResult {
  requestId: string
  status: "SUBMITTED" | "SUBMITTED_INCOMPLETE"
  completionPercent: number
  missingSections: string[]
}

const fadeSlide = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -10 },
  transition: { duration: 0.22, ease: [0.25, 0.1, 0.25, 1] as const },
}

/* ───────── Neutral helpers (never invent values) ───────── */

function emptyService() {
  return { name: "", category: "", price: "", description: "" }
}
function emptyStaffMember() {
  return { role: "", count: "", name: "", notes: "" }
}
function neutralWeek() {
  // All days start CLOSED with empty times — the doctor actively opens the
  // days they work. Nothing about their schedule is assumed.
  return Array.from({ length: 7 }, (_, dayOfWeek) => ({
    dayOfWeek,
    startTime: "",
    endTime: "",
    isClosed: true,
  }))
}

export function OnboardingWizard({ token, doctorName, initialDraft, initialStep, initialMaxStep, expiresAt }: Props) {
  const [lang, setLang] = useState<Lang>("ar")
  const rtl = isRTL(lang)

  const [step, setStep] = useState(Math.min(Math.max(initialStep, 0), STEPS.length - 1))
  const maxVisited = useRef(Math.max(initialMaxStep, Math.min(initialStep, STEPS.length - 1)))
  const [draft, setDraft] = useState<OnboardingDraft>(() => initialDraft ?? {})
  const [saving, setSaving] = useState(false)
  const [savedAt, setSavedAt] = useState<string>("")
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<SubmitResult | null>(null)
  const [error, setError] = useState("")
  const [uploadingLogo, setUploadingLogo] = useState(false)

  const dirtyRef = useRef(false)
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const completion = useMemo(() => getCompletionPercent(draft), [draft])
  const missing = useMemo(() => getMissingSections(draft), [draft])

  /* ───────── Draft mutators ───────── */

  const updateSection = useCallback((key: StepKey, patch: Record<string, unknown>) => {
    setDraft((prev) => {
      const current = (prev as Record<string, unknown>)[key] as Record<string, unknown> | null | undefined
      dirtyRef.current = true
      return { ...prev, [key]: { ...(current || {}), ...patch } } as OnboardingDraft
    })
  }, [])

  const clearSection = useCallback((key: StepKey) => {
    setDraft((prev) => {
      const next = { ...prev } as Record<string, unknown>
      next[key] = null
      dirtyRef.current = true
      return next as OnboardingDraft
    })
  }, [])

  /* ───────── Persistence (server-side Save & Resume) ───────── */

  const persist = useCallback(
    async (silent: boolean, overrideStep?: number) => {
      const stepToSave = overrideStep ?? step
      setSaving(true)
      try {
        const res = await saveOnboardingDraft({ token, draft, currentStep: stepToSave })
        dirtyRef.current = false
        if (res.success) {
          setSavedAt(new Date().toLocaleTimeString(lang === "ar" ? "ar-EG" : "en-US", { hour: "2-digit", minute: "2-digit" }))
          if (!silent) toast.success(t("saved", lang))
        } else if (!silent) {
          toast.error(res.error || t("err_save", lang))
        }
      } catch {
        if (!silent) toast.error(t("err_save", lang))
      } finally {
        setSaving(false)
      }
    },
    [token, draft, step, lang]
  )

  // Debounced autosave — only when there are unsaved changes
  useEffect(() => {
    if (!dirtyRef.current) return
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current)
    autosaveTimer.current = setTimeout(() => {
      if (dirtyRef.current) persist(true)
    }, 3000)
    return () => {
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current)
    }
  }, [draft, persist])

  const gotoStep = async (target: number) => {
    const clamped = Math.min(Math.max(target, 0), STEPS.length - 1)
    if (dirtyRef.current) await persist(true, step)
    maxVisited.current = Math.max(maxVisited.current, clamped)
    setStep(clamped)
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  const skipStep = async () => {
    const key = STEPS[step].key
    if (key !== "review") {
      clearSection(key)
      // give React a tick so persist sends the cleared draft
      await new Promise((r) => setTimeout(r, 30))
    }
    await gotoStep(step + 1)
    if (key !== "review") toast.success(lang === "ar" ? "تم تخطي الخطوة — تقدر ترجع ليها في أي وقت" : "Step skipped — you can come back anytime")
  }

  /* ───────── Submit (complete OR incomplete) ───────── */

  const handleSubmit = async () => {
    if (submitting) return
    setSubmitting(true)
    setError("")
    try {
      const res = await submitOnboarding({ token, draft })
      if (res.success && res.data) {
        setResult(res.data)
        window.scrollTo({ top: 0 })
      } else {
        setError(res.error || t("err_submit", lang))
      }
    } catch {
      setError(t("err_submit", lang))
    } finally {
      setSubmitting(false)
    }
  }

  /* ───────── Logo upload ───────── */

  const handleLogoUpload = async (file: File) => {
    setUploadingLogo(true)
    try {
      const fd = new FormData()
      fd.append("file", file)
      const res = await uploadOnboardingLogo(token, fd)
      if (res.success && res.data) {
        updateSection("branding", { logoUrl: res.data.url })
        toast.success(lang === "ar" ? "تم رفع اللوجو" : "Logo uploaded")
      } else {
        toast.error(res.error || t("err_logo", lang))
      }
    } catch {
      toast.error(t("err_logo", lang))
    } finally {
      setUploadingLogo(false)
    }
  }

  /* ───────── Derived state per step ───────── */

  const clinic = (draft.clinic || {}) as Record<string, string>
  const doctor = (draft.doctor || {}) as Record<string, string>
  const branding = (draft.branding || {}) as Record<string, string>
  const hours = (draft.workingHours || {}) as { days?: { dayOfWeek: number; startTime: string; endTime: string; isClosed: boolean }[] | null; breakTime?: string; holidays?: string; notes?: string }
  const week = hours.days && hours.days.length === 7 ? hours.days : neutralWeek()
  const services = (draft.services || {}) as { items?: { name: string; category: string; price: string; description: string }[] | null; notes?: string }
  const serviceItems = services.items ?? []
  const staff = (draft.staff || {}) as { expectedTeamSize?: string; members?: { role: string; count: string; name: string; notes: string }[] | null; notes?: string }
  const staffMembers = staff.members ?? []
  const prefs = (draft.preferences || {}) as Record<string, string | boolean | null>

  // Ambient identity of the current step
  const accent = ACCENTS[STEPS[step].key]

  /* ═════════ SUCCESS SCREEN ═════════ */

  if (result) {
    const partial = result.status === "SUBMITTED_INCOMPLETE"
    return (
      <div dir={rtl ? "rtl" : "ltr"} className="max-w-xl mx-auto px-5 py-10">
        <WizardShell lang={lang} setLang={setLang} hideProgress>
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="py-6">
            <div
              className="bg-white rounded-[28px] border border-slate-100 px-6 sm:px-10 py-10 text-center space-y-6"
              style={{ boxShadow: "0 20px 60px rgba(15,23,42,.06)" }}
            >
              {/* The real Nexora logo — same asset used across the product */}
              <div className="flex items-center justify-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/dashboard-logo.png" alt="Nexora" className="h-12 w-12 object-contain" />
                <span className="text-lg font-extrabold tracking-tight text-slate-900">Nexora</span>
              </div>

              <div className="flex justify-center">
                <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-100 flex items-center justify-center">
                  <CheckCircle2 className="w-9 h-9 text-emerald-600" strokeWidth={1.5} />
                </div>
              </div>

              <div className="space-y-3">
                <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 leading-snug">{t("done", lang)}</h2>
                <p className="text-sm sm:text-[15px] text-slate-500 leading-relaxed max-w-lg mx-auto">
                  {partial ? t("donePartial", lang) : t("doneFull", lang)}
                </p>
              </div>

              <div className="inline-flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t("refLabel", lang)}</span>
                <span className="font-mono text-sm font-bold text-slate-700" dir="ltr">
                  #{result.requestId.slice(-8).toUpperCase()}
                </span>
              </div>

              <div className="text-start bg-slate-50/60 p-5 sm:p-6 rounded-2xl border border-slate-100 space-y-3.5">
                <p className="text-sm font-bold text-slate-800">{t("whatsNext", lang)}</p>
                {[t("next1", lang), t("next2", lang), t("next3", lang)].map((line, i) => (
                  <div key={i} className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-[#5BC0BE]/10 text-[#2E9D9A] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">{i + 1}</span>
                    <p className="text-sm text-slate-600 leading-relaxed">{line}</p>
                  </div>
                ))}
              </div>

              <p className="text-xs text-slate-400 leading-relaxed">{t("closeNote", lang)}</p>
            </div>
          </motion.div>
        </WizardShell>
      </div>
    )
  }

  /* ═════════ MAIN WIZARD ═════════ */

  const BackChevron = rtl ? ChevronRight : ChevronLeft

  return (
    <div dir={rtl ? "rtl" : "ltr"} className="max-w-[1200px] mx-auto px-4 lg:px-8 py-8 overflow-x-hidden">
      <WizardShell lang={lang} setLang={setLang} doctorName={doctorName}>
        <div className="flex flex-col lg:flex-row gap-7">
          {/* Side rail */}
          <aside className="w-full lg:w-[280px] lg:shrink-0 space-y-4">
            <div className="bg-white rounded-[24px] p-5 border border-slate-100" style={{ boxShadow: "0 8px 30px rgba(15,23,42,.05)" }}>
              <p className="text-[10px] font-bold uppercase tracking-widest mb-3" style={{ color: accent.to }}>{t("step", lang)} {step + 1} {t("of", lang)} {STEPS.length}</p>
              <div className="space-y-1">
                {STEPS.map((s, i) => {
                  const filled = s.key !== "review" && isSectionFilled(draft, s.key as OnboardingSection)
                  const Icon = s.icon
                  return (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => i <= maxVisited.current && gotoStep(i)}
                      disabled={i > maxVisited.current}
                      style={i === step ? { background: `linear-gradient(to right, ${ACCENTS[s.key].from}1A, ${ACCENTS[s.key].to}1A)`, color: ACCENTS[s.key].to } : undefined}
                      className={cn(
                        "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-start transition-all",
                        i === step ? "font-extrabold" : i <= maxVisited.current ? "hover:bg-slate-50 text-slate-600" : "text-slate-300 cursor-default"
                      )}
                    >
                      <span
                        style={i === step ? { background: gradientOf(ACCENTS[s.key]) } : undefined}
                        className={cn(
                          "w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-white",
                          i === step ? "" : filled ? "bg-emerald-50 text-emerald-600" : "bg-slate-100 text-slate-400"
                        )}
                      >
                        {filled && i !== step ? <CheckCircle2 className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                      </span>
                      <span className="text-xs font-bold flex-1 truncate">{lang === "ar" ? getSectionLabelAr(s.key as OnboardingSection) : getSectionLabel(s.key as OnboardingSection)}</span>
                    </button>
                  )
                })}
              </div>
              <div className="mt-4 pt-4 border-t border-slate-100">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t("completionSoFar", lang)}</span>
                  <span className="text-xs font-extrabold text-[#2563eb]">{completion}%</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                  <motion.div className="h-full rounded-full" style={{ background: gradientOf(accent) }} initial={false} animate={{ width: `${completion}%` }} transition={{ duration: 0.4 }} />
                </div>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-100 flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4.5 h-4.5 text-emerald-600" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Lock className="w-3 h-3" /> {t("secureNote", lang)}
                </p>
                <p className="text-[11px] text-slate-500 leading-relaxed mt-1">{t("privacyNote", lang)}</p>
                <p className="text-[10px] text-slate-400 mt-1.5">
                  {lang === "ar" ? "صالح حتى" : "Valid until"}{" "}
                  {new Date(expiresAt).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US", { month: "short", day: "numeric", year: "numeric" })}
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Save className={cn("w-4 h-4", saving ? "animate-pulse text-[#6B9CFF]" : "text-slate-400")} />
                <span className="text-xs font-semibold text-slate-500">
                  {saving ? t("saving", lang) : savedAt ? `${t("saved", lang)} ${savedAt}` : "—"}
                </span>
              </div>
              <Button type="button" variant="outline" size="sm" className="h-8 text-xs" disabled={saving || submitting} onClick={() => persist(false)}>
                {t("saveDraft", lang)}
              </Button>
            </div>
          </aside>

          {/* Main card */}
          <div className="flex-1 min-w-0">
            <div className="bg-white rounded-[30px] p-6 lg:p-9 relative overflow-hidden" style={{ boxShadow: "0 20px 60px rgba(15,23,42,.06)" }}>
              {/* Ambient per-step tint — every step breathes its own color */}
              <div aria-hidden className="pointer-events-none absolute -top-28 -right-28 w-80 h-80 rounded-full blur-3xl" style={{ background: `${accent.from}14` }} />
              <AnimatePresence>
                {error && (
                  <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
                    className="bg-red-50 border border-red-200 text-red-700 text-sm p-4 rounded-2xl mb-6 flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                    <p>{error}</p>
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence mode="wait">
                {/* ── STEP: Clinic ── */}
                {step === 0 && (
                  <motion.div key="s0" {...fadeSlide}>
                    <StepHeader icon={Building2} accent={ACCENTS.clinic} title={t("s_clinic", lang)} subtitle={t("s_clinic_desc", lang)} />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-7">
                      <TextField lang={lang} id="f_clinicName" value={clinic.name || ""} onChange={(v) => updateSection("clinic", { name: v })} placeholder={lang === "ar" ? "مثال: عيادة د. أحمد لطب الأسنان" : "e.g., Dr. Ahmed Dental Clinic"} />
                      <TextField lang={lang} id="f_specialty" value={clinic.specialty || ""} onChange={(v) => updateSection("clinic", { specialty: v })} placeholder={lang === "ar" ? "أسنان، جلدية، أطفال..." : "Dental, Dermatology..."} />
                      <TextField lang={lang} id="f_phone" value={clinic.phone || ""} onChange={(v) => updateSection("clinic", { phone: v })} dir="ltr" placeholder="+20 10 1234 5678" />
                      <TextField lang={lang} id="f_whatsapp" value={clinic.whatsapp || ""} onChange={(v) => updateSection("clinic", { whatsapp: v })} dir="ltr" placeholder="+20 10 1234 5678" />
                      <TextField lang={lang} id="f_email" value={clinic.email || ""} onChange={(v) => updateSection("clinic", { email: v })} dir="ltr" type="email" placeholder="clinic@example.com" />
                      <TextField lang={lang} id="f_city" value={clinic.city || ""} onChange={(v) => updateSection("clinic", { city: v })} placeholder={lang === "ar" ? "القاهرة" : "Cairo"} />
                      <TextField lang={lang} id="f_website" value={clinic.website || ""} onChange={(v) => updateSection("clinic", { website: v })} dir="ltr" placeholder="https://..." />
                      <TextField lang={lang} id="f_locationUrl" value={clinic.locationUrl || ""} onChange={(v) => updateSection("clinic", { locationUrl: v })} dir="ltr" placeholder="https://maps.google.com/..." />
                      <div className="md:col-span-2">
                        <TextAreaField lang={lang} id="f_address" value={clinic.address || ""} onChange={(v) => updateSection("clinic", { address: v })} rows={2} placeholder={lang === "ar" ? "الشارع والحي وعلامة مميزة" : "Street, district, landmark"} />
                      </div>
                      <TextField lang={lang} id="f_taxNumber" value={clinic.taxNumber || ""} onChange={(v) => updateSection("clinic", { taxNumber: v })} dir="ltr" />
                      <div className="md:col-span-2">
                        <TextAreaField lang={lang} id="f_additionalNotes" value={clinic.additionalNotes || ""} onChange={(v) => updateSection("clinic", { additionalNotes: v })} rows={3} placeholder={lang === "ar" ? "أي حابة تشرحها لفريق Nexora" : "Anything you want the Nexora team to know"} />
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* ── STEP: Doctor ── */}
                {step === 1 && (
                  <motion.div key="s1" {...fadeSlide}>
                    <StepHeader icon={User} accent={ACCENTS.doctor} title={t("s_doctor", lang)} subtitle={t("s_doctor_desc", lang)} />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-7">
                      <TextField lang={lang} id="f_doctorName" value={doctor.name || ""} onChange={(v) => updateSection("doctor", { name: v })} placeholder={lang === "ar" ? "د. أحمد محمد" : "Dr. Ahmed Mohamed"} />
                      <TextField lang={lang} id="f_specialty" value={doctor.specialty || ""} onChange={(v) => updateSection("doctor", { specialty: v })} />
                      <TextField lang={lang} id="f_degree" value={doctor.degree || ""} onChange={(v) => updateSection("doctor", { degree: v })} placeholder={lang === "ar" ? "بكالوريوس طب وجراحة، ماجستير..." : "MBBCh, MSc..."} />
                      <TextField lang={lang} id="f_years" value={doctor.yearsOfExperience || ""} onChange={(v) => updateSection("doctor", { yearsOfExperience: v })} dir="ltr" />
                      <TextField lang={lang} id="f_phone" value={doctor.phone || ""} onChange={(v) => updateSection("doctor", { phone: v })} dir="ltr" />
                      <TextField lang={lang} id="f_email" value={doctor.email || ""} onChange={(v) => updateSection("doctor", { email: v })} dir="ltr" type="email" />
                      <div className="md:col-span-2">
                        <TextAreaField lang={lang} id="f_bio" value={doctor.bio || ""} onChange={(v) => updateSection("doctor", { bio: v })} rows={4} placeholder={lang === "ar" ? "نبذة قصيرة تظهر للمرضى في صفحة العيادة" : "A short bio shown to patients on your clinic page"} />
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* ── STEP: Branding ── */}
                {step === 2 && (
                  <motion.div key="s2" {...fadeSlide}>
                    <StepHeader icon={Palette} accent={ACCENTS.branding} title={t("s_branding", lang)} subtitle={t("s_branding_desc", lang)} />
                    <div className="space-y-5 mt-7">
                      <div>
                        <div className="flex items-center gap-2 mb-1.5">
                          <Label className="text-[13px] font-semibold text-slate-700">{t("f_logo", lang)}</Label>
                          <OptionalBadge lang={lang} />
                        </div>
                        <div className="flex flex-wrap items-center gap-4 p-4 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/50">
                          {branding.logoUrl ? (
                            <div className="flex items-center gap-3">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={branding.logoUrl} alt="logo" className="w-16 h-16 rounded-2xl object-cover border bg-white" />
                              <Button type="button" variant="ghost" size="sm" className="text-[#EF6B6B]" onClick={() => updateSection("branding", { logoUrl: "" })}>
                                <Trash2 className="w-4 h-4 mr-1" /> {t("removeLogo", lang)}
                              </Button>
                            </div>
                          ) : (
                            <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 flex items-center justify-center">
                              {uploadingLogo ? <Loader2 className="w-6 h-6 animate-spin text-[#6B9CFF]" /> : <ImageIcon className="w-6 h-6 text-slate-300" />}
                            </div>
                          )}
                          <label className="cursor-pointer">
                            <span className="inline-flex items-center gap-2 px-4 h-10 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-600 hover:border-[#6B9CFF] hover:text-[#6B9CFF] transition-all">
                              {t("uploadLogo", lang)}
                            </span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0]
                                if (f) handleLogoUpload(f)
                                e.target.value = ""
                              }}
                            />
                          </label>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <ColorField lang={lang} id="f_primaryColor" label={t("f_primaryColor", lang)} value={branding.primaryColor || ""} onChange={(v) => updateSection("branding", { primaryColor: v })} />
                        <ColorField lang={lang} id="f_secondaryColor" label={t("f_secondaryColor", lang)} value={branding.secondaryColor || ""} onChange={(v) => updateSection("branding", { secondaryColor: v })} />
                      </div>
                      <TextAreaField lang={lang} id="f_style" value={branding.stylePreference || ""} onChange={(v) => updateSection("branding", { stylePreference: v })} rows={2} placeholder={lang === "ar" ? "مثال: أحب الشكل البسيط والأزرق الفاتح" : "e.g., minimal style, light blue tones"} />
                    </div>
                  </motion.div>
                )}

                {/* ── STEP: Working hours ── */}
                {step === 3 && (
                  <motion.div key="s3" {...fadeSlide}>
                    <StepHeader icon={Clock} accent={ACCENTS.workingHours} title={t("s_hours", lang)} subtitle={t("s_hours_desc", lang)} />
                    <div className="space-y-3 mt-7">
                      {week.map((day) => (
                        <DayRow
                          key={day.dayOfWeek}
                          lang={lang}
                          dayIndex={day.dayOfWeek}
                          isClosed={day.isClosed}
                          startTime={day.startTime}
                          endTime={day.endTime}
                          onToggle={(closed) => {
                            const next = week.map((d) => (d.dayOfWeek === day.dayOfWeek ? { ...d, isClosed: closed } : d))
                            updateSection("workingHours", { days: next })
                          }}
                          onTimeChange={(field, v) => {
                            const next = week.map((d) => (d.dayOfWeek === day.dayOfWeek ? { ...d, [field]: v } : d))
                            updateSection("workingHours", { days: next })
                          }}
                        />
                      ))}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                        <TextField lang={lang} id="f_breaks" value={hours.breakTime || ""} onChange={(v) => updateSection("workingHours", { breakTime: v })} placeholder={lang === "ar" ? "مثال: استراحة 2 — 3 ظهراً" : "e.g., break from 2pm to 3pm"} />
                        <TextField lang={lang} id="f_holidays" value={hours.holidays || ""} onChange={(v) => updateSection("workingHours", { holidays: v })} placeholder={lang === "ar" ? "مثال: الجمعة والعطل الرسمية" : "e.g., Fridays and public holidays"} />
                      </div>
                      <TextAreaField lang={lang} id="f_additionalNotes" value={hours.notes || ""} onChange={(v) => updateSection("workingHours", { notes: v })} rows={2} />
                    </div>
                  </motion.div>
                )}

                {/* ── STEP: Services ── */}
                {step === 4 && (
                  <motion.div key="s4" {...fadeSlide}>
                    <StepHeader icon={Wallet} accent={ACCENTS.services} title={t("s_services", lang)} subtitle={t("s_services_desc", lang)} />
                    <div className="space-y-3 mt-7">
                      {serviceItems.map((item, i) => (
                        <ServiceRow
                          key={i}
                          lang={lang}
                          index={i}
                          item={item}
                          onChange={(field, v) => {
                            const next = serviceItems.map((s, idx) => (idx === i ? { ...s, [field]: v } : s))
                            updateSection("services", { items: next })
                          }}
                          onRemove={() => {
                            const next = serviceItems.filter((_, idx) => idx !== i)
                            updateSection("services", { items: next })
                          }}
                        />
                      ))}
                      <AddRowButton label={t("addService", lang)} onClick={() => updateSection("services", { items: [...serviceItems, emptyService()] })} />
                      <TextAreaField lang={lang} id="f_additionalNotes" value={services.notes || ""} onChange={(v) => updateSection("services", { notes: v })} rows={2} />
                    </div>
                  </motion.div>
                )}

                {/* ── STEP: Staff ── */}
                {step === 5 && (
                  <motion.div key="s5" {...fadeSlide}>
                    <StepHeader icon={Users} accent={ACCENTS.staff} title={t("s_staff", lang)} subtitle={t("s_staff_desc", lang)} />
                    <div className="space-y-4 mt-7">
                      <TextField lang={lang} id="f_teamSize" value={staff.expectedTeamSize || ""} onChange={(v) => updateSection("staff", { expectedTeamSize: v })} dir="ltr" placeholder={lang === "ar" ? "مثال: 4" : "e.g., 4"} />
                      {staffMembers.map((item, i) => (
                        <StaffRow
                          key={i}
                          lang={lang}
                          index={i}
                          item={item}
                          onChange={(field, v) => {
                            const next = staffMembers.map((s, idx) => (idx === i ? { ...s, [field]: v } : s))
                            updateSection("staff", { members: next })
                          }}
                          onRemove={() => {
                            const next = staffMembers.filter((_, idx) => idx !== i)
                            updateSection("staff", { members: next })
                          }}
                        />
                      ))}
                      <AddRowButton label={t("addStaff", lang)} onClick={() => updateSection("staff", { members: [...staffMembers, emptyStaffMember()] })} />
                      <TextAreaField lang={lang} id="f_additionalNotes" value={staff.notes || ""} onChange={(v) => updateSection("staff", { notes: v })} rows={2} />
                    </div>
                  </motion.div>
                )}

                {/* ── STEP: Preferences ── */}
                {step === 6 && (
                  <motion.div key="s6" {...fadeSlide}>
                    <StepHeader icon={Settings2} accent={ACCENTS.preferences} title={t("s_prefs", lang)} subtitle={t("s_prefs_desc", lang)} />
                    <div className="space-y-4 mt-7">
                      <div className="p-4 rounded-2xl bg-white border border-slate-100">
                        <div className="flex items-center gap-2 mb-1.5">
                          <Label className="text-[13px] font-semibold text-slate-700">{t("f_payment", lang)}</Label>
                          <OptionalBadge lang={lang} />
                        </div>
                        <select
                          value={(prefs.paymentWorkflow as string) || ""}
                          onChange={(e) => updateSection("preferences", { paymentWorkflow: e.target.value || null })}
                          className="h-11 w-full rounded-[14px] border border-slate-200 bg-white px-3 text-sm focus:outline-none focus:border-[#6B9CFF]"
                        >
                          <option value="">{t("noPreference", lang)}</option>
                          <option value="PAY_BEFORE_VISIT">{t("pay_before", lang)}</option>
                          <option value="PAY_AFTER_VISIT">{t("pay_after", lang)}</option>
                          <option value="SPLIT_PAYMENT">{t("pay_split", lang)}</option>
                        </select>
                      </div>
                      <SwitchRow lang={lang} id="f_onlineBooking" label={t("f_onlineBooking", lang)} checked={prefs.enableOnlineBooking as boolean | null} onChange={(v) => updateSection("preferences", { enableOnlineBooking: v })} />
                      <SwitchRow lang={lang} id="f_waitingRoom" label={t("f_waitingRoom", lang)} checked={prefs.waitingRoomDisplay as boolean | null} onChange={(v) => updateSection("preferences", { waitingRoomDisplay: v })} />
                      <SwitchRow lang={lang} id="f_queue" label={t("f_queue", lang)} checked={prefs.queueManagement as boolean | null} onChange={(v) => updateSection("preferences", { queueManagement: v })} />
                      <TextField lang={lang} id="f_duration" value={(prefs.defaultAppointmentDuration as string) || ""} onChange={(v) => updateSection("preferences", { defaultAppointmentDuration: v })} dir="ltr" placeholder="30" />
                      <TextAreaField lang={lang} id="f_registration" value={(prefs.patientRegistration as string) || ""} onChange={(v) => updateSection("preferences", { patientRegistration: v })} rows={2} />
                      <TextAreaField lang={lang} id="f_otherPrefs" value={(prefs.otherPreferences as string) || ""} onChange={(v) => updateSection("preferences", { otherPreferences: v })} rows={3} />
                    </div>
                  </motion.div>
                )}

                {/* ── STEP: Review ── */}
                {step === 7 && (
                  <motion.div key="s7" {...fadeSlide}>
                    <StepHeader icon={CheckCircle2} accent={ACCENTS.review} title={t("s_review", lang)} subtitle={t("s_review_desc", lang)} />

                    {/* Payoff card — the review step feels like an arrival, not "another form" */}
                    <div className="mt-7 flex flex-col sm:flex-row items-center gap-6 p-5 rounded-[24px] border border-slate-100" style={{ background: "linear-gradient(135deg, #F7FBFF, #FFFFFF)" }}>
                      <CompletionRing percent={completion} lang={lang} />
                      <div className="flex-1 text-center sm:text-start">
                        <p className="text-base font-extrabold text-slate-800">{t("almostDone", lang)}</p>
                        <p className="text-xs font-bold mt-1.5" style={{ color: ACCENTS.services.to }}>
                          {STEPS.length - 1 - missing.length} {t("sectionsFilled", lang)}
                        </p>
                        <p className="text-xs font-bold text-[#F4B860] mt-0.5">
                          {missing.length} {t("sectionsEmpty", lang)}
                        </p>
                      </div>
                    </div>
                    <div className="space-y-3 mt-4">
                      {STEPS.filter((s) => s.key !== "review").map((s, i) => {
                        const filled = isSectionFilled(draft, s.key as OnboardingSection)
                        const Icon = s.icon
                        return (
                          <button
                            key={s.key}
                            type="button"
                            onClick={() => gotoStep(i)}
                            className={cn(
                              "w-full flex items-center justify-between gap-3 p-4 rounded-2xl border transition-all text-start hover:-translate-y-0.5",
                              filled ? "bg-white border-slate-200 hover:border-[#6B9CFF]/40" : "bg-slate-50 border-dashed border-slate-200 hover:border-[#F4B860]/60"
                            )}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className={cn("w-9 h-9 rounded-xl flex items-center justify-center shrink-0", filled ? "bg-[#6B9CFF]/10 text-[#6B9CFF]" : "bg-muted text-slate-400")}>
                                <Icon className="w-4 h-4" />
                              </span>
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-slate-700 truncate">{lang === "ar" ? getSectionLabelAr(s.key as OnboardingSection) : getSectionLabel(s.key as OnboardingSection)}</p>
                                <p className={cn("text-[11px] font-semibold", filled ? "text-emerald-600" : "text-[#F4B860]")}>
                                  {filled ? t("filledSection", lang) : `${t("emptySection", lang)} · ${t("optionalBadge", lang)}`}
                                </p>
                              </div>
                            </div>
                            <span className="text-xs font-bold text-[#6B9CFF] shrink-0">{t("editSection", lang)}</span>
                          </button>
                        )
                      })}

                      {missing.length > 0 && (
                        <div className="p-4 rounded-2xl bg-[#F4B860]/5 border border-[#F4B860]/20 text-xs text-[#F4B860] leading-relaxed">
                          {t("incompleteNote", lang)}
                        </div>
                      )}

                      <div className="pt-4 flex flex-col sm:flex-row gap-3">
                        <Button
                          type="button"
                          variant="outline"
                          className="flex-1 h-12 rounded-2xl"
                          onClick={() => persist(false)}
                          disabled={submitting}
                        >
                          <Save className="w-4 h-4 mr-2" /> {t("saveDraft", lang)}
                        </Button>
                        <Button
                          type="button"
                          className="flex-1 h-12 rounded-2xl text-white font-bold"
                          style={{ background: "linear-gradient(135deg, #5BC0BE, #6B9CFF)" }}
                          onClick={handleSubmit}
                          disabled={submitting}
                        >
                          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4 mr-2" />}
                          {missing.length === 0 ? t("submitComplete", lang) : t("submitIncomplete", lang)}
                        </Button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* ── Bottom navigation ── */}
              {step < 7 && (
                <div className="mt-9 pt-6 border-t border-slate-100 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => gotoStep(step - 1)}
                    disabled={step === 0}
                    className="flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-slate-800 disabled:opacity-30 disabled:cursor-default transition-colors"
                  >
                    <BackChevron className="w-4 h-4" /> {t("back", lang)}
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={skipStep}
                      className="text-xs font-semibold text-slate-400 hover:text-slate-600 underline underline-offset-4 transition-colors px-2"
                    >
                      {t("skipStep", lang)}
                    </button>
                    <Button
                      type="button"
                      className="h-11 px-6 rounded-2xl text-white font-bold"
                      style={{ background: gradientOf(accent) }}
                      disabled={saving}
                      onClick={() => gotoStep(step + 1)}
                    >
                      {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : t("saveAndContinue", lang)}
                      {!rtl && <ChevronRight className="w-4 h-4 ml-1.5" />}
                      {rtl && <ChevronLeft className="w-4 h-4 mr-1.5" />}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </WizardShell>
    </div>
  )
}

/* ───────── Shared shell ───────── */

function WizardShell({
  lang, setLang, children, doctorName, hideProgress,
}: {
  lang: Lang
  setLang: (l: Lang) => void
  children: React.ReactNode
  doctorName?: string
  hideProgress?: boolean
}) {
  return (
    <div className="min-h-screen" style={{ background: "linear-gradient(180deg, #F7FBFF 0%, #EEF6FF 100%)" }}>
      {/* Top bar */}
      <header className="sticky top-0 z-40 backdrop-blur-xl bg-white/80 border-b border-slate-100">
        <div className="max-w-[1200px] mx-auto px-5 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {/* The real Nexora logo — same asset used across the product */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/dashboard-logo.png" alt="Nexora" className="h-9 w-9 rounded-xl object-contain" />
            <div>
              <p className="text-sm font-extrabold text-slate-900 leading-none">Nexora</p>
              <p className="text-[10px] font-semibold text-slate-400">{t("portalTitle", lang)}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {doctorName && (
              <span className="hidden md:inline text-xs font-bold text-slate-500 bg-slate-50 border border-slate-100 px-3 py-1.5 rounded-lg">
                {t("welcomeDoctor", lang)} {doctorName}
              </span>
            )}
            <div className="flex bg-white border border-slate-200 rounded-xl p-1">
              <button onClick={() => setLang("ar")} className={cn("px-3 py-1.5 rounded-lg text-xs font-bold transition-all", lang === "ar" ? "bg-gradient-to-br from-[#5BC0BE] to-[#6B9CFF] text-white" : "text-slate-500")}>ع</button>
              <button onClick={() => setLang("en")} className={cn("px-3 py-1.5 rounded-lg text-xs font-bold transition-all", lang === "en" ? "bg-gradient-to-br from-[#5BC0BE] to-[#6B9CFF] text-white" : "text-slate-500")}>EN</button>
            </div>
          </div>
        </div>
      </header>
      <div className="pt-8">{children}</div>
      <footer className="py-8 text-center">
        <p className="text-[11px] text-slate-300 font-semibold flex items-center justify-center gap-1.5">
          <Globe className="w-3 h-3" /> Powered by Nexora Clinic Management
        </p>
      </footer>
    </div>
  )
}

function StepHeader({ icon: Icon, title, subtitle, accent }: { icon: React.ElementType; title: string; subtitle: string; accent?: Accent }) {
  const a = accent ?? ACCENTS.clinic
  return (
    <div>
      <div className="flex items-center gap-3 mb-1.5">
        <div
          className="w-10 h-10 rounded-2xl border flex items-center justify-center"
          style={{ background: `${a.from}1A`, borderColor: `${a.from}40` }}
        >
          <Icon className="w-5 h-5" style={{ color: a.to }} />
        </div>
        <h2 className="text-[22px] font-extrabold text-slate-900 tracking-tight">{title}</h2>
      </div>
      <p className="text-sm text-slate-500 ps-12">{subtitle}</p>
      <div className="mt-3 h-1 w-16 rounded-full" style={{ background: gradientOf(a) }} />
    </div>
  )
}

function CompletionRing({ percent, lang }: { percent: number; lang: Lang }) {
  const R = 34
  const C = 2 * Math.PI * R
  return (
    <div className="relative w-24 h-24 shrink-0">
      <svg viewBox="0 0 84 84" className="w-24 h-24 -rotate-90">
        <defs>
          <linearGradient id="ringGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#5BC0BE" />
            <stop offset="100%" stopColor="#6B9CFF" />
          </linearGradient>
        </defs>
        <circle cx="42" cy="42" r={R} fill="none" stroke="#E2E8F0" strokeWidth="8" />
        <motion.circle
          cx="42"
          cy="42"
          r={R}
          fill="none"
          stroke="url(#ringGrad)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={C}
          initial={{ strokeDashoffset: C }}
          animate={{ strokeDashoffset: C * (1 - percent / 100) }}
          transition={{ duration: 0.8, ease: "easeOut" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl font-extrabold text-slate-800">{percent}%</span>
        <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">{t("completionSoFar", lang)}</span>
      </div>
    </div>
  )
}