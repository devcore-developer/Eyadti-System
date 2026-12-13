"use client"

// src/components/super-admin/onboarding/manual-provisioning-dialog.tsx
//
// TASK 1 UI — Manual clinic account credential provisioning.
// Can be embedded anywhere in the Super Admin dashboard (clinics list,
// clinic wizard, onboarding review page — see `prefill` and `onboardRequestId`).
//
// The entered credentials are shown ONCE on a dedicated success screen with
// copy actions. The plaintext password only ever lives in this component's
// state between form submit and the success screen — it is never persisted,
// logged, or sent anywhere else.

import { useState, useMemo } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import { Separator } from "@/components/ui/separator"
import {
  CheckCircle2, Copy, Eye, EyeOff, KeyRound, Mail, Building2,
  ExternalLink, AlertTriangle, RefreshCw, Wand2, User,
} from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { provisionClinicAccount } from "@/lib/actions/manual-provisioning"
import { getAllPlans } from "@/lib/actions/super-admin"
import type { ProvisionedAccountInfo } from "@/lib/actions/manual-provisioning"

interface PlanOption {
  id: string
  name: string
  slug: string
  monthlyPrice: number
}

interface Props {
  triggerLabel?: string
  triggerClassName?: string
  triggerVariant?: "default" | "outline" | "ghost" | "secondary"
  triggerSize?: "default" | "sm" | "lg" | "icon"
  prefill?: {
    clinicName?: string
    doctorName?: string
    doctorEmail?: string
    specialty?: string
    clinicPhone?: string
    clinicAddress?: string
    clinicCity?: string
  }
  onboardingRequestId?: string
  onProvisioned?: (clinicId: string) => void
}

// ── Client-side strong password generator (crypto random, no server call) ──
function generateStrongPassword(): string {
  const charset = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*"
  const array = new Uint32Array(16)
  crypto.getRandomValues(array)
  let out = ""
  for (let i = 0; i < array.length; i++) out += charset[array[i] % charset.length]
  // guarantee at least one of each required class
  if (!/[A-Z]/.test(out)) out = "N" + out.slice(1)
  if (!/[a-z]/.test(out)) out = out.slice(0, 8) + "x" + out.slice(9)
  if (!/[0-9]/.test(out)) out = out.slice(0, 12) + "7" + out.slice(13)
  if (!/[^A-Za-z0-9]/.test(out)) out = out.slice(0, 14) + "!" + out.slice(15)
  return out
}

function passwordStrength(password: string): { score: number; label: string; className: string } {
  let score = 0
  if (password.length >= 8) score++
  if (password.length >= 12) score++
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++
  if (/[0-9]/.test(password)) score++
  if (/[^A-Za-z0-9]/.test(password)) score++
  if (score <= 2) return { score, label: "Weak", className: "bg-[#EF6B6B]" }
  if (score <= 3) return { score, label: "Fair", className: "bg-[#F4B860]" }
  if (score <= 4) return { score, label: "Good", className: "bg-[#6B9CFF]" }
  return { score, label: "Strong", className: "bg-[#6BCB77]" }
}

function CopyField({ label, value, icon: Icon, mono = true }: { label: string; value: string; icon?: React.ElementType; mono?: boolean }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      toast.success(`${label} copied`)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error("Could not copy — please copy manually")
    }
  }
  return (
    <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-muted/40 border border-border/50">
      <div className="flex items-center gap-2.5 min-w-0">
        {Icon && <Icon className="h-4 w-4 text-muted-foreground shrink-0" />}
        <div className="min-w-0">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">{label}</p>
          <p className={cn("text-sm font-bold text-foreground truncate", mono && "font-mono")}>{value}</p>
        </div>
      </div>
      <Button type="button" variant="outline" size="sm" className="h-8 shrink-0" onClick={copy}>
        <Copy className="h-3.5 w-3.5 mr-1" />
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  )
}

export function ManualProvisioningDialog({
  triggerLabel = "Provision Account",
  triggerClassName,
  triggerVariant = "outline",
  triggerSize = "default",
  prefill,
  onboardingRequestId,
  onProvisioned,
}: Props) {
  const [open, setOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [result, setResult] = useState<ProvisionedAccountInfo | null>(null)
  const [error, setError] = useState<string>("")
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})

  const [clinicName, setClinicName] = useState(prefill?.clinicName ?? "")
  const [doctorName, setDoctorName] = useState(prefill?.doctorName ?? "")
  const [doctorEmail, setDoctorEmail] = useState(prefill?.doctorEmail ?? "")
  const [specialty, setSpecialty] = useState(prefill?.specialty ?? "")
  const [clinicPhone, setClinicPhone] = useState(prefill?.clinicPhone ?? "")
  const [clinicAddress, setClinicAddress] = useState(prefill?.clinicAddress ?? "")
  const [clinicCity, setClinicCity] = useState(prefill?.clinicCity ?? "")
  const [password, setPassword] = useState("")
  const [planId, setPlanId] = useState("")
  const [plans, setPlans] = useState<PlanOption[]>([])
  const [plansLoaded, setPlansLoaded] = useState(false)

  const strength = useMemo(() => passwordStrength(password), [password])

  const loadPlans = async () => {
    if (plansLoaded) return
    const data = (await getAllPlans()) as PlanOption[]
    setPlans(data || [])
    setPlansLoaded(true)
  }

  const resetForm = () => {
    setResult(null)
    setError("")
    setFieldErrors({})
    setPassword("")
    if (!prefill?.clinicName) setClinicName("")
    if (!prefill?.doctorName) setDoctorName("")
    if (!prefill?.doctorEmail) setDoctorEmail("")
  }

  const handleSubmit = async () => {
    setError("")
    setFieldErrors({})
    setSubmitting(true)
    try {
      const response = await provisionClinicAccount({
        clinicName,
        doctorName,
        doctorEmail,
        password,
        specialty,
        clinicPhone,
        clinicAddress,
        clinicCity,
        planId,
        onboardingRequestId: onboardingRequestId ?? "",
      })
      if (response.success && response.data) {
        setResult(response.data)
        onProvisioned?.(response.data.clinicId)
      } else {
        setError(response.error || "Provisioning failed.")
        if (response.fieldErrors) setFieldErrors(response.fieldErrors)
      }
    } catch {
      setError("An unexpected error occurred. Nothing was created.")
    } finally {
      setSubmitting(false)
    }
  }

  const fieldError = (name: string) =>
    fieldErrors[name]?.[0] ? (
      <p className="text-xs text-[#EF6B6B] mt-1">{fieldErrors[name][0]}</p>
    ) : null

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v)
        if (!v) resetForm()
        else loadPlans()
      }}
    >
      <DialogTrigger asChild>
        <Button variant={triggerVariant} size={triggerSize} className={triggerClassName}>
          <KeyRound className="mr-2 h-4 w-4" />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        {!result ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-[#6B9CFF]" />
                Manual Account Provisioning
              </DialogTitle>
              <DialogDescription>
                Create the clinic and the doctor account with credentials you set yourself.
                No email is sent — you deliver the credentials to the doctor manually.
              </DialogDescription>
            </DialogHeader>

            {error && (
              <div className="p-3 rounded-xl bg-[#EF6B6B]/5 border border-[#EF6B6B]/20 text-sm text-[#EF6B6B] flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-5 py-1">
              {/* Clinic info */}
              <div className="space-y-3">
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
                  <Building2 className="h-3.5 w-3.5" /> Clinic Information
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <Label htmlFor="mp-clinic-name">Clinic Name *</Label>
                    <Input id="mp-clinic-name" className="mt-1.5" value={clinicName} onChange={(e) => setClinicName(e.target.value)} placeholder="e.g., Dr. Ahmed Dental Clinic" />
                    {fieldError("clinicName")}
                  </div>
                  <div>
                    <Label htmlFor="mp-phone">Clinic Phone <span className="text-muted-foreground font-normal">(optional)</span></Label>
                    <Input id="mp-phone" className="mt-1.5" value={clinicPhone} onChange={(e) => setClinicPhone(e.target.value)} placeholder="+20 10 1234 5678" />
                  </div>
                  <div>
                    <Label htmlFor="mp-city">City <span className="text-muted-foreground font-normal">(optional)</span></Label>
                    <Input id="mp-city" className="mt-1.5" value={clinicCity} onChange={(e) => setClinicCity(e.target.value)} placeholder="Cairo" />
                  </div>
                  <div className="sm:col-span-2">
                    <Label htmlFor="mp-address">Address <span className="text-muted-foreground font-normal">(optional)</span></Label>
                    <Input id="mp-address" className="mt-1.5" value={clinicAddress} onChange={(e) => setClinicAddress(e.target.value)} placeholder="Street, district" />
                  </div>
                </div>
              </div>

              <Separator />

              {/* Doctor account */}
              <div className="space-y-3">
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
                  <User className="h-3.5 w-3.5" /> Doctor Account
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="mp-doctor-name">Doctor Name *</Label>
                    <Input id="mp-doctor-name" className="mt-1.5" value={doctorName} onChange={(e) => setDoctorName(e.target.value)} placeholder="Dr. Ahmed Mohamed" />
                    {fieldError("doctorName")}
                  </div>
                  <div>
                    <Label htmlFor="mp-specialty">Specialty <span className="text-muted-foreground font-normal">(optional)</span></Label>
                    <Input id="mp-specialty" className="mt-1.5" value={specialty} onChange={(e) => setSpecialty(e.target.value)} placeholder="Dermatology" />
                  </div>
                  <div className="sm:col-span-2">
                    <Label htmlFor="mp-email">Doctor Email (login) *</Label>
                    <Input id="mp-email" type="email" dir="ltr" className="mt-1.5" value={doctorEmail} onChange={(e) => setDoctorEmail(e.target.value)} placeholder="doctor@example.com" />
                    {fieldError("doctorEmail")}
                  </div>
                </div>
              </div>

              <Separator />

              {/* Credentials */}
              <div className="space-y-3">
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
                  <KeyRound className="h-3.5 w-3.5" /> Initial Password
                </p>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Input
                      id="mp-password"
                      type={showPassword ? "text" : "password"}
                      dir="ltr"
                      className="mt-0 pr-10 font-mono"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Set the initial password (min 8 characters)"
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-0 h-10"
                    onClick={() => { setPassword(generateStrongPassword()); setShowPassword(true) }}
                  >
                    <Wand2 className="h-4 w-4 mr-1.5" /> Generate
                  </Button>
                </div>
                {fieldError("password")}
                {password && (
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                      <div className={cn("h-full rounded-full transition-all", strength.className)} style={{ width: `${(strength.score / 5) * 100}%` }} />
                    </div>
                    <span className="text-xs font-semibold text-muted-foreground w-12">{strength.label}</span>
                  </div>
                )}
                <p className="text-[11px] text-muted-foreground">
                  The password is hashed with bcrypt before storage and is displayed only once after creation.
                  The doctor signs in with it on the regular login page and can change it later.
                </p>
              </div>

              <Separator />

              {/* Subscription */}
              <div className="space-y-3">
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Subscription (optional)</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="mp-plan">Plan</Label>
                    <select
                      id="mp-plan"
                      value={planId}
                      onChange={(e) => setPlanId(e.target.value)}
                      className="mt-1.5 flex h-10 w-full rounded-[12px] border border-input bg-card px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:border-[#6B9CFF]"
                    >
                      <option value="">No plan — standard 7-day trial</option>
                      {plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {p.monthlyPrice} EGP/mo
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-end">
                    <p className="text-[11px] text-muted-foreground">
                      Leave empty to start the clinic on the standard 7-day trial, exactly like self-signup.
                      You can renew or change the plan later from the clinic page.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button variant="ghost" onClick={() => setOpen(false)} disabled={submitting}>Cancel</Button>
              <Button
                onClick={handleSubmit}
                disabled={submitting || !clinicName || !doctorName || !doctorEmail || password.length < 8}
                isLoading={submitting}
              >
                {submitting ? "Creating account..." : "Create Clinic & Account"}
              </Button>
            </DialogFooter>
          </>
        ) : (
          /* ── SUCCESS SCREEN — credentials shown ONCE ── */
          <div className="space-y-5">
            <div className="flex flex-col items-center text-center pt-2">
              <div className="relative">
                <div className="w-16 h-16 rounded-full bg-[#6BCB77]/10 flex items-center justify-center">
                  <CheckCircle2 className="h-10 w-10 text-[#6BCB77]" strokeWidth={1.5} />
                </div>
                <div className="absolute inset-0 rounded-full border-4 border-[#6BCB77]/30 animate-ping opacity-50" />
              </div>
              <h3 className="text-xl font-extrabold mt-4">Account Created Successfully</h3>
              <p className="text-sm text-muted-foreground mt-1">
                {result.clinicName} is ready. Deliver these credentials to the doctor manually —
                no email was sent.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-[#F4B860]/5 border border-[#F4B860]/20 flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 text-[#F4B860] mt-0.5 shrink-0" />
              <p className="text-xs text-[#F4B860] leading-relaxed">
                This screen is shown <span className="font-bold">only once</span>. The password is stored
                hashed and cannot be retrieved again. Copy everything now.
              </p>
            </div>

            <div className="space-y-2.5">
              <CopyField label="Clinic" value={result.clinicName} icon={Building2} mono={false} />
              <CopyField label="Doctor name" value={doctorName} icon={User} mono={false} />
              <CopyField label="Email (login)" value={result.doctorEmail} icon={Mail} />
              <CopyField label="Initial password" value={result.temporaryPassword} icon={KeyRound} />
              <CopyField label="Login page" value={`${typeof window !== "undefined" ? window.location.origin : ""}${result.loginUrl}`} icon={ExternalLink} mono={false} />
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-muted/40 border border-border/50">
              <div>
                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Subscription</p>
                <div className="flex items-center gap-2 mt-0.5">
                  <Badge variant="outline" className={cn(
                    "text-[10px] font-bold",
                    result.subscriptionStatus === "ACTIVE" && "border-[#6BCB77]/30 text-[#6BCB77] bg-[#6BCB77]/10",
                    result.subscriptionStatus === "TRIAL" && "border-[#6B9CFF]/30 text-[#6B9CFF] bg-[#6B9CFF]/10"
                  )}>
                    {result.subscriptionStatus}
                  </Badge>
                  {result.planName && <span className="text-xs text-muted-foreground">{result.planName}</span>}
                  <span className="text-xs text-muted-foreground">
                    until {new Date(result.subscriptionEndDate!).toLocaleDateString()}
                  </span>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.open(`/super-admin/clinics/${result.clinicId}`, "_blank")}
              >
                Open clinic <ExternalLink className="h-3.5 w-3.5 ml-1" />
              </Button>
            </div>

            <DialogFooter className="gap-2">
              <Button variant="ghost" onClick={resetForm} disabled={submitting}>
                <RefreshCw className="h-4 w-4 mr-1.5" /> Provision another
              </Button>
              <Button onClick={() => setOpen(false)}>Done</Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}