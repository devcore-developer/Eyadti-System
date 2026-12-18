// src/lib/validations/appointment-date.ts
//
// §8 — Date-only appointment scheduling validation contract.
//
// The distinction this file enforces (and that must survive everywhere):
//   - Appointment scheduling → DATE-based. Time is OPTIONAL.
//   - Actual arrival / check-in → recorded when it happens (existing
//     timestamps stay untouched — never repurposed).
//   - Waiting Room → orders patients within the selected day.
//
// Storage variants (decide ONE after inspecting your Appointment model — see
// INTEGRATION-GUIDE.md §9):
//   Variant A — the model has a separate time column (e.g. `time String`):
//               migrate it to optional (`time String?`). Existing rows keep
//               their time; new rows may store null. `isDateOnly` stays in
//               the payload as `true` whenever time is null, so UI/reporting
//               can distinguish "no time" from a real 00:00 booking.
//   Variant B — the model stores one DateTime (e.g. `scheduledAt DateTime`):
//               keep the column REQUIRED and add `isDateOnly Boolean
//               @default(false)`. Date-only visits are stored as the UTC
//               midnight of the selected calendar day; `isDateOnly: true`
//               marks them so no UI ever displays a misleading 00:00.
//   Variant B is recommended: it is additive-only and removes the ambiguity
//   of a "midnight" value.
//
// Existing records with real times are never touched: isDateOnly defaults to
// false, so every pre-change row keeps behaving exactly as before.

import { z } from "zod"

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

export const appointmentDateOnlySchema = z
  .string()
  .trim()
  .regex(DATE_ONLY_RE, "Appointment day is required (YYYY-MM-DD)")

export const optionalTimeSchema = z
  .string()
  .trim()
  .regex(TIME_RE, "Invalid time")
  .optional()
  .nullable()
  .or(z.literal(""))

export const appointmentSchedulingSchema = z
  .object({
    appointmentDate: appointmentDateOnlySchema,
    // OPTIONAL — the core §8 change. Empty string and null both mean "no time".
    appointmentTime: optionalTimeSchema,
    // Explicit marker so "no time" is distinguishable from "00:00".
    // Server-side default: true when no time is provided.
    isDateOnly: z.boolean().optional(),
  })
  .refine(
    (value) => !value.isDateOnly || !value.appointmentTime,
    { message: "isDateOnly must be false when a time is provided", path: ["isDateOnly"] }
  )

export type AppointmentSchedulingInput = z.infer<typeof appointmentSchedulingSchema>

// ── Storage helpers (UTC-midnight convention for calendar days) ──

/**
 * The selected calendar day as a stable UTC instant — used for the date
 * column in Variant B and for day-range queries in dashboards, calendars,
 * waiting room and reports. Using UTC midnight keeps "which day is this?"
 * independent of the server/host timezone.
 */
export function buildAppointmentDayUtc(dateStr: string): Date {
  if (!DATE_ONLY_RE.test(dateStr)) {
    throw new Error(`Invalid appointment date: ${dateStr}`)
  }
  return new Date(`${dateStr}T00:00:00.000Z`)
}

/** [start, end) UTC range covering exactly the given calendar day. */
export function calendarDayRangeUtc(dateStr: string): { start: Date; end: Date } {
  const start = buildAppointmentDayUtc(dateStr)
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000)
  return { start, end }
}

/**
 * Variant B only — combined DateTime for appointments that DO have a time.
 * The time is interpreted in UTC by convention here; if your existing data
 * stores local Cairo times in this column, keep YOUR existing conversion
 * instead of switching conventions for new records (mixing conventions in
 * one column is worse than either convention alone — see the guide).
 */
export function combineDateAndTimeUtc(dateStr: string, time: string): Date {
  if (!TIME_RE.test(time)) {
    throw new Error(`Invalid appointment time: ${time}`)
  }
  return new Date(`${dateStr}T${time}:00.000Z`)
}

export interface AppointmentStoragePlan {
  /** Calendar day instant (Variant B column value, or date-only part of Variant A). */
  appointmentDayUtc: Date
  /** null = date-only appointment. */
  time: string | null
  isDateOnly: boolean
}

/**
 * Normalizes a validated payload into the values to persist. Never invents a
 * time; never fabricates defaults.
 */
export function planAppointmentStorage(input: AppointmentSchedulingInput): AppointmentStoragePlan {
  const time = input.appointmentTime && TIME_RE.test(input.appointmentTime) ? input.appointmentTime : null
  const isDateOnly = time === null
  return {
    appointmentDayUtc: buildAppointmentDayUtc(input.appointmentDate),
    time,
    isDateOnly,
  }
}

// ── Timezone-safe label helpers (for UI display) ─────────────────

export function formatAppointmentDayLabel(dateStr: string, locale: "ar" | "en" = "en"): string {
  const date = new Date(`${dateStr}T00:00:00.000Z`)
  return date.toLocaleDateString(locale === "ar" ? "ar-EG" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })
}

/**
 * Renders "scheduling" info correctly per record type:
 *   - has time → "Mon 5 May 2026 · 14:30"
 *   - date-only → "Mon 5 May 2026 · All day" (no fake 00:00 shown)
 */
export function formatSchedulingLabel(
  record: { isDateOnly?: boolean | null; appointmentTime?: string | null },
  dateStr: string,
  locale: "ar" | "en" = "en"
): string {
  const day = formatAppointmentDayLabel(dateStr, locale)
  if (record.isDateOnly || !record.appointmentTime) {
    return locale === "ar" ? `${day} · طوال اليوم` : `${day} · All day`
  }
  return locale === "ar" ? `${day} · ${record.appointmentTime}` : `${day} · ${record.appointmentTime}`
}