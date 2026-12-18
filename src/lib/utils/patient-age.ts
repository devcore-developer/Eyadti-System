// src/lib/utils/patient-age.ts
//
// §7 — Age vs. date-of-birth display strategy (pure functions, no imports).
//
// The two recorded facts are DIFFERENT facts and both are preserved:
//   - dateOfBirth        → the actual birth date; the CURRENT age is always
//                          derived from it. Authoritative when present.
//   - ageAtRegistration  → the age the patient reported at registration
//                          (e.g. "70 years old" when the exact birth date is
//                          unknown). Frozen at registration — never updated,
//                          never converted into a fake date of birth.
//
// Display rule (consistent everywhere — patient profile, visit details,
// reports):
//   1. DOB present          → show the DOB-derived current age (basis "DOB").
//   2. Age-only record      → show the recorded age with an explicit
//                              "at registration" marker (basis
//                              "AGE_AT_REGISTRATION") plus the recording
//                              date when available.
//   3. Both present         → DOB drives the current age; the recorded age is
//                              surfaced as a secondary note. Neither value is
//                              ever silently overwritten.

export interface PatientAgeInput {
  dateOfBirth?: Date | string | null
  ageAtRegistration?: number | string | null
  ageRecordedAt?: Date | string | null
}

export interface PatientAgeDisplay {
  /** Ready-to-render age text. */
  text: string
  /** Which recorded fact the text is based on. */
  basis: "DOB" | "AGE_AT_REGISTRATION" | "UNKNOWN"
  /** ISO date of the DOB when present (YYYY-MM-DD) — for the profile field. */
  dateOfBirthLabel: string | null
  /** Secondary note when both facts are recorded (or the recording date). */
  note: string | null
}

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function toAgeNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null
  const parsed = typeof value === "number" ? value : Number.parseInt(String(value).trim(), 10)
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 130) return null
  return parsed
}

/** Exact age in whole years from a date of birth. Returns null when invalid. */
export function calculateAgeFromDob(dob: Date | string, asOf: Date = new Date()): number | null {
  const birth = toDate(dob)
  if (!birth) return null
  let age = asOf.getFullYear() - birth.getFullYear()
  const monthDiff = asOf.getMonth() - birth.getMonth()
  if (monthDiff < 0 || (monthDiff === 0 && asOf.getDate() < birth.getDate())) {
    age -= 1
  }
  return age >= 0 && age < 150 ? age : null
}

function isoDateLabel(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/**
 * Single display implementation for every surface. `locale` picks the copy;
 * numbers stay Latin-digit for consistency with the rest of the UI.
 */
export function resolvePatientAgeDisplay(
  patient: PatientAgeInput,
  options?: { locale?: "ar" | "en"; asOf?: Date }
): PatientAgeDisplay {
  const locale = options?.locale ?? "en"
  const asOf = options?.asOf ?? new Date()

  const dob = toDate(patient.dateOfBirth)
  const recordedAge = toAgeNumber(patient.ageAtRegistration)
  const recordedAt = toDate(patient.ageRecordedAt)

  const dobLabel = dob ? isoDateLabel(dob) : null
  const dobAge = dob ? calculateAgeFromDob(dob, asOf) : null

  const copy = {
    yearsEn: (n: number) => `${n} yrs`,
    yearsAr: (n: number) => `${n} سنة`,
    atRegEn: "at registration",
    atRegAr: "عند التسجيل",
    bothNoteEn: "Date of birth is used for the current age; the recorded age at registration is kept as history.",
    bothNoteAr: "العمر الحالي محسوب من تاريخ الميلاد، والعمر المسجل عند التسجيل محفوظ كسجل تاريخي.",
  }

  if (dob && dobAge !== null) {
    const ageText = locale === "ar" ? copy.yearsAr(dobAge) : copy.yearsEn(dobAge)
    let note: string | null = null
    if (recordedAge !== null) {
      const recordedText = locale === "ar" ? copy.yearsAr(recordedAge) : copy.yearsEn(recordedAge)
      const marker = locale === "ar" ? copy.atRegAr : copy.atRegEn
      note = locale === "ar" ? copy.bothNoteAr : copy.bothNoteEn
      // Secondary fact, preserved verbatim — never overwritten by the DOB.
      note = `${note} (${recordedText} ${marker}${recordedAt ? ` — ${isoDateLabel(recordedAt)}` : ""})`
    }
    return { text: ageText, basis: "DOB", dateOfBirthLabel: dobLabel, note }
  }

  if (recordedAge !== null) {
    const ageText = locale === "ar" ? copy.yearsAr(recordedAge) : copy.yearsEn(recordedAge)
    const marker = locale === "ar" ? copy.atRegAr : copy.atRegEn
    const withDate = recordedAt ? `${marker} — ${isoDateLabel(recordedAt)}` : marker
    const text = locale === "ar" ? `${ageText} (${withDate})` : `${ageText} (${withDate})`
    return { text, basis: "AGE_AT_REGISTRATION", dateOfBirthLabel: null, note: null }
  }

  return {
    text: locale === "ar" ? "غير مسجل" : "Not recorded",
    basis: "UNKNOWN",
    dateOfBirthLabel: dobLabel,
    note: null,
  }
}