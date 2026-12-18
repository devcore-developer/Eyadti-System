"use client"

// src/app/(dashboard)/attendance/attendance-client.tsx
//
// §3 — Doctor Attendance UI (doctor personal view + admin team view).
// Nexora visual identity: calm teal/blue palette, subtle shadows, clean
// spacing — consistent with the rest of the dashboard. Responsive: the team
// table scrolls horizontally inside its card on narrow screens.

import { useState, useTransition } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import {
  Clock, LogIn, LogOut, Loader2, Users, CalendarDays, Timer, CheckCircle2,
} from "lucide-react"
import type {
  AttendanceHistoryRow,
  MyAttendanceToday,
  TeamAttendanceRow,
} from "@/lib/actions/doctor-attendance"
import {
  checkInDoctor,
  checkOutDoctor,
  getMyAttendanceToday,
  getMyAttendanceHistory,
  getTeamAttendance,
} from "@/lib/actions/doctor-attendance"

interface Props {
  mode: "doctor" | "admin"
  doctorName: string | null
  clinicId: string
  initialToday: MyAttendanceToday | null
  initialHistory: AttendanceHistoryRow[]
  initialTeam: { date: string; rows: TeamAttendanceRow[] } | null
}

function formatDuration(minutes: number | null): string {
  if (minutes === null) return "—"
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`
}

function formatDateLabel(dateStr: string): string {
  // attendanceDate is always "YYYY-MM-DD" — format deterministically in UTC
  // to avoid server/client locale mismatches.
  const date = new Date(`${dateStr}T00:00:00Z`)
  return date.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  })
}

function clockLabel(iso: string | null): string {
  if (!iso) return "—"
  const date = new Date(iso)
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`
}

function StatusBadge({ status }: { status: "NOT_STARTED" | "OPEN" | "COMPLETED" }) {
  const map = {
    NOT_STARTED: "border-border/60 text-muted-foreground bg-muted/40",
    OPEN: "border-[#6B9CFF]/30 text-[#6B9CFF] bg-[#6B9CFF]/10",
    COMPLETED: "border-[#6BCB77]/30 text-[#6BCB77] bg-[#6BCB77]/10",
  } as const
  const label = { NOT_STARTED: "Not checked in", OPEN: "Checked in", COMPLETED: "Completed" }[status]
  return (
    <Badge className={cn("text-[10px] font-bold", map[status])}>{label}</Badge>
  )
}

function Badge({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center rounded-md border px-2 py-0.5", className)}>
      {children}
    </span>
  )
}

export function AttendanceClient({ mode, doctorName, initialToday, initialHistory, initialTeam }: Props) {
  const [today, setToday] = useState<MyAttendanceToday | null>(initialToday)
  const [history, setHistory] = useState<AttendanceHistoryRow[]>(initialHistory)
  const [team, setTeam] = useState<{ date: string; rows: TeamAttendanceRow[] } | null>(initialTeam)
  const [teamDate, setTeamDate] = useState(initialTeam?.date || "")
  const [pendingAction, setPendingAction] = useState<"in" | "out" | null>(null)
  const [, startTransition] = useTransition()

  // ── Doctor actions ──
  const handleCheckIn = async () => {
    if (pendingAction) return
    setPendingAction("in")
    const res = await checkInDoctor()
    setPendingAction(null)
    if (res.success && res.data) {
      setToday(res.data)
      toast.success(res.message || "Checked in")
      const refreshed = await getMyAttendanceHistory({ take: 30 })
      if (refreshed.success && refreshed.data) setHistory(refreshed.data)
    } else {
      toast.error(res.error || "Check-in failed")
    }
  }

  const handleCheckOut = async () => {
    if (pendingAction) return
    setPendingAction("out")
    const res = await checkOutDoctor()
    setPendingAction(null)
    if (res.success && res.data) {
      setToday(res.data)
      toast.success(res.message || "Checked out")
      const refreshed = await getMyAttendanceHistory({ take: 30 })
      if (refreshed.success && refreshed.data) setHistory(refreshed.data)
    } else {
      toast.error(res.error || "Check-out failed")
    }
  }

  const refreshToday = async () => {
    const res = await getMyAttendanceToday()
    if (res.success) setToday(res.data ?? null)
  }

  // ── Admin team view ──
  const loadTeamForDate = async (date: string) => {
    setTeamDate(date)
    startTransition(async () => {
      const res = await getTeamAttendance({ date: date || undefined })
      if (res.success && res.data) setTeam(res.data)
      else toast.error(res.error || "Could not load the team attendance")
    })
  }

  /* ── ADMIN: team overview ── */
  if (mode === "admin") {
    const rows = team?.rows ?? []
    const checkedIn = rows.filter((r) => r.status !== "NOT_STARTED").length
    return (
      <div className="space-y-5">
        <Card className="premium-card border-none">
          <CardHeader className="pb-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Users className="h-4 w-4 text-[#6B9CFF]" /> Team attendance
              </CardTitle>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                  <CalendarDays className="h-4 w-4" /> Day
                </label>
                <input
                  type="date"
                  value={teamDate}
                  onChange={(e) => loadTeamForDate(e.target.value)}
                  className="h-9 rounded-xl border border-input bg-background px-3 text-sm"
                />
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground mb-4">
              {teamDate ? formatDateLabel(teamDate) : "Today"} · {checkedIn}/{rows.length} doctor(s) have an attendance record.
            </p>
            <div className="relative w-full overflow-x-auto rounded-xl border border-border/50">
              <table className="w-full text-sm">
                <thead className="[&_tr]:border-b bg-muted/30">
                  <tr>
                    <th className="h-10 px-4 text-left font-medium text-muted-foreground text-xs uppercase tracking-wider">Doctor</th>
                    <th className="h-10 px-4 text-left font-medium text-muted-foreground text-xs uppercase tracking-wider">Check-in</th>
                    <th className="h-10 px-4 text-left font-medium text-muted-foreground text-xs uppercase tracking-wider">Check-out</th>
                    <th className="h-10 px-4 text-left font-medium text-muted-foreground text-xs uppercase tracking-wider">Duration</th>
                    <th className="h-10 px-4 text-left font-medium text-muted-foreground text-xs uppercase tracking-wider">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length > 0 ? rows.map((row) => (
                    <tr key={row.doctorId} className="border-b last:border-0 hover:bg-muted/10">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-foreground">{row.doctorName}</p>
                        {row.specialty && <p className="text-xs text-muted-foreground">{row.specialty}</p>}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs" dir="ltr">{clockLabel(row.checkInAt)}</td>
                      <td className="px-4 py-3 font-mono text-xs" dir="ltr">{clockLabel(row.checkOutAt)}</td>
                      <td className="px-4 py-3 text-xs font-semibold">{formatDuration(row.workedMinutes)}</td>
                      <td className="px-4 py-3"><StatusBadge status={row.status} /></td>
                    </tr>
                  )) : (
                    <tr>
                      <td colSpan={5} className="h-24 text-center text-muted-foreground">No active doctors in this clinic yet.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  /* ── DOCTOR: personal view ── */
  const status = today?.status ?? "NOT_STARTED"
  const canCheckIn = status === "NOT_STARTED"
  const canCheckOut = status === "OPEN"

  return (
    <div className="space-y-5">
      {/* Today card */}
      <Card className="premium-card border-none overflow-hidden">
        <CardContent className="p-0">
          <div className="p-6 flex flex-col md:flex-row md:items-center gap-6">
            <div className="flex-1 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-muted-foreground uppercase tracking-wider">
                <Clock className="h-4 w-4" /> Today
                {doctorName && <span className="text-foreground normal-case">— Dr. {doctorName}</span>}
              </div>
              <div className="grid grid-cols-3 gap-3 max-w-md">
                <div className="p-3 rounded-xl bg-muted/30 border border-border/50 text-center">
                  <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">In</p>
                  <p className="text-lg font-extrabold text-foreground mt-0.5 font-mono" dir="ltr">
                    {today?.checkInLabel || "—"}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-muted/30 border border-border/50 text-center">
                  <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Out</p>
                  <p className="text-lg font-extrabold text-foreground mt-0.5 font-mono" dir="ltr">
                    {today?.checkOutLabel || "—"}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-muted/30 border border-border/50 text-center">
                  <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider flex items-center justify-center gap-1">
                    <Timer className="h-3 w-3" /> Time
                  </p>
                  <p className="text-lg font-extrabold text-foreground mt-0.5" dir="ltr">
                    {formatDuration(today?.workedMinutes ?? null)}
                  </p>
                </div>
              </div>
              <StatusBadge status={status} />
            </div>

            <div className="flex md:flex-col gap-3 shrink-0">
              <Button
                onClick={handleCheckIn}
                disabled={!canCheckIn || pendingAction !== null}
                className="h-12 px-6 rounded-2xl text-white font-bold gap-2 bg-[#5BC0BE] hover:bg-[#5BC0BE]/90"
              >
                {pendingAction === "in" ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
                Check In
              </Button>
              <Button
                onClick={handleCheckOut}
                disabled={!canCheckOut || pendingAction !== null}
                variant="outline"
                className="h-12 px-6 rounded-2xl font-bold gap-2"
              >
                {pendingAction === "out" ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
                Check Out
              </Button>
            </div>
          </div>
          <div className="px-6 pb-4">
            <p className="text-[11px] text-muted-foreground">
              Attendance days follow the clinic&apos;s timezone — timestamps are recorded by the server the moment you press the button,
              and one check-in/check-out pair is allowed per day.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* History */}
      <Card className="premium-card border-none">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-bold flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#6BCB77]" /> Attendance history
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="relative w-full overflow-x-auto rounded-xl border border-border/50">
            <table className="w-full text-sm">
              <thead className="[&_tr]:border-b bg-muted/30">
                <tr>
                  <th className="h-10 px-4 text-left font-medium text-muted-foreground text-xs uppercase tracking-wider">Day</th>
                  <th className="h-10 px-4 text-left font-medium text-muted-foreground text-xs uppercase tracking-wider">Check-in</th>
                  <th className="h-10 px-4 text-left font-medium text-muted-foreground text-xs uppercase tracking-wider">Check-out</th>
                  <th className="h-10 px-4 text-left font-medium text-muted-foreground text-xs uppercase tracking-wider">Duration</th>
                  <th className="h-10 px-4 text-left font-medium text-muted-foreground text-xs uppercase tracking-wider">Status</th>
                </tr>
              </thead>
              <tbody>
                {history.length > 0 ? history.map((row) => (
                  <tr key={row.attendanceDate} className="border-b last:border-0 hover:bg-muted/10">
                    <td className="px-4 py-3 font-semibold text-foreground">{formatDateLabel(row.attendanceDate)}</td>
                    <td className="px-4 py-3 font-mono text-xs" dir="ltr">{clockLabel(row.checkInAt)}</td>
                    <td className="px-4 py-3 font-mono text-xs" dir="ltr">{clockLabel(row.checkOutAt)}</td>
                    <td className="px-4 py-3 text-xs font-semibold">{formatDuration(row.workedMinutes)}</td>
                    <td className="px-4 py-3"><StatusBadge status={row.status} /></td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan={5} className="h-24 text-center text-muted-foreground">
                      No attendance records yet — your check-ins will appear here.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            onClick={refreshToday}
            className="mt-3 text-xs font-semibold text-[#6B9CFF] hover:underline"
          >
            Refresh today&apos;s status
          </button>
        </CardContent>
      </Card>
    </div>
  )
}