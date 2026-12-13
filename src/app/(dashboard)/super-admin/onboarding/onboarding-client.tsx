"use client"

// src/app/(dashboard)/super-admin/onboarding/onboarding-client.tsx
//
// Super Admin list + management of Doctor Onboarding Requests.
// The secure link is displayed exactly ONCE (at creation / regeneration) —
// the database stores only its SHA-256 hash, so "copy link" after the fact
// is intentionally impossible. Use "Regenerate link" to issue a new one.

import { useState, useMemo } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Separator } from "@/components/ui/separator"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Plus, Search, MoreHorizontal, Eye, Ban, RefreshCw, Clock, Trash2, KeyRound,
  Copy, CheckCircle2, ExternalLink, AlertTriangle, Loader2, Link2,
} from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { differenceInDays, format } from "date-fns"
import {
  createOnboardingRequest,
  listOnboardingRequests,
  revokeOnboardingLink,
  extendOnboardingLink,
  regenerateOnboardingLink,
  deleteOnboardingRequest,
  type OnboardingRequestListItem,
} from "@/lib/actions/onboarding"
import { ManualProvisioningDialog } from "@/components/super-admin/onboarding/manual-provisioning-dialog"

interface Stats {
  total: number; notStarted: number; inProgress: number
  submitted: number; submittedIncomplete: number
  underReview: number; approved: number; activated: number
}

const STATUS_TABS = [
  { key: "ALL", label: "All" },
  { key: "NOT_STARTED", label: "Not Started" },
  { key: "IN_PROGRESS", label: "In Progress" },
  { key: "SUBMITTED", label: "Submitted" },
  { key: "SUBMITTED_INCOMPLETE", label: "Incomplete" },
  { key: "UNDER_REVIEW", label: "Under Review" },
  { key: "APPROVED", label: "Approved" },
  { key: "ACTIVATED", label: "Activated" },
] as const

function statusBadge(status: string) {
  const map: Record<string, string> = {
    NOT_STARTED: "border-gray-400/30 text-gray-500 bg-gray-500/10",
    IN_PROGRESS: "border-[#6B9CFF]/30 text-[#6B9CFF] bg-[#6B9CFF]/10",
    SUBMITTED: "border-[#5BC0BE]/30 text-[#5BC0BE] bg-[#5BC0BE]/10",
    SUBMITTED_INCOMPLETE: "border-[#F4B860]/30 text-[#F4B860] bg-[#F4B860]/10",
    UNDER_REVIEW: "border-[#A78BFA]/30 text-[#A78BFA] bg-[#A78BFA]/10",
    APPROVED: "border-[#6BCB77]/30 text-[#6BCB77] bg-[#6BCB77]/10",
    ACTIVATED: "border-[#6BCB77]/40 text-[#6BCB77] bg-[#6BCB77]/20",
  }
  return map[status] || "border-border text-muted-foreground"
}

function humanStatus(status: string) {
  return status.replaceAll("_", " ").toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

// ─── CREATE REQUEST DIALOG (link shown once) ─────────────────────

function CreateRequestDialog({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState("")
  const [doctorName, setDoctorName] = useState("")
  const [contactEmail, setContactEmail] = useState("")
  const [contactPhone, setContactPhone] = useState("")
  const [specialty, setSpecialty] = useState("")
  const [notes, setNotes] = useState("")
  const [linkValidDays, setLinkValidDays] = useState(14)
  const [created, setCreated] = useState<{ url: string; expiresAt: string; doctorName: string } | null>(null)
  const [copied, setCopied] = useState(false)

  const fullUrl = created
    ? `${typeof window !== "undefined" ? window.location.origin : ""}${created.url}`
    : ""

  const handleCreate = async () => {
    setError("")
    setSubmitting(true)
    try {
      const res = await createOnboardingRequest({
        doctorName, contactEmail, contactPhone, specialty, notes, linkValidDays,
      })
      if (res.success && res.data) {
        setCreated({ url: res.data.url, expiresAt: res.data.expiresAt, doctorName: res.data.doctorName })
        onCreated()
      } else {
        setError(res.error || "Failed to create the request.")
      }
    } finally {
      setSubmitting(false)
    }
  }

  const copyLink = async () => {
    await navigator.clipboard.writeText(fullUrl)
    setCopied(true)
    toast.success("Secure link copied")
    setTimeout(() => setCopied(false), 2000)
  }

  const closeAndReset = () => {
    setOpen(false)
    setTimeout(() => {
      setCreated(null); setDoctorName(""); setContactEmail(""); setContactPhone("")
      setSpecialty(""); setNotes(""); setError(""); setCopied(false)
    }, 200)
  }

  return (
    <Dialog open={open} onOpenChange={(v) => (v ? setOpen(v) : closeAndReset())}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="mr-2 h-4 w-4" /> New Onboarding Request
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        {!created ? (
          <>
            <DialogHeader>
              <DialogTitle>New Doctor Onboarding Request</DialogTitle>
              <DialogDescription>
                Generates a unique secure link for the doctor. Share it with them manually —
                it is shown only once.
              </DialogDescription>
            </DialogHeader>
            {error && (
              <div className="p-3 rounded-xl bg-[#EF6B6B]/5 border border-[#EF6B6B]/20 text-sm text-[#EF6B6B]">
                {error}
              </div>
            )}
            <div className="space-y-4 py-1">
              <div>
                <Label htmlFor="ob-name">Doctor Name *</Label>
                <Input id="ob-name" className="mt-1.5" value={doctorName} onChange={(e) => setDoctorName(e.target.value)} placeholder="Dr. Sara Ahmed" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="ob-email">Contact Email <span className="text-muted-foreground font-normal">(optional)</span></Label>
                  <Input id="ob-email" type="email" dir="ltr" className="mt-1.5" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="doctor@example.com" />
                </div>
                <div>
                  <Label htmlFor="ob-phone">Contact Phone <span className="text-muted-foreground font-normal">(optional)</span></Label>
                  <Input id="ob-phone" dir="ltr" className="mt-1.5" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} placeholder="+20 10 1234 5678" />
                </div>
              </div>
              <div>
                <Label htmlFor="ob-specialty">Specialty <span className="text-muted-foreground font-normal">(optional)</span></Label>
                <Input id="ob-specialty" className="mt-1.5" value={specialty} onChange={(e) => setSpecialty(e.target.value)} placeholder="Cardiology" />
              </div>
              <div>
                <Label htmlFor="ob-notes">Internal Notes <span className="text-muted-foreground font-normal">(optional — never shown to the doctor)</span></Label>
                <Textarea id="ob-notes" className="mt-1.5" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Context for the team reviewing this request" />
              </div>
              <div>
                <Label>Link Validity</Label>
                <div className="grid grid-cols-4 gap-2 mt-1.5">
                  {[7, 14, 30, 90].map((d) => (
                    <Button key={d} type="button" variant={linkValidDays === d ? "default" : "outline"} size="sm" className="text-xs h-9" onClick={() => setLinkValidDays(d)}>
                      {d} days
                    </Button>
                  ))}
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={closeAndReset} disabled={submitting}>Cancel</Button>
              <Button onClick={handleCreate} disabled={submitting || doctorName.trim().length < 2} isLoading={submitting}>
                {submitting ? "Generating..." : "Generate Secure Link"}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-[#6BCB77]">
                <CheckCircle2 className="h-5 w-5" /> Secure Link Generated
              </DialogTitle>
              <DialogDescription>
                Copy the link now and send it to Dr. {created.doctorName} yourself (WhatsApp,
                phone, or in person). For security, the link can never be displayed again.
              </DialogDescription>
            </DialogHeader>
            <div className="p-3 rounded-xl bg-[#F4B860]/5 border border-[#F4B860]/20 flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 text-[#F4B860] mt-0.5 shrink-0" />
              <p className="text-xs text-[#F4B860] leading-relaxed">
                Shown <span className="font-bold">only once</span>. If it is lost, use
                &quot;Regenerate link&quot; on the request — the old link stops working.
              </p>
            </div>
            <div className="flex items-center gap-2 p-3 rounded-xl bg-muted/40 border border-border/50">
              <Link2 className="h-4 w-4 text-muted-foreground shrink-0" />
              <p className="flex-1 text-xs font-mono text-foreground truncate" dir="ltr">{fullUrl}</p>
              <Button size="sm" variant="outline" className="h-8 shrink-0" onClick={copyLink}>
                <Copy className="h-3.5 w-3.5 mr-1" /> {copied ? "Copied!" : "Copy"}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Valid until <span className="font-semibold text-foreground">{format(new Date(created.expiresAt), "MMM d, yyyy")}</span> ·
              the doctor saves progress on the same link and can resume anytime.
            </p>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => window.open(fullUrl, "_blank")}
              >
                <ExternalLink className="h-4 w-4 mr-1.5" /> Preview
              </Button>
              <Button onClick={closeAndReset}>Done</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

// ─── MAIN LIST ────────────────────────────────────────────────────

export function OnboardingClient({
  initialRequests,
  initialStats,
}: {
  initialRequests: OnboardingRequestListItem[]
  initialStats: Stats | null
}) {
  const router = useRouter()
  const [requests, setRequests] = useState(initialRequests)
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<string>("ALL")
  const [loadingAction, setLoadingAction] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<OnboardingRequestListItem | null>(null)

  const reload = async () => {
    // Re-fetch through the server action for instant feedback (the page also
    // re-renders on router.refresh()).
    const fresh = await listOnboardingRequests()
    setRequests(fresh)
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return requests.filter((r) => {
      const matchesSearch =
        !q ||
        r.doctorName.toLowerCase().includes(q) ||
        (r.contactEmail || "").toLowerCase().includes(q) ||
        (r.contactPhone || "").includes(q)
      const matchesStatus = statusFilter === "ALL" || r.status === statusFilter
      return matchesSearch && matchesStatus
    })
  }, [requests, search, statusFilter])

  const daysLeft = (iso: string) => differenceInDays(new Date(iso), new Date())
  const isExpired = (r: OnboardingRequestListItem) => daysLeft(r.tokenExpiresAt) < 0
  const isRevoked = (r: OnboardingRequestListItem) => !!r.revokedAt

  const handleAction = async (id: string, fn: () => Promise<{ success: boolean; error?: string; message?: string }>) => {
    setLoadingAction(id)
    const res = await fn()
    setLoadingAction(null)
    if (res.success) {
      toast.success(res.message || "Done")
      await reload()
    } else {
      toast.error(res.error || "Action failed")
    }
  }

  const statsCards = initialStats ? [
    { label: "Total", value: initialStats.total, color: "text-foreground", bg: "bg-muted/40" },
    { label: "In Progress", value: initialStats.inProgress, color: "text-[#6B9CFF]", bg: "bg-[#6B9CFF]/5 border-[#6B9CFF]/15" },
    { label: "Submitted", value: initialStats.submitted + initialStats.submittedIncomplete, color: "text-[#5BC0BE]", bg: "bg-[#5BC0BE]/5 border-[#5BC0BE]/15" },
    { label: "Under Review", value: initialStats.underReview, color: "text-[#A78BFA]", bg: "bg-[#A78BFA]/5 border-[#A78BFA]/15" },
    { label: "Approved", value: initialStats.approved, color: "text-[#6BCB77]", bg: "bg-[#6BCB77]/5 border-[#6BCB77]/15" },
    { label: "Activated", value: initialStats.activated, color: "text-[#6BCB77]", bg: "bg-[#6BCB77]/10 border-[#6BCB77]/25" },
  ] : []

  return (
    <div className="space-y-6">
      {/* Stats */}
      {statsCards.length > 0 && (
        <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
          {statsCards.map((s) => (
            <div key={s.label} className={cn("p-4 rounded-2xl border", s.bg)}>
              <p className={cn("text-xl md:text-2xl font-extrabold", s.color)}>{s.value}</p>
              <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mt-0.5">{s.label}</p>
            </div>
          ))}
        </div>
      )}

      <Card className="premium-card border-none">
        <CardContent className="p-6">
          {/* Toolbar */}
          <div className="flex flex-col xl:flex-row gap-4 mb-6">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by doctor name, email, or phone..."
                className="pl-10 bg-background h-10"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <CreateRequestDialog onCreated={reload} />
          </div>

          {/* Status filter tabs */}
          <div className="flex flex-wrap gap-1.5 mb-5">
            {STATUS_TABS.map((t) => (
              <Button
                key={t.key}
                variant={statusFilter === t.key ? "default" : "ghost"}
                size="sm"
                className="text-xs h-8 rounded-lg"
                onClick={() => setStatusFilter(t.key)}
              >
                {t.label}
              </Button>
            ))}
          </div>

          {/* Table */}
          <div className="relative w-full overflow-auto rounded-xl border border-border/50">
            <table className="w-full caption-bottom text-sm">
              <thead className="[&_tr]:border-b bg-muted/30">
                <tr>
                  <th className="h-11 px-4 text-left align-middle font-medium text-muted-foreground text-xs uppercase tracking-wider">Doctor</th>
                  <th className="h-11 px-4 text-left align-middle font-medium text-muted-foreground text-xs uppercase tracking-wider">Status</th>
                  <th className="h-11 px-4 text-left align-middle font-medium text-muted-foreground text-xs uppercase tracking-wider hidden md:table-cell">Completion</th>
                  <th className="h-11 px-4 text-left align-middle font-medium text-muted-foreground text-xs uppercase tracking-wider hidden lg:table-cell">Link</th>
                  <th className="h-11 px-4 text-right align-middle font-medium text-muted-foreground text-xs uppercase tracking-wider w-[60px]"></th>
                </tr>
              </thead>
              <tbody>
                {filtered.length > 0 ? filtered.map((r) => {
                  const expired = isExpired(r)
                  const revoked = isRevoked(r)
                  return (
                    <tr
                      key={r.id}
                      onClick={() => router.push(`/super-admin/onboarding/${r.id}`)}
                      className="border-b transition-colors hover:bg-muted/20 group cursor-pointer"
                    >
                      <td className="p-4 align-middle">
                        <div className="flex items-center gap-3">
                          <div className="p-2 bg-muted rounded-lg h-9 w-9 flex items-center justify-center border border-border/50">
                            <KeyRound className="h-4 w-4 text-muted-foreground" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-foreground group-hover:text-[#6B9CFF] transition-colors truncate">{r.doctorName}</p>
                            <p className="text-xs text-muted-foreground truncate">
                              {r.contactEmail || r.contactPhone || "No contact info"}
                              {r.specialty ? ` · ${r.specialty}` : ""}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="p-4 align-middle">
                        <div className="flex flex-col gap-1">
                          <Badge variant="outline" className={cn("text-[10px] w-fit font-bold", statusBadge(r.status))}>
                            {humanStatus(r.status)}
                          </Badge>
                          {r.isPartialSubmission && (
                            <Badge variant="outline" className="text-[10px] w-fit font-bold border-[#F4B860]/30 text-[#F4B860] bg-[#F4B860]/10">
                              Partial
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="p-4 align-middle hidden md:table-cell">
                        <div className="flex items-center gap-2">
                          <div className="w-24 h-1.5 rounded-full bg-muted overflow-hidden">
                            <div className={cn("h-full rounded-full", r.completionPercent === 100 ? "bg-[#6BCB77]" : "bg-[#6B9CFF]")} style={{ width: `${r.completionPercent}%` }} />
                          </div>
                          <span className="text-xs font-bold text-muted-foreground">{r.completionPercent}%</span>
                        </div>
                      </td>
                      <td className="p-4 align-middle hidden lg:table-cell">
                        {revoked ? (
                          <span className="text-xs font-semibold text-[#EF6B6B]">Revoked</span>
                        ) : expired ? (
                          <span className="text-xs font-semibold text-[#EF6B6B]">Expired</span>
                        ) : (
                          <span className="text-xs text-muted-foreground">{daysLeft(r.tokenExpiresAt)} days left</span>
                        )}
                        <p className="text-[10px] text-muted-foreground/70 mt-0.5">
                          {r.accessCount > 0 ? `opened ${r.accessCount}×` : "never opened"}
                        </p>
                      </td>
                      <td className="p-4 align-middle text-right" onClick={(e) => e.stopPropagation()}>
                        <DropdownMenu>
                          <DropdownMenuTrigger className="h-8 w-8 p-0 flex items-center justify-center rounded-lg hover:bg-accent transition-colors">
                            {loadingAction === r.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreHorizontal className="h-4 w-4" />}
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-56">
                            <DropdownMenuItem className="cursor-pointer" onClick={() => router.push(`/super-admin/onboarding/${r.id}`)}>
                              <Eye className="mr-2 h-4 w-4" /> Review Answers
                            </DropdownMenuItem>
                            {(r.status === "SUBMITTED" || r.status === "SUBMITTED_INCOMPLETE" || r.status === "APPROVED") && (
                              <ManualProvisioningDialog
                                triggerLabel="Provision Account"
                                triggerVariant="ghost"
                                triggerSize="sm"
                                triggerClassName="w-full justify-start px-2 text-sm cursor-pointer"
                                prefill={{
                                  clinicName: r.doctorName ? `${r.doctorName.replace(/^Dr\.?\s*/i, "")} Clinic` : "",
                                  doctorName: r.doctorName,
                                  doctorEmail: r.contactEmail || "",
                                  specialty: r.specialty || "",
                                }}
                                onboardingRequestId={r.id}
                                onProvisioned={reload}
                              />
                            )}
                            <DropdownMenuSeparator />
                            {!revoked && !expired && r.status !== "ACTIVATED" && (
                              <DropdownMenuItem className="cursor-pointer" disabled={loadingAction === r.id}
                                onClick={() => handleAction(r.id, () => extendOnboardingLink(r.id, 14))}>
                                <Clock className="mr-2 h-4 w-4" /> Extend +14 days
                              </DropdownMenuItem>
                            )}
                            {!revoked && r.status !== "ACTIVATED" && !r.submittedAt && (
                              <DropdownMenuItem className="cursor-pointer" disabled={loadingAction === r.id}
                                onClick={() => handleAction(r.id, () => revokeOnboardingLink(r.id))}>
                                <Ban className="mr-2 h-4 w-4 text-[#EF6B6B]" /> <span className="text-[#EF6B6B]">Revoke Link</span>
                              </DropdownMenuItem>
                            )}
                            {!revoked && !r.submittedAt && (
                              <RegenerateMenuItem requestId={r.id} disabled={loadingAction === r.id} onDone={reload} />
                            )}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className="text-[#EF6B6B] cursor-pointer focus:text-[#EF6B6B]" disabled={loadingAction === r.id || r.status === "ACTIVATED"}
                              onClick={() => setDeleteTarget(r)}>
                              <Trash2 className="mr-2 h-4 w-4" /> Delete Request
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    </tr>
                  )
                }) : (
                  <tr>
                    <td colSpan={5} className="h-32 text-center text-muted-foreground">
                      No onboarding requests found. Create one and share the secure link with the doctor.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Delete confirmation */}
      <Dialog open={!!deleteTarget} onOpenChange={(v) => !v && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[#EF6B6B]">Delete Onboarding Request?</DialogTitle>
            <DialogDescription>
              This permanently removes {deleteTarget?.doctorName}&apos;s questionnaire and answers.
              The doctor&apos;s link will stop working immediately.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button
              variant="destructive"
              disabled={loadingAction === deleteTarget?.id}
              onClick={async () => {
                if (!deleteTarget) return
                const target = deleteTarget
                await handleAction(target.id, () => deleteOnboardingRequest(target.id))
                setDeleteTarget(null)
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// Regenerate keeps the "shown once" contract: opens a small dialog that
// displays the fresh link once.
function RegenerateMenuItem({ requestId, disabled, onDone }: { requestId: string; disabled?: boolean; onDone: () => void }) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<{ url: string; expiresAt: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState("")

  const fullUrl = result
    ? `${typeof window !== "undefined" ? window.location.origin : ""}${result.url}`
    : ""

  const handleRegenerate = async () => {
    setLoading(true)
    setError("")
    const res = await regenerateOnboardingLink(requestId)
    setLoading(false)
    if (res.success && res.data) {
      setResult(res.data)
      onDone()
    } else {
      setError(res.error || "Failed to regenerate.")
      // show the error inside the dialog instead of the menu
      setOpen(true)
    }
  }

  return (
    <>
      <DropdownMenuItem
        className="cursor-pointer"
        disabled={disabled}
        onSelect={(e) => {
          e.preventDefault()
          setOpen(true)
        }}
      >
        <RefreshCw className="mr-2 h-4 w-4" /> Regenerate Link
      </DropdownMenuItem>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          {!result ? (
            <>
              <DialogHeader>
                <DialogTitle>Regenerate Secure Link</DialogTitle>
                <DialogDescription>
                  A new link will be generated and the previous one will stop working
                  immediately. The saved draft and progress are kept.
                </DialogDescription>
              </DialogHeader>
              {error && <p className="text-sm text-[#EF6B6B]">{error}</p>}
              <DialogFooter>
                <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
                <Button onClick={handleRegenerate} disabled={loading} isLoading={loading}>
                  {loading ? "Generating..." : "Generate New Link"}
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-[#6BCB77]">
                  <CheckCircle2 className="h-5 w-5" /> New Link Ready
                </DialogTitle>
                <DialogDescription>Copy it now — shown only once.</DialogDescription>
              </DialogHeader>
              <div className="flex items-center gap-2 p-3 rounded-xl bg-muted/40 border border-border/50">
                <Link2 className="h-4 w-4 text-muted-foreground shrink-0" />
                <p className="flex-1 text-xs font-mono text-foreground truncate" dir="ltr">{fullUrl}</p>
                <Button size="sm" variant="outline" className="h-8 shrink-0"
                  onClick={async () => {
                    await navigator.clipboard.writeText(fullUrl)
                    setCopied(true)
                    toast.success("Secure link copied")
                    setTimeout(() => setCopied(false), 2000)
                  }}>
                  <Copy className="h-3.5 w-3.5 mr-1" /> {copied ? "Copied!" : "Copy"}
                </Button>
              </div>
              <DialogFooter>
                <Button onClick={() => { setOpen(false); setTimeout(() => setResult(null), 200) }}>Done</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}