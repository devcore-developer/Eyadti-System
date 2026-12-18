// src/app/(dashboard)/attendance/page.tsx
//
// §3 — Doctor Attendance page (feature-gated server component).
//
// Placement: this file lives at src/app/(dashboard)/attendance/page.tsx so it
// is reachable at /attendance inside your dashboard route group. If your
// clinic pages live under a different prefix (e.g. /dashboard/attendance),
// MOVE THIS FOLDER there and add the sidebar item under navId
// "doctor-attendance" (see src/lib/features/nav.ts). Direct URL access is
// blocked by requireFeaturePage regardless of the path — hiding the nav item
// is never the only guard.
//
// Rendering strategy:
//   - DOCTOR  → personal card (check-in/out) + own history.
//   - ADMIN   → team overview for a selected day.
//   - Feature disabled → requireFeaturePage redirects before anything renders.

import { redirect } from "next/navigation"
import { requireFeaturePage, getCurrentSessionUser } from "@/lib/features/access"
import {
  getMyAttendanceToday,
  getMyAttendanceHistory,
  getTeamAttendance,
  type AttendanceHistoryRow,
  type MyAttendanceToday,
  type TeamAttendanceRow,
} from "@/lib/actions/doctor-attendance"
import { AttendanceClient } from "./attendance-client"

export const dynamic = "force-dynamic"

export const metadata = { title: "Doctor Attendance — Nexora" }

export default async function AttendancePage() {
  const { clinicId } = await requireFeaturePage("DOCTOR_ATTENDANCE")

  const me = await getCurrentSessionUser()
  if (!me) redirect("/login")

  let initialToday: MyAttendanceToday | null = null
  let initialHistory: AttendanceHistoryRow[] = []
  let initialTeam: { date: string; rows: TeamAttendanceRow[] } | null = null

  if (me.role === "DOCTOR") {
    const [today, history] = await Promise.all([
      getMyAttendanceToday(),
      getMyAttendanceHistory({ take: 30 }),
    ])
    initialToday = today.success && today.data ? today.data : null
    initialHistory = history.success && history.data ? history.data : []
  } else if (me.role === "ADMIN") {
    const team = await getTeamAttendance({})
    initialTeam = team.success && team.data ? team.data : { date: "", rows: [] }
  }

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-[1200px] mx-auto">
      <div className="space-y-1">
        <h2 className="text-2xl font-bold tracking-tight">
          {me.role === "ADMIN" ? "Doctor Attendance — Team" : "Doctor Attendance"}
        </h2>
        <p className="text-sm text-muted-foreground">
          {me.role === "ADMIN"
            ? "Who checked in at the clinic today — organized by the clinic's timezone."
            : "Check in when you arrive at the clinic and check out when you leave."}
        </p>
      </div>

      <AttendanceClient
        mode={me.role === "ADMIN" ? "admin" : "doctor"}
        doctorName={me.role === "DOCTOR" ? me.name : null}
        clinicId={clinicId}
        initialToday={initialToday}
        initialHistory={initialHistory}
        initialTeam={initialTeam}
      />
    </div>
  )
}