// src/lib/validations/doctor-attendance.ts
//
// §3 — Doctor Attendance validation.
// Check-in / check-out take NO client-supplied timestamps: the server decides
// "now" and the attendance day is derived from the clinic's configured
// timezone. Clients only ever send optional filters.

import { z } from "zod"

export const attendanceDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid attendance date (expected YYYY-MM-DD)")

export const attendanceHistorySchema = z.object({
  from: attendanceDateSchema.optional(),
  to: attendanceDateSchema.optional(),
  take: z.coerce.number().int().min(1).max(90).default(30),
})

export const teamAttendanceSchema = z.object({
  date: attendanceDateSchema.optional(),
})

export type AttendanceHistoryInput = z.infer<typeof attendanceHistorySchema>
export type TeamAttendanceInput = z.infer<typeof teamAttendanceSchema>