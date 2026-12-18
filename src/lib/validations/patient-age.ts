// src/lib/validations/patient-age.ts
//
// §7 — Server-side validation for the two ways of recording patient age.
//
// Strategy (no silent overwrites, no fabricated dates):
//   - dateOfBirth optional — full DOB when known (YYYY-MM-DD).
//   - ageAtRegistration optional — age-only entry (0–130).
//   - At least ONE of the two must be provided.
//   - BOTH may be provided (e.g. age re-confirmed at registration): both are
//     stored; the DOB drives the current age (see src/lib/utils/patient-age.ts)
//     and ageAtRegistration stays as the historical snapshot. Nothing is
//     deleted or overwritten.
//   - An age-only value NEVER generates a date of birth. ageRecordedAt is set
//     by the SERVER at write time (not by the client).

import { z } from "zod"

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/

export function isValidCalendarDate(value: string): boolean {
  if (!DATE_ONLY_RE.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export const optionalDateOnlySchema = z
  .string()
  .trim()
  .regex(DATE_ONLY_RE, "Use the YYYY-MM-DD format")
  .optional()
  .nullable()
  .or(z.literal(""))

export const optionalAgeSchema = z.coerce
  .number()
  .int("Age must be a whole number of years")
  .min(0, "Age cannot be negative")
  .max(130, "Age looks incorrect")
  .optional()
  .nullable()

export const patientAgeSchema = z
  .object({
    dateOfBirth: optionalDateOnlySchema,
    ageAtRegistration: optionalAgeSchema,
  })
  .refine(
    (value) => {
      const hasDob = !!value.dateOfBirth
      const hasAge = value.ageAtRegistration !== undefined && value.ageAtRegistration !== null
      return hasDob || hasAge
    },
    { message: "Provide a date of birth or an age", path: ["dateOfBirth"] }
  )
  .refine(
    (value) => !value.dateOfBirth || isValidCalendarDate(value.dateOfBirth),
    { message: "Date of birth is not a valid calendar date", path: ["dateOfBirth"] }
  )
  // A DOB cannot be in the future.
  .refine(
    (value) => {
      if (!value.dateOfBirth || !isValidCalendarDate(value.dateOfBirth)) return true
      return new Date(`${value.dateOfBirth}T00:00:00.000Z`).getTime() <= Date.now()
    },
    { message: "Date of birth cannot be in the future", path: ["dateOfBirth"] }
  )

export type PatientAgeInput = z.infer<typeof patientAgeSchema>

// ── DB write plan (shared by patient creation / New Visit / edit) ──

export interface PatientAgeDbPlan {
  /** Store as-is for string columns, or new Date(`${v}T00:00:00.000Z`) for DateTime columns. */
  dateOfBirthRaw: string | null
  ageAtRegistration: number | null
  /** Set server-side when an age was recorded — never accepted from the client. */
  ageRecordedAt: Date | null
}

export function planPatientAgeWrite(
  parsed: PatientAgeInput,
  options?: { now?: Date }
): PatientAgeDbPlan {
  const now = options?.now ?? new Date()
  const dob = parsed.dateOfBirth && isValidCalendarDate(parsed.dateOfBirth) ? parsed.dateOfBirth : null
  const age = parsed.ageAtRegistration !== undefined && parsed.ageAtRegistration !== null
    ? parsed.ageAtRegistration
    : null
  return {
    dateOfBirthRaw: dob,
    ageAtRegistration: age,
    ageRecordedAt: age !== null ? now : null,
  }
}