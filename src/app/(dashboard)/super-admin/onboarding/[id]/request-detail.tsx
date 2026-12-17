"use client"

// src/app/(dashboard)/super-admin/onboarding/[id]/request-detail.tsx
//
// Review screen for a single Doctor Onboarding Request.
// Shows exactly what the doctor submitted — empty answers are shown as
// "Not provided" (never invented), missing sections are flagged, and the
// Super Admin can move the request through the review lifecycle and then
// start the Smart Setup flow (Setup Clinic) which opens the existing
// Create Clinic wizard pre-filled from this submission (SMART SETUP).

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import {
  ArrowLeft, Building2, User, Palette, Clock, Wallet, Users, Settings2,
  CheckCircle2, AlertCircle, Wand2, ClipboardList,
  Eye, Ban, FileWarning, ExternalLink, MessageSquareText,
} from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { format } from "date-fns"
import type { OnboardingRequestListItem } from "@/lib/actions/onboarding"
import { updateOnboardingReview } from "@/lib/actions/onboarding"
import type { OnboardingDraft } from "@/lib/validations/onboarding"
import {
  ONBOARDING_SECTIONS,
  getSectionLabel,
  isSectionFilled,
  type OnboardingSection,
} from "@/lib/onboarding/completion"

type DetailRequest = OnboardingRequestListItem & {
  draftData: unknown
  provisionedClinicName: string | null
  currentStep: number
  maxStepReached: number
}

// ── Small rendering helpers ──────────────────────────────────────

function Row({ label, value }: { label: string; value?: string | number | null }) {
  const empty = value === null || value === undefined || String(value).trim() === ""
  return (
    <div className="flex items-start justify-between gap-6 py-2.5 border-b border-border/40 last:border-0">
      <span className="text-xs font-semibold text-muted-foreground shrink-0">{label}</span>
      {empty ? (
        <Badge variant="outline" className="text-[10px] shrink-0 border-dashed text-muted-foreground/60">
          Not provided
        </Badge>
      ) : (
        <span className="text-sm font-medium text-foreground text-right break-words">{String(value)}</span>
      )}
    </div>
  )
}

function SectionCard({
  sectionKey,
  icon: Icon,
  title,
  filled,
  children,
}: {
  sectionKey: OnboardingSection
  icon: React.ElementType
  title: string
  filled: boolean
  children: React.ReactNode
}) {
  return (
    <Card className={cn("premium-card border", !filled && "border-dashed border-[#F4B860]/40")}>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={cn("p-2 rounded-xl", filled ? "bg-[#6B9CFF]/10" : "bg-muted")}>
              <Icon className={cn("h-4 w-4", filled ? "text-[#6B9CFF]" : "text-muted-foreground")} />
            </div>
            <CardTitle className="text-sm font-bold">{title}</CardTitle>
          </div>
          {filled ? (
            <Badge variant="outline" className="text-[10px] border-[#6BCB77]/30 text-[#6BCB77] bg-[#6BCB77]/10">
              <CheckCircle2 className="h-3 w-3 mr-1" /> Provided
            </Badge>
          ) : (
            <Badge variant="outline" className="text-[10px] border-[#F4B860]/30 text-[#F4B860] bg-[#F4B860]/10">
              <FileWarning className="h-3 w-3 mr-1" /> Empty
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="pt-0">{children}</CardContent>
    </Card>
  )
}

// ── Status timeline ──────────────────────────────────────────────

const LIFECYCLE = ["NOT_STARTED", "IN_PROGRESS", "SUBMITTED", "UNDER_REVIEW", "APPROVED", "ACTIVATED"] as const

function statusIndex(status: string): number {
  if (status === "SUBMITTED_INCOMPLETE") return 2
  const idx = LIFECYCLE.indexOf(status as (typeof LIFECYCLE)[number])
  return idx === -1 ? 0 : idx
}

function StatusTimeline({ status }: { status: string }) {
  const current = statusIndex(status)
  return (
    <div className="flex items-center overflow-x-auto pb-1">
      {LIFECYCLE.map((step, i) => {
        const done = i < current
        const active = i === current
        return (
          <div key={step} className="flex items-center shrink-0">
            <div className="flex flex-col items-center gap-1">
              <div
                className={cn(
                  "w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold transition-all",
                  done && "bg-[#6BCB77] text-white",
                  active && "bg-[#6B9CFF] text-white ring-4 ring-[#6B9CFF]/15",
                  !done && !active && "bg-muted text-muted-foreground border"
                )}
              >
                {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : i + 1}
              </div>
              <span className={cn("text-[9px] font-bold uppercase tracking-wide whitespace-nowrap", active ? "text-[#6B9CFF]" : "text-muted-foreground")}>
                {step.replaceAll("_", " ")}
              </span>
            </div>
            {i < LIFECYCLE.length - 1 && <div className={cn("w-6 lg:w-10 h-0.5 mx-1", i < current ? "bg-[#6BCB77]" : "bg-border")} />}
          </div>
        )
      })}
    </div>
  )
}

// ── Main view ────────────────────────────────────────────────────

export function RequestDetailView({ request, draft }: { request: DetailRequest; draft: OnboardingDraft | null }) {
  const router = useRouter()
  const [reviewNotes, setReviewNotes] = useState(request.reviewNotes || "")
  const [loading, setLoading] = useState<string | null>(null)
  const [showSetup, setShowSetup] = useState(false)

  // ✨ Smart Setup: نفس البوابة السابقة — الطلب لازم يكون مُرسل وغير مُفعّل
  const canSetup =
    request.status === "SUBMITTED" ||
    request.status === "SUBMITTED_INCOMPLETE" ||
    request.status === "UNDER_REVIEW" ||
    request.status === "APPROVED"

  const handleReview = async (action: "START_REVIEW" | "APPROVE" | "REQUEST_CHANGES") => {
    setLoading(action)
    const res = await updateOnboardingReview({ requestId: request.id, action, reviewNotes })
    setLoading(null)
    if (res.success) {
      toast.success(res.message || "Updated")
      router.refresh()
    } else {
      toast.error(res.error || "Action failed")
    }
  }

  const missing = request.missingSections || []
  const prefills = {
    clinicName: draft?.clinic?.name || (request.doctorName ? `${request.doctorName.replace(/^Dr\.?\s*/i, "")} Clinic` : ""),
    doctorName: draft?.doctor?.name || request.doctorName,
    doctorEmail: draft?.doctor?.email || request.contactEmail || "",
    specialty: draft?.doctor?.specialty || draft?.clinic?.specialty || request.specialty || "",
    clinicPhone: draft?.clinic?.phone || request.contactPhone || "",
    clinicAddress: draft?.clinic?.address || "",
    clinicCity: draft?.clinic?.city || "",
  }

  const linkState = request.revokedAt
    ? { label: "Revoked", className: "text-[#EF6B6B]" }
    : new Date(request.tokenExpiresAt) < new Date()
      ? { label: "Expired", className: "text-[#EF6B6B]" }
      : { label: `${Math.max(0, Math.round((new Date(request.tokenExpiresAt).getTime() - Date.now()) / 86400000))} days left`, className: "text-muted-foreground" }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <Button variant="ghost" size="icon" className="rounded-xl shrink-0" onClick={() => router.push("/super-admin/onboarding")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-3">
              {request.doctorName}
              <Badge variant="outline" className="text-[10px] font-bold">{request.status.replaceAll("_", " ")}</Badge>
              {request.isPartialSubmission && (
                <Badge variant="outline" className="text-[10px] font-bold border-[#F4B860]/30 text-[#F4B860] bg-[#F4B860]/10">
                  Partial Submission
                </Badge>
              )}
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              {request.contactEmail || "no email"} · {request.contactPhone || "no phone"}
              {request.specialty ? ` · ${request.specialty}` : ""}
            </p>
          </div>
        </div>
        {request.provisionedClinicId ? (
          <Button variant="outline" onClick={() => window.open(`/super-admin/clinics/${request.provisionedClinicId}`, "_blank")}>
            <ExternalLink className="h-4 w-4 mr-2" />
            Open {request.provisionedClinicName || "created clinic"}
          </Button>
        ) : canSetup ? (
          <Button onClick={() => setShowSetup(true)}>
            <Wand2 className="h-4 w-4 mr-2" /> Setup Clinic
          </Button>
        ) : null}
      </div>

      {/* Lifecycle + meta */}
      <Card className="premium-card border-none">
        <CardContent className="p-5 space-y-4">
          <StatusTimeline status={request.status} />
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-muted/30">
              <p className="text-muted-foreground font-semibold">Created</p>
              <p className="font-bold mt-0.5">{format(new Date(request.createdAt), "MMM d, yyyy")}</p>
            </div>
            <div className="p-3 rounded-xl bg-muted/30">
              <p className="text-muted-foreground font-semibold">Submitted</p>
              <p className="font-bold mt-0.5">
                {request.submittedAt ? format(new Date(request.submittedAt), "MMM d, yyyy") : "—"}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-muted/30">
              <p className="text-muted-foreground font-semibold">Completion</p>
              <div className="flex items-center gap-2 mt-1">
                <div className="w-16 h-1.5 rounded-full bg-background overflow-hidden">
                  <div className={cn("h-full rounded-full", request.completionPercent === 100 ? "bg-[#6BCB77]" : "bg-[#6B9CFF]")} style={{ width: `${request.completionPercent}%` }} />
                </div>
                <span className="font-bold">{request.completionPercent}%</span>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-muted/30">
              <p className="text-muted-foreground font-semibold">Secure Link</p>
              <p className={cn("font-bold mt-0.5", linkState.className)}>{linkState.label}</p>
              <p className="text-[10px] text-muted-foreground/70 mt-0.5">opened {request.accessCount}×</p>
            </div>
          </div>
          {missing.length > 0 && (
            <div className="p-3 rounded-xl bg-[#F4B860]/5 border border-[#F4B860]/20 flex items-start gap-2.5">
              <AlertCircle className="h-4 w-4 text-[#F4B860] mt-0.5 shrink-0" />
              <div className="text-xs text-[#F4B860]">
                <span className="font-bold">Sections the doctor left empty:</span>{" "}
                {missing.map((m) => getSectionLabel(m as OnboardingSection)).join(", ")}.
                These are intentionally empty — the doctor was not required to fill them.
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Submitted answers ── */}
      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard sectionKey="clinic" icon={Building2} title="Clinic Information" filled={isSectionFilled(draft, "clinic")}>
          <Row label="Clinic name" value={draft?.clinic?.name} />
          <Row label="Specialty" value={draft?.clinic?.specialty} />
          <Row label="Address" value={draft?.clinic?.address} />
          <Row label="City" value={draft?.clinic?.city} />
          <Row label="Phone" value={draft?.clinic?.phone} />
          <Row label="WhatsApp" value={draft?.clinic?.whatsapp} />
          <Row label="Email" value={draft?.clinic?.email} />
          <Row label="Website" value={draft?.clinic?.website} />
          <Row label="Location URL" value={draft?.clinic?.locationUrl} />
          <Row label="Tax number" value={draft?.clinic?.taxNumber} />
          <Row label="Notes" value={draft?.clinic?.additionalNotes} />
        </SectionCard>

        <SectionCard sectionKey="doctor" icon={User} title="Doctor Profile" filled={isSectionFilled(draft, "doctor")}>
          <Row label="Name" value={draft?.doctor?.name} />
          <Row label="Specialty" value={draft?.doctor?.specialty} />
          <Row label="Degree" value={draft?.doctor?.degree} />
          <Row label="Years of experience" value={draft?.doctor?.yearsOfExperience} />
          <Row label="Phone" value={draft?.doctor?.phone} />
          <Row label="Email" value={draft?.doctor?.email} />
          <Row label="Bio" value={draft?.doctor?.bio} />
        </SectionCard>

        <SectionCard sectionKey="branding" icon={Palette} title="Clinic Branding" filled={isSectionFilled(draft, "branding")}>
          {draft?.branding?.logoUrl ? (
            <div className="flex items-center gap-4 mb-2 p-3 rounded-xl bg-muted/30">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={draft.branding.logoUrl} alt="Clinic logo" className="w-14 h-14 rounded-xl object-cover border bg-white" />
              <div className="min-w-0">
                <p className="text-xs font-bold">Logo uploaded</p>
                <p className="text-[10px] text-muted-foreground truncate" dir="ltr">{draft.branding.logoUrl}</p>
              </div>
            </div>
          ) : (
            <Row label="Logo" value={null} />
          )}
          <Row label="Primary color" value={draft?.branding?.primaryColor} />
          <Row label="Secondary color" value={draft?.branding?.secondaryColor} />
          <Row label="Style preference" value={draft?.branding?.stylePreference} />
        </SectionCard>

        <SectionCard sectionKey="workingHours" icon={Clock} title="Working Hours" filled={isSectionFilled(draft, "workingHours")}>
          {(draft?.workingHours?.days?.length ?? 0) > 0 ? (
            <div className="space-y-1 mb-2">
              {(draft?.workingHours?.days ?? []).map((d, i) => (
                <div key={i} className="flex items-center justify-between py-1.5 px-3 rounded-lg bg-muted/30 text-sm">
                  <span className="font-medium">{["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d.dayOfWeek] ?? d.dayOfWeek}</span>
                  <span className="text-xs text-muted-foreground">
                    {d.isClosed ? "Closed" : `${d.startTime || "?"} — ${d.endTime || "?"}`}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <Row label="Working days" value={null} />
          )}
          <Row label="Breaks" value={draft?.workingHours?.breakTime} />
          <Row label="Holidays" value={draft?.workingHours?.holidays} />
          <Row label="Notes" value={draft?.workingHours?.notes} />
        </SectionCard>

        <SectionCard sectionKey="services" icon={Wallet} title="Services & Pricing" filled={isSectionFilled(draft, "services")}>
          {(draft?.services?.items?.length ?? 0) > 0 ? (
            <div className="space-y-1 mb-2">
              {(draft?.services?.items ?? []).map((s, i) => (
                <div key={i} className="flex items-center justify-between py-2 px-3 rounded-lg bg-muted/30">
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{s.name || "Unnamed service"}</p>
                    {s.category && <p className="text-[10px] text-muted-foreground">{s.category}</p>}
                  </div>
                  <span className="text-xs font-bold text-muted-foreground shrink-0 ml-3">{s.price || "—"}</span>
                </div>
              ))}
            </div>
          ) : (
            <Row label="Services" value={null} />
          )}
          <Row label="Notes" value={draft?.services?.notes} />
        </SectionCard>

        <SectionCard sectionKey="staff" icon={Users} title="Staff & Team" filled={isSectionFilled(draft, "staff")}>
          <Row label="Expected team size" value={draft?.staff?.expectedTeamSize} />
          {(draft?.staff?.members?.length ?? 0) > 0 && (
            <div className="space-y-1 mt-1 mb-2">
              {(draft?.staff?.members ?? []).map((m, i) => (
                <div key={i} className="flex items-center justify-between py-2 px-3 rounded-lg bg-muted/30">
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{m.role || "Role not specified"}</p>
                    {m.name && <p className="text-[10px] text-muted-foreground">{m.name}</p>}
                  </div>
                  {m.count && <span className="text-xs font-bold text-muted-foreground shrink-0 ml-3">×{m.count}</span>}
                </div>
              ))}
            </div>
          )}
          <Row label="Notes" value={draft?.staff?.notes} />
        </SectionCard>

        <SectionCard sectionKey="preferences" icon={Settings2} title="Clinic Preferences" filled={isSectionFilled(draft, "preferences")}>
          <Row
            label="Payment workflow"
            value={
              draft?.preferences?.paymentWorkflow
                ? draft.preferences.paymentWorkflow.replaceAll("_", " ").toLowerCase()
                : null
            }
          />
          <Row
            label="Online booking"
            value={draft?.preferences?.enableOnlineBooking === null || draft?.preferences?.enableOnlineBooking === undefined
              ? null
              : draft.preferences.enableOnlineBooking ? "Enabled" : "Disabled"}
          />
          <Row
            label="Waiting room display"
            value={draft?.preferences?.waitingRoomDisplay === null || draft?.preferences?.waitingRoomDisplay === undefined
              ? null
              : draft.preferences.waitingRoomDisplay ? "Enabled" : "Disabled"}
          />
          <Row
            label="Queue management"
            value={draft?.preferences?.queueManagement === null || draft?.preferences?.queueManagement === undefined
              ? null
              : draft.preferences.queueManagement ? "Enabled" : "Disabled"}
          />
          <Row label="Default appointment duration" value={draft?.preferences?.defaultAppointmentDuration} />
          <Row label="Patient registration preference" value={draft?.preferences?.patientRegistration} />
          <Row label="Other preferences" value={draft?.preferences?.otherPreferences} />
        </SectionCard>
      </div>

      {/* ── Review panel ── */}
      {request.submittedAt && request.status !== "ACTIVATED" && (
        <Card className="premium-card border-none">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <MessageSquareText className="h-4 w-4 text-[#A78BFA]" /> Review Decision
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="text-xs font-semibold text-muted-foreground mb-1.5">Internal review notes (optional)</p>
              <Textarea
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="Anything the team should know before setting up the clinic — e.g., call the doctor to confirm the pricing list."
                className="min-h-[80px]"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {request.status !== "UNDER_REVIEW" && request.status !== "APPROVED" && (
                <Button variant="outline" disabled={loading !== null} onClick={() => handleReview("START_REVIEW")} isLoading={loading === "START_REVIEW"}>
                  <Eye className="h-4 w-4 mr-2" /> Start Review
                </Button>
              )}
              {request.status !== "APPROVED" && (
                <Button className="bg-[#6BCB77] hover:bg-[#6BCB77]/90 text-white" disabled={loading !== null} onClick={() => handleReview("APPROVE")} isLoading={loading === "APPROVE"}>
                  <CheckCircle2 className="h-4 w-4 mr-2" /> Approve
                </Button>
              )}
              <Button variant="outline" disabled={loading !== null} onClick={() => handleReview("REQUEST_CHANGES")} isLoading={loading === "REQUEST_CHANGES"}>
                <Ban className="h-4 w-4 mr-2" /> Ask Doctor for Changes
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              &quot;Ask Doctor for Changes&quot; returns the request to IN_PROGRESS — regenerate the
              secure link from the requests list so the doctor can update their answers.
              Reviewing never creates an account or activates anything.
            </p>
          </CardContent>
        </Card>
      )}

      {request.status === "ACTIVATED" && (
        <Card className="premium-card border-none bg-[#6BCB77]/5 border border-[#6BCB77]/20">
          <CardContent className="p-5 flex items-center gap-4">
            <div className="p-2.5 rounded-xl bg-[#6BCB77]/15">
              <ClipboardList className="h-5 w-5 text-[#6BCB77]" />
            </div>
            <div className="flex-1">
              <p className="text-sm font-bold">Request completed</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Set up as {request.provisionedClinicName || request.provisionedClinicId} on{" "}
                {request.activatedAt ? format(new Date(request.activatedAt), "MMM d, yyyy") : "—"}.
                This record is kept for the audit trail.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── ✨ Smart Setup: تأكيد "Setup Clinic" → فتح المعالج الحالي مملوء من الاستبيان ── */}
      <Dialog open={showSetup} onOpenChange={setShowSetup}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Setup Clinic From This Request</DialogTitle>
            <DialogDescription>
              Opens the existing clinic setup wizard with everything Dr. {request.doctorName} submitted
              already filled in. You review and edit it, complete only the missing mandatory fields
              (plan, emails, initial passwords) and confirm. The doctor never has to provide the same
              information twice — and no email or invitation is sent to anyone.
            </DialogDescription>
          </DialogHeader>
          <div className="p-4 rounded-xl bg-muted/30 border border-border/50 space-y-2 text-sm">
            <p className="flex justify-between gap-4">
              <span className="text-muted-foreground">Clinic name</span>
              <span className="font-semibold">{prefills.clinicName || "—"}</span>
            </p>
            <p className="flex justify-between gap-4">
              <span className="text-muted-foreground">Doctor profile</span>
              <span className="font-semibold">{prefills.doctorName || "—"}{prefills.specialty ? ` · ${prefills.specialty}` : ""}</span>
            </p>
            <p className="flex justify-between gap-4">
              <span className="text-muted-foreground">Sections provided</span>
              <span className="font-semibold">
                {7 - missing.length}/7 · completion {request.completionPercent}%
              </span>
            </p>
            {missing.length > 0 && (
              <p className="text-xs text-[#F4B860]">
                Left empty by the doctor (stays empty — you complete manually if needed):{" "}
                {missing.map((m) => getSectionLabel(m as OnboardingSection)).join(", ")}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowSetup(false)}>Cancel</Button>
            <Button
              onClick={() => router.push(`/super-admin/clinics/new?onboarding=${request.id}`)}
              className="bg-[#6B9CFF] hover:bg-[#6B9CFF]/90 text-white gap-2"
            >
              <Wand2 className="h-4 w-4" /> Continue to Setup Clinic
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}