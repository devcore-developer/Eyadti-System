// src/lib/onboarding/import-mapper.ts
//
// SMART CLINIC SETUP — single source of truth for mapping a doctor's
// onboarding submission (OnboardingDraft) onto the fields the existing
// clinic creation wizard (ClinicWizard / createClinicComplete) consumes.
//
// Used in BOTH places so the UI preview and the server-side mapping can
// never diverge:
//   - Super Admin loader action `getOnboardingImportData` (onboarding.ts)
//     → builds the preview for the wizard UI.
//   - `createClinicComplete` (clinic-provisioning.ts) → re-derives the
//     mapping from the DB draft at creation time (the client payload is
//     never trusted for imported data).
//
// RULES (mirroring the onboarding product spec):
//   1. Nothing is invented: a value the doctor never answered stays
//      null/empty and is reported as "not provided".
//   2. Explicit answers are preserved exactly (tri-state booleans:
//      true / false / null = unanswered).
//   3. This file maps ONLY to fields that exist in the real schema
//      (Clinic, ClinicSettings, ClinicWorkingHours, ClinicService,
//      ClinicVisitType, User) or to wizard form fields. Anything the
//      existing system cannot store is returned in `unmapped` so the
//      Super Admin sees it during review instead of it being dropped
//      silently.

import type { OnboardingDraft } from "@/lib/validations/onboarding"
import {
  ONBOARDING_SECTIONS,
  getFilledSections,
  getMissingSections,
  isSectionFilled,
  type OnboardingSection,
} from "@/lib/onboarding/completion"

// ── Types ─────────────────────────────────────────────────────────

export type ImportPaymentWorkflow = "PAY_BEFORE_VISIT" | "PAY_AFTER_VISIT" | "SPLIT_PAYMENT" | ""

export interface ImportedServiceItem {
  name: string
  category: string
  price: number
  priceText: string
}

export interface SkippedServiceItem {
  name: string
  priceText: string
  reason: string
}

export interface ImportedWorkingDay {
  dayOfWeek: number
  startTime: string
  endTime: string
  isClosed: boolean
}

export interface OnboardingImportPreview {
  doctorName: string
  filledSections: OnboardingSection[]
  missingSections: OnboardingSection[]
  /** Clinic Information → Clinic + ClinicSettings + primary Branch fields */
  clinic: {
    name: string
    specialty: string
    address: string
    city: string
    phone: string
    whatsapp: string
    email: string
    website: string
    locationUrl: string
    taxNumber: string
  }
  /** Doctor Profile → the Administrator/owner account (wizard step 3) */
  administrator: {
    name: string
    email: string
    phone: string
    specialty: string
    degree: string
  }
  /** Clinic Branding → Clinic.logoUrl + ClinicSettings.logoUrl */
  branding: {
    logoUrl: string
  }
  /** Working Hours → wizard step 7 → ClinicWorkingHours rows */
  workingHours: {
    source: "ONBOARDING" | "NOT_PROVIDED"
    days: ImportedWorkingDay[]
  }
  /** Preferences → ClinicSettings + per-clinic feature selection */
  preferences: {
    paymentWorkflow: ImportPaymentWorkflow
    defaultAppointmentDuration: number | null
    /** tri-state: true / false answered explicitly, null = never answered */
    enableOnlineBooking: boolean | null
    waitingRoomDisplay: boolean | null
    queueManagement: boolean | null
  }
  /** Services & Pricing → ClinicVisitType + ClinicService (server-side) */
  services: {
    source: "ONBOARDING" | "NOT_PROVIDED"
    importable: ImportedServiceItem[]
    skipped: SkippedServiceItem[]
    notes: string
  }
  /** Staff & Team → suggestions only (accounts still need email + password) */
  staff: {
    source: "ONBOARDING" | "NOT_PROVIDED"
    expectedTeamSize: string
    suggestions: { fullName: string; role: string }[]
    unnamedCount: number
  }
  /** Everything the existing system has no model/column for — shown for review */
  unmapped: { section: OnboardingSection; label: string; value: string }[]
}

// ── Helpers ───────────────────────────────────────────────────────

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

/** Parses "500", "1,200", "750.50", "1200 EGP" → number. Returns null when no numeric value. */
function parsePrice(raw: string): number | null {
  const match = raw.replace(/\u00A0/g, " ").match(/\d[\d,]*(?:\.\d+)?/)
  if (!match) return null
  const normalized = match[0].replace(/,/g, "")
  const value = Number(normalized)
  if (!Number.isFinite(value) || value < 0) return null
  return Math.round(value * 100) / 100
}

/** Parses the default appointment duration "30", "30 دقيقة", "45m" → int 5–240, else null. */
function parseDuration(raw: string): number | null {
  const match = raw.match(/\d+/)
  if (!match) return null
  const value = Number.parseInt(match[0], 10)
  if (!Number.isFinite(value) || value < 5 || value > 240) return null
  return value
}

function isPaymentWorkflow(value: string): value is Exclude<ImportPaymentWorkflow, ""> {
  return value === "PAY_BEFORE_VISIT" || value === "PAY_AFTER_VISIT" || value === "SPLIT_PAYMENT"
}

function triState(value: unknown): boolean | null {
  if (value === true) return true
  if (value === false) return false
  return null
}

// ── The mapper ────────────────────────────────────────────────────

export function buildImportPreview(
  draft: OnboardingDraft | null | undefined,
  fallbackDoctorName = ""
): OnboardingImportPreview {
  const filled = getFilledSections(draft)
  const missing = getMissingSections(draft)
  const unmapped: OnboardingImportPreview["unmapped"] = []

  // ── Clinic Information ──────────────────────────────────────────
  const clinic = draft?.clinic
  const clinicInfo: OnboardingImportPreview["clinic"] = {
    name: str(clinic?.name),
    specialty: str(clinic?.specialty),
    address: str(clinic?.address),
    city: str(clinic?.city),
    phone: str(clinic?.phone),
    whatsapp: str(clinic?.whatsapp),
    email: str(clinic?.email),
    website: str(clinic?.website),
    locationUrl: str(clinic?.locationUrl),
    taxNumber: str(clinic?.taxNumber),
  }
  const clinicNotes = str(clinic?.additionalNotes)
  if (clinicNotes) {
    unmapped.push({ section: "clinic", label: "Additional clinic notes", value: clinicNotes })
  }

  // ── Doctor Profile → administrator suggestions ─────────────────
  const doctor = draft?.doctor
  const administrator: OnboardingImportPreview["administrator"] = {
    name: str(doctor?.name),
    email: str(doctor?.email),
    phone: str(doctor?.phone),
    // specialty falls back to the clinic's stated specialty (the doctor's own
    // answer always wins when both exist)
    specialty: str(doctor?.specialty) || clinicInfo.specialty,
    degree: str(doctor?.degree),
  }
  const yearsOfExperience = str(doctor?.yearsOfExperience)
  const bio = str(doctor?.bio)
  if (yearsOfExperience) {
    unmapped.push({ section: "doctor", label: "Years of experience", value: yearsOfExperience })
  }
  if (bio) {
    unmapped.push({ section: "doctor", label: "Doctor bio", value: bio })
  }

  // ── Clinic Branding ─────────────────────────────────────────────
  const branding = draft?.branding
  const brandingPreview: OnboardingImportPreview["branding"] = {
    logoUrl: str(branding?.logoUrl),
  }
  const primaryColor = str(branding?.primaryColor)
  const secondaryColor = str(branding?.secondaryColor)
  const stylePreference = str(branding?.stylePreference)
  if (primaryColor) {
    unmapped.push({ section: "branding", label: "Primary color", value: primaryColor })
  }
  if (secondaryColor) {
    unmapped.push({ section: "branding", label: "Secondary color", value: secondaryColor })
  }
  if (stylePreference) {
    unmapped.push({ section: "branding", label: "Style preference", value: stylePreference })
  }

  // ── Working Hours → ClinicWorkingHours (wizard step 7) ─────────
  const hoursSectionFilled = isSectionFilled(draft, "workingHours")
  const workingHours: OnboardingImportPreview["workingHours"] = {
    source: hoursSectionFilled ? "ONBOARDING" : "NOT_PROVIDED",
    days: [],
  }
  if (hoursSectionFilled) {
    const submittedDays = draft?.workingHours?.days ?? []
    const invalidTimes: string[] = []
    const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
    for (let dayOfWeek = 0; dayOfWeek < 7; dayOfWeek++) {
      const entry = submittedDays.find((d) => d.dayOfWeek === dayOfWeek)
      const open = !!entry && entry.isClosed !== true
      const start = str(entry?.startTime)
      const end = str(entry?.endTime)
      if (open && TIME_RE.test(start) && TIME_RE.test(end)) {
        workingHours.days.push({ dayOfWeek, startTime: start, endTime: end, isClosed: false })
      } else if (open) {
        // the doctor marked the day open but gave no usable times — keep the
        // wizard's standard hours for that day (reviewed/edited in step 7)
        workingHours.days.push({ dayOfWeek, startTime: "09:00", endTime: "17:00", isClosed: false })
        invalidTimes.push(`${dayNames[dayOfWeek]} (${start || "—"}–${end || "—"})`)
      } else {
        workingHours.days.push({ dayOfWeek, startTime: "09:00", endTime: "17:00", isClosed: true })
      }
    }
    for (const day of invalidTimes) {
      unmapped.push({
        section: "workingHours",
        label: "Working hours kept at standard times",
        value: day,
      })
    }
    const breakTime = str(draft?.workingHours?.breakTime)
    const holidays = str(draft?.workingHours?.holidays)
    const hoursNotes = str(draft?.workingHours?.notes)
    if (breakTime) unmapped.push({ section: "workingHours", label: "Breaks", value: breakTime })
    if (holidays) unmapped.push({ section: "workingHours", label: "Holidays", value: holidays })
    if (hoursNotes) unmapped.push({ section: "workingHours", label: "Working hours notes", value: hoursNotes })
  }

  // ── Preferences → ClinicSettings + feature selection ───────────
  const prefs = draft?.preferences
  const rawPaymentWorkflow = str(prefs?.paymentWorkflow)
  const duration = parseDuration(str(prefs?.defaultAppointmentDuration))
  if (str(prefs?.defaultAppointmentDuration) && duration === null) {
    unmapped.push({
      section: "preferences",
      label: "Default appointment duration (invalid number)",
      value: str(prefs?.defaultAppointmentDuration),
    })
  }
  const preferences: OnboardingImportPreview["preferences"] = {
    paymentWorkflow: isPaymentWorkflow(rawPaymentWorkflow) ? rawPaymentWorkflow : "",
    defaultAppointmentDuration: duration,
    enableOnlineBooking: triState(prefs?.enableOnlineBooking),
    waitingRoomDisplay: triState(prefs?.waitingRoomDisplay),
    queueManagement: triState(prefs?.queueManagement),
  }
  const patientRegistration = str(prefs?.patientRegistration)
  const otherPreferences = str(prefs?.otherPreferences)
  if (patientRegistration) {
    unmapped.push({ section: "preferences", label: "Patient registration preference", value: patientRegistration })
  }
  if (otherPreferences) {
    unmapped.push({ section: "preferences", label: "Other preferences", value: otherPreferences })
  }

  // ── Services & Pricing → ClinicVisitType + ClinicService ───────
  const servicesSectionFilled = isSectionFilled(draft, "services")
  const services: OnboardingImportPreview["services"] = {
    source: servicesSectionFilled ? "ONBOARDING" : "NOT_PROVIDED",
    importable: [],
    skipped: [],
    notes: str(draft?.services?.notes),
  }
  if (servicesSectionFilled) {
    const seen = new Set<string>()
    for (const item of draft?.services?.items ?? []) {
      const name = str(item.name)
      const priceText = str(item.price)
      const category = str(item.category)
      if (!name) {
        if (priceText || category) {
          services.skipped.push({ name: "(unnamed service)", priceText, reason: "No service name was given" })
        }
        continue
      }
      const dedupeKey = name.toLowerCase()
      if (seen.has(dedupeKey)) continue
      const price = parsePrice(priceText)
      if (price === null) {
        services.skipped.push({
          name,
          priceText,
          reason: "No numeric price — the pricing catalog requires a number",
        })
        continue
      }
      seen.add(dedupeKey)
      services.importable.push({ name, category, price, priceText })
    }
    if (services.notes) {
      unmapped.push({ section: "services", label: "Services notes", value: services.notes })
    }
  }

  // ── Staff & Team → suggestions only ─────────────────────────────
  const staffSectionFilled = isSectionFilled(draft, "staff")
  const staff: OnboardingImportPreview["staff"] = {
    source: staffSectionFilled ? "ONBOARDING" : "NOT_PROVIDED",
    expectedTeamSize: str(draft?.staff?.expectedTeamSize),
    suggestions: [],
    unnamedCount: 0,
  }
  if (staffSectionFilled) {
    for (const member of draft?.staff?.members ?? []) {
      const name = str(member.name)
      const role = str(member.role)
      if (name) {
        if (!staff.suggestions.some((s) => s.fullName.toLowerCase() === name.toLowerCase())) {
          staff.suggestions.push({ fullName: name, role })
        }
      } else {
        staff.unnamedCount += 1
      }
    }
    const staffNotes = str(draft?.staff?.notes)
    if (staffNotes) {
      unmapped.push({ section: "staff", label: "Staff notes", value: staffNotes })
    }
  }

  return {
    doctorName: administrator.name || fallbackDoctorName,
    filledSections: filled,
    missingSections: missing,
    clinic: clinicInfo,
    administrator,
    branding: brandingPreview,
    workingHours,
    preferences,
    services,
    staff,
    unmapped,
  }
}

// Shared section metadata for UI badges (kept here so the wizard does not
// need to import from the actions layer).
export const IMPORT_SECTION_LABELS: Record<OnboardingSection, string> = {
  clinic: "Clinic Information",
  doctor: "Doctor Profile",
  branding: "Clinic Branding",
  workingHours: "Working Hours",
  services: "Services & Pricing",
  staff: "Staff & Team",
  preferences: "Clinic Preferences",
}

export const ALL_ONBOARDING_SECTIONS = ONBOARDING_SECTIONS