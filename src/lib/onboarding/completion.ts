// src/lib/onboarding/completion.ts
//
// Client-safe completion helper shared between the public wizard and the
// Super Admin review screens. It ONLY reports what the doctor actually
// filled — it never invents or assumes values.

import type { OnboardingDraft } from "@/lib/validations/onboarding"

export const ONBOARDING_SECTIONS = [
  "clinic",
  "doctor",
  "branding",
  "workingHours",
  "services",
  "staff",
  "preferences",
] as const

export type OnboardingSection = (typeof ONBOARDING_SECTIONS)[number]

const SECTION_LABELS: Record<OnboardingSection, string> = {
  clinic: "Clinic Information",
  doctor: "Doctor Profile",
  branding: "Clinic Branding",
  workingHours: "Working Hours",
  services: "Services & Pricing",
  staff: "Staff & Team",
  preferences: "Clinic Preferences",
}

function hasValue(value: unknown): boolean {
  if (value === null || value === undefined) return false
  if (typeof value === "string") return value.trim().length > 0
  if (typeof value === "number") return true
  if (typeof value === "boolean") return true
  if (Array.isArray(value)) return value.length > 0
  if (typeof value === "object") {
    return Object.values(value as Record<string, unknown>).some(hasValue)
  }
  return false
}

/** Returns true when the section object exists and contains at least one value. */
export function isSectionFilled(draft: OnboardingDraft | null | undefined, section: OnboardingSection): boolean {
  if (!draft) return false
  const raw = (draft as Record<string, unknown>)[section]
  return hasValue(raw)
}

export function getFilledSections(draft: OnboardingDraft | null | undefined): OnboardingSection[] {
  return ONBOARDING_SECTIONS.filter((s) => isSectionFilled(draft, s))
}

export function getMissingSections(draft: OnboardingDraft | null | undefined): OnboardingSection[] {
  return ONBOARDING_SECTIONS.filter((s) => !isSectionFilled(draft, s))
}

export function getCompletionPercent(draft: OnboardingDraft | null | undefined): number {
  const filled = getFilledSections(draft).length
  return Math.round((filled / ONBOARDING_SECTIONS.length) * 100)
}

export function getSectionLabel(section: OnboardingSection): string {
  return SECTION_LABELS[section]
}

export function getSectionLabelAr(section: OnboardingSection): string {
  const labels: Record<OnboardingSection, string> = {
    clinic: "بيانات العيادة",
    doctor: "ملف الطبيب",
    branding: "هوية العيادة",
    workingHours: "مواعيد العمل",
    services: "الخدمات والأسعار",
    staff: "فريق العمل",
    preferences: "تفضيلات التشغيل",
  }
  return labels[section]
}