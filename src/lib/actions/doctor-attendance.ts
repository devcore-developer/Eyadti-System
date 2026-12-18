"use server"

// src/lib/actions/doctor-attendance.ts
//
// §3 — Doctor Attendance server actions (new feature, complete and
// production-safe, built on the existing architecture).
//
// Rules baked in:
//   - Clinic-level feature gate: every action asserts DOCTOR_ATTENDANCE is
//     enabled for the caller's clinic (assertClinicFeatureEnabled). Disabled
//     clinic → every action returns a clear error, nothing executes.
//   - Role gate is separate from the feature gate: only DOCTOR users check
//     in/out and view their own history; ADMIN views the team overview.
//   - Duplicate/invalid operations are impossible:
//       · one record per doctor per attendance day (findFirst on
//         clinicId + doctorId + date; the P2002 race guard stays in case the
//         schema carries a unique constraint on the model)
//       · check-in when already checked in → error (never overwrites)
//       · check-out without an open check-in → error
//   - The attendance day is derived SERVER-SIDE from the clinic's configured
//     timezone (ClinicSettings.timezone, e.g. "Africa/Cairo") — client clocks
//     are never trusted.
//   - Records are always scoped by clinicId (multi-tenant isolation).
//   - No timestamps are faked: checkInTime/checkOutTime are written at the
//     moment the action runs. The `date` column stores UTC midnight of the
//     clinic-local calendar day (dayKeyToDate) — the exact same convention is
//     used for writes and reads, so day filtering is always exact.
//
// Aligned with the REAL DoctorAttendance model:
//   { date: Date, checkInTime: Date?, checkOutTime: Date?, status: String,
//     branchId: String? } — the public DTO shapes (attendanceDate / checkInAt /
//     checkOutAt as ISO strings) are UNCHANGED, so the client, the page and the
//     validations file need no changes.

import { prisma } from "@/lib/db"
import type { ActionResult } from "@/types"
import {
  assertClinicFeatureEnabled,
  getCurrentSessionUser,
} from "@/lib/features/access"
import {
  attendanceHistorySchema,
  teamAttendanceSchema,
} from "@/lib/validations/doctor-attendance"

const FEATURE_KEY = "DOCTOR_ATTENDANCE"
const DEFAULT_TIMEZONE = "Africa/Cairo"

// ── Timezone helpers (server-authoritative) ───────────────────────

function clinicToday(timeZone: string): string {
  // "en-CA" formats as YYYY-MM-DD — a stable calendar-day string.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
}

/** Clinic-local day key → the exact instant stored in the `date` column. */
function dayKeyToDate(dayKey: string): Date {
  return new Date(`${dayKey}T00:00:00.000Z`)
}

/** Stored `date` value → clinic-local day key (exact inverse of dayKeyToDate). */
function dateToDayKey(value: Date): string {
  return value.toISOString().slice(0, 10)
}

function formatClock(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date)
}

function workedMinutes(checkInAt: Date, checkOutAt: Date): number {
  return Math.max(0, Math.round((checkOutAt.getTime() - checkInAt.getTime()) / 60000))
}

async function getClinicTimezone(clinicId: string): Promise<string> {
  const settings = await prisma.clinicSettings.findUnique({
    where: { clinicId },
    select: { timezone: true },
  })
  return settings?.timezone || DEFAULT_TIMEZONE
}

/**
 * assertClinicFeatureEnabled returns the bare ActionResult (data?: void),
 * which is not assignable to the ActionResult<T> each action promises.
 * Wrapped once here: the guard never carries data, so rebuilding it with
 * `data: undefined` makes it assignable to ANY ActionResult<T> — no casts.
 */
async function requireFeatureGuard<T>(
  clinicId: string | null | undefined
): Promise<ActionResult<T> | null> {
  const guard = await assertClinicFeatureEnabled(FEATURE_KEY, clinicId ?? undefined)
  if (!guard) return null
  return { ...guard, data: undefined }
}

export interface MyAttendanceToday {
  attendanceDate: string
  checkInAt: string | null
  checkOutAt: string | null
  status: "NOT_STARTED" | "OPEN" | "COMPLETED"
  checkInLabel: string | null
  checkOutLabel: string | null
  workedMinutes: number | null
}

export interface AttendanceHistoryRow {
  attendanceDate: string
  checkInAt: string
  checkOutAt: string | null
  workedMinutes: number | null
  status: "OPEN" | "COMPLETED"
}

export interface TeamAttendanceRow {
  doctorId: string
  doctorName: string
  specialty: string | null
  checkInAt: string | null
  checkOutAt: string | null
  workedMinutes: number | null
  status: "NOT_STARTED" | "OPEN" | "COMPLETED"
}

function toMyAttendanceToday(
  record: { date: Date; checkInTime: Date | null; checkOutTime: Date | null },
  timeZone: string
): MyAttendanceToday {
  return {
    attendanceDate: dateToDayKey(record.date),
    checkInAt: record.checkInTime ? record.checkInTime.toISOString() : null,
    checkOutAt: record.checkOutTime ? record.checkOutTime.toISOString() : null,
    status: !record.checkInTime ? "NOT_STARTED" : record.checkOutTime ? "COMPLETED" : "OPEN",
    checkInLabel: record.checkInTime ? formatClock(record.checkInTime, timeZone) : null,
    checkOutLabel: record.checkOutTime ? formatClock(record.checkOutTime, timeZone) : null,
    workedMinutes:
      record.checkInTime && record.checkOutTime
        ? workedMinutes(record.checkInTime, record.checkOutTime)
        : null,
  }
}

// ── CHECK IN ──────────────────────────────────────────────────────

export async function checkInDoctor(): Promise<ActionResult<MyAttendanceToday>> {
  try {
    const me = await getCurrentSessionUser()
    if (!me) return { success: false, error: "Not authenticated." }

    const featureGuard = await requireFeatureGuard<MyAttendanceToday>(me.clinicId)
    if (featureGuard) return featureGuard
    if (!me.clinicId) return { success: false, error: "No clinic is associated with your account." }

    // Feature gate and role gate are independent layers — both required.
    if (me.role !== "DOCTOR") {
      return { success: false, error: "Only doctors can check in." }
    }

    const timeZone = await getClinicTimezone(me.clinicId)
    const today = clinicToday(timeZone)
    const todayInstant = dayKeyToDate(today)
    const now = new Date()

    // Fast path: close an existing open record (started but never checked in
    // is impossible via the UI, but a record can exist from a raced request).
    const updated = await prisma.doctorAttendance.updateMany({
      where: {
        clinicId: me.clinicId,
        doctorId: me.id,
        date: todayInstant,
        checkInTime: null,
        checkOutTime: null,
      },
      data: { checkInTime: now },
    })

    if (updated.count === 0) {
      const existing = await prisma.doctorAttendance.findFirst({
        where: { clinicId: me.clinicId, doctorId: me.id, date: todayInstant },
      })
      if (existing?.checkInTime) {
        return {
          success: false,
          error: `You already checked in today at ${formatClock(existing.checkInTime, timeZone)}.`,
        }
      }
      if (existing?.checkOutTime) {
        return { success: false, error: "Today's attendance record is already completed." }
      }
      try {
        await prisma.doctorAttendance.create({
          data: {
            clinicId: me.clinicId,
            doctorId: me.id,
            date: todayInstant,
            checkInTime: now,
          },
        })
      } catch (error) {
        // Concurrent double check-in: if the schema carries a unique
        // constraint on (doctorId, date) it fires as P2002 — re-read and
        // report without overwriting anything.
        if ((error as { code?: string })?.code === "P2002") {
          const raced = await prisma.doctorAttendance.findFirst({
            where: { clinicId: me.clinicId, doctorId: me.id, date: todayInstant },
          })
          return {
            success: false,
            error: raced?.checkInTime
              ? `You already checked in today at ${formatClock(raced.checkInTime, timeZone)}.`
              : "Check-in could not be completed. Please try again.",
          }
        }
        throw error
      }
    }

    const record = await prisma.doctorAttendance.findFirst({
      where: { clinicId: me.clinicId, doctorId: me.id, date: todayInstant },
    })
    if (!record) {
      return { success: false, error: "Check-in could not be verified. Please try again." }
    }

    return {
      success: true,
      message: `Checked in at ${formatClock(now, timeZone)}`,
      data: toMyAttendanceToday(record, timeZone),
    }
  } catch (error) {
    console.error("checkInDoctor error:", error)
    return { success: false, error: "Check-in failed. Please try again." }
  }
}

// ── CHECK OUT ─────────────────────────────────────────────────────

export async function checkOutDoctor(): Promise<ActionResult<MyAttendanceToday>> {
  try {
    const me = await getCurrentSessionUser()
    if (!me) return { success: false, error: "Not authenticated." }

    const featureGuard = await requireFeatureGuard<MyAttendanceToday>(me.clinicId)
    if (featureGuard) return featureGuard
    if (!me.clinicId) return { success: false, error: "No clinic is associated with your account." }
    if (me.role !== "DOCTOR") {
      return { success: false, error: "Only doctors can check out." }
    }

    const timeZone = await getClinicTimezone(me.clinicId)
    const today = clinicToday(timeZone)
    const todayInstant = dayKeyToDate(today)
    const now = new Date()

    const updated = await prisma.doctorAttendance.updateMany({
      where: {
        clinicId: me.clinicId,
        doctorId: me.id,
        date: todayInstant,
        checkInTime: { not: null },
        checkOutTime: null,
      },
      data: { checkOutTime: now },
    })

    if (updated.count === 0) {
      const existing = await prisma.doctorAttendance.findFirst({
        where: { clinicId: me.clinicId, doctorId: me.id, date: todayInstant },
      })
      if (!existing || !existing.checkInTime) {
        return { success: false, error: "You haven't checked in today." }
      }
      return {
        success: false,
        error: `You already checked out today at ${formatClock(existing.checkOutTime!, timeZone)}.`,
      }
    }

    const record = await prisma.doctorAttendance.findFirst({
      where: { clinicId: me.clinicId, doctorId: me.id, date: todayInstant },
    })
    if (!record) {
      return { success: false, error: "Check-out could not be verified. Please try again." }
    }

    return {
      success: true,
      message: `Checked out at ${formatClock(now, timeZone)}`,
      data: toMyAttendanceToday(record, timeZone),
    }
  } catch (error) {
    console.error("checkOutDoctor error:", error)
    return { success: false, error: "Check-out failed. Please try again." }
  }
}

// ── READ: my today ────────────────────────────────────────────────

export async function getMyAttendanceToday(): Promise<ActionResult<MyAttendanceToday | null>> {
  try {
    const me = await getCurrentSessionUser()
    if (!me) return { success: false, error: "Not authenticated." }

    const featureGuard = await requireFeatureGuard<MyAttendanceToday | null>(me.clinicId)
    if (featureGuard) return featureGuard
    if (!me.clinicId) return { success: false, error: "No clinic is associated with your account." }
    if (me.role !== "DOCTOR") {
      return { success: false, error: "Only doctors have a personal attendance record." }
    }

    const timeZone = await getClinicTimezone(me.clinicId)
    const today = clinicToday(timeZone)
    const record = await prisma.doctorAttendance.findFirst({
      where: { clinicId: me.clinicId, doctorId: me.id, date: dayKeyToDate(today) },
    })

    return {
      success: true,
      data: record ? toMyAttendanceToday(record, timeZone) : null,
    }
  } catch (error) {
    console.error("getMyAttendanceToday error:", error)
    return { success: false, error: "Could not load today's attendance." }
  }
}

// ── READ: my history ──────────────────────────────────────────────

export async function getMyAttendanceHistory(
  input: unknown
): Promise<ActionResult<AttendanceHistoryRow[]>> {
  try {
    const me = await getCurrentSessionUser()
    if (!me) return { success: false, error: "Not authenticated." }

    const featureGuard = await requireFeatureGuard<AttendanceHistoryRow[]>(me.clinicId)
    if (featureGuard) return featureGuard
    if (!me.clinicId) return { success: false, error: "No clinic is associated with your account." }
    if (me.role !== "DOCTOR") {
      return { success: false, error: "Only doctors have a personal attendance history." }
    }

    const parsed = attendanceHistorySchema.safeParse(input ?? {})
    if (!parsed.success) {
      return { success: false, error: "Invalid history filter." }
    }
    const { from, to, take } = parsed.data

    const records = await prisma.doctorAttendance.findMany({
      where: {
        clinicId: me.clinicId,
        doctorId: me.id,
        ...(from || to
          ? {
              date: {
                ...(from ? { gte: dayKeyToDate(from) } : {}),
                ...(to ? { lte: dayKeyToDate(to) } : {}),
              },
            }
          : {}),
      },
      orderBy: { date: "desc" },
      take,
    })

    return {
      success: true,
      data: records.map((record) => ({
        attendanceDate: dateToDayKey(record.date),
        checkInAt: record.checkInTime ? record.checkInTime.toISOString() : "",
        checkOutAt: record.checkOutTime ? record.checkOutTime.toISOString() : null,
        workedMinutes:
          record.checkInTime && record.checkOutTime
            ? workedMinutes(record.checkInTime, record.checkOutTime)
            : null,
        status: record.checkOutTime ? "COMPLETED" : "OPEN",
      })),
    }
  } catch (error) {
    console.error("getMyAttendanceHistory error:", error)
    return { success: false, error: "Could not load attendance history." }
  }
}

// ── READ: team overview (admin) ───────────────────────────────────

export async function getTeamAttendance(
  input: unknown
): Promise<ActionResult<{ date: string; rows: TeamAttendanceRow[] }>> {
  try {
    const me = await getCurrentSessionUser()
    if (!me) return { success: false, error: "Not authenticated." }

    const featureGuard = await requireFeatureGuard<{ date: string; rows: TeamAttendanceRow[] }>(me.clinicId)
    if (featureGuard) return featureGuard
    if (!me.clinicId) return { success: false, error: "No clinic is associated with your account." }
    if (me.role !== "ADMIN") {
      return { success: false, error: "Only administrators can view the team attendance." }
    }

    const parsed = teamAttendanceSchema.safeParse(input ?? {})
    if (!parsed.success) {
      return { success: false, error: "Invalid date filter." }
    }

    const timeZone = await getClinicTimezone(me.clinicId)
    const date = parsed.data.date || clinicToday(timeZone)

    const [doctors, records] = await Promise.all([
      prisma.user.findMany({
        where: { clinicId: me.clinicId, role: "DOCTOR", status: "ACTIVE" },
        select: { id: true, name: true, specialty: true },
        orderBy: { name: "asc" },
      }),
      prisma.doctorAttendance.findMany({
        where: { clinicId: me.clinicId, date: dayKeyToDate(date) },
      }),
    ])

    const byDoctor = new Map(records.map((r) => [r.doctorId, r]))
    const rows: TeamAttendanceRow[] = doctors.map((doctor) => {
      const record = byDoctor.get(doctor.id)
      return {
        doctorId: doctor.id,
        doctorName: doctor.name,
        specialty: doctor.specialty ?? null,
        checkInAt: record?.checkInTime ? record.checkInTime.toISOString() : null,
        checkOutAt: record?.checkOutTime ? record.checkOutTime.toISOString() : null,
        workedMinutes:
          record?.checkInTime && record?.checkOutTime
            ? workedMinutes(record.checkInTime, record.checkOutTime)
            : null,
        status: !record?.checkInTime ? "NOT_STARTED" : record.checkOutTime ? "COMPLETED" : "OPEN",
      }
    })

    return { success: true, data: { date, rows } }
  } catch (error) {
    console.error("getTeamAttendance error:", error)
    return { success: false, error: "Could not load the team attendance." }
  }
}