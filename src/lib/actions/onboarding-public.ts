// src/lib/actions/onboarding-public.ts
//
// Doctor Onboarding Portal — PUBLIC side server actions.
// These run WITHOUT a session: every single operation is gated by the
// secret token from the URL. Security rules implemented here:
//
//   1. The raw token is validated on EVERY operation (format + SHA-256
//      hash lookup + expiry + revocation), server-side.
//   2. Every operation is restricted to exactly the onboarding request
//      the token belongs to — nothing else is readable or writable.
//   3. Rate limiting on all public endpoints (per IP + operation).
//   4. All submitted data passes zod validation; unknown keys are
//      stripped; empty answers stay empty (never invented).
//   5. Logo uploads: type + size validated, uploaded to an isolated
//      Cloudinary folder per request.
//   6. No clinic records, user records, or Super Admin data are ever
//      returned to the public side.
//   7. Submission never creates accounts, clinics, subscriptions, or
//      emails — it is an information-collection step only.

"use server"

import { prisma } from "@/lib/db"
import { revalidatePath } from "next/cache"
import { v2 as cloudinary } from "cloudinary"
import type { ActionResult } from "@/types"
import {
  onboardingDraftSchema,
  saveOnboardingDraftSchema,
  type OnboardingDraft,
} from "@/lib/validations/onboarding"
import {
  getCompletionPercent,
  getMissingSections,
} from "@/lib/onboarding/completion"
import {
  checkRateLimit,
  getOnboardingClientIp,
  hashOnboardingToken,
  isValidTokenFormat,
  ONBOARDING_RATE_LIMITS,
} from "@/lib/services/onboarding-security"
import { notifySuperAdmin } from "@/lib/notifications/super-admin-notifier"

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
})

const MAX_DRAFT_JSON_BYTES = 128 * 1024

// ─── Shared token gate ────────────────────────────────────────────

type TokenGate =
  | { ok: true; request: {
      id: string
      status: string
      doctorName: string
      draftData: unknown
      currentStep: number
      maxStepReached: number
      tokenExpiresAt: Date
    } }
  | { ok: false; reason: "INVALID" | "EXPIRED" | "REVOKED" | "ACTIVATED" }

async function gateByToken(rawToken: string): Promise<TokenGate> {
  if (!rawToken || !isValidTokenFormat(rawToken)) return { ok: false, reason: "INVALID" }

  const tokenHash = hashOnboardingToken(rawToken)
  const request = await prisma.doctorOnboardingRequest.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      status: true,
      doctorName: true,
      draftData: true,
      currentStep: true,
      maxStepReached: true,
      tokenExpiresAt: true,
      revokedAt: true,
    },
  })

  if (!request) return { ok: false, reason: "INVALID" }
  if (request.revokedAt) return { ok: false, reason: "REVOKED" }
  if (request.status === "ACTIVATED") return { ok: false, reason: "ACTIVATED" }
  if (request.tokenExpiresAt < new Date()) return { ok: false, reason: "EXPIRED" }

  return { ok: true, request }
}

async function guardPublicRateLimit(operation: "READ" | "WRITE"): Promise<ActionResult<never> | null> {
  const ip = await getOnboardingClientIp()
  const limits = ONBOARDING_RATE_LIMITS[operation]
  const result = checkRateLimit(`onboarding:${operation}:${ip}`, limits.maxHits, limits.windowMs)
  if (!result.allowed) {
    return {
      success: false,
      error: `Too many requests. Please try again in ${result.retryAfterSeconds} seconds.`,
    }
  }
  return null
}

// ─── Resolve access (used by /onboard/[token] page) ──────────────

export async function resolveOnboardingAccess(rawToken: string): Promise<
  | {
      ok: true
      doctorName: string
      status: string
      draft: OnboardingDraft | null
      currentStep: number
      maxStepReached: number
      expiresAt: string
      completionPercent: number
      missingSections: string[]
    }
  | { ok: false; reason: "INVALID" | "EXPIRED" | "REVOKED" | "ACTIVATED" }
> {
  const rate = await guardPublicRateLimit("READ")
  if (rate) return { ok: false, reason: "INVALID" } // never leak reason details to abusive callers

  const gate = await gateByToken(rawToken)
  if (!gate.ok) return { ok: false, reason: gate.reason }

  // Track access for the admin review screen (best-effort, never blocks)
  try {
    await prisma.doctorOnboardingRequest.update({
      where: { id: gate.request.id },
      data: { lastAccessedAt: new Date(), accessCount: { increment: 1 } },
    })
  } catch {
    // ignore — access tracking must never break the wizard
  }

  const draftParsed = onboardingDraftSchema.safeParse(gate.request.draftData)
  const draft = draftParsed.success ? (draftParsed.data as OnboardingDraft) : null

  return {
    ok: true,
    doctorName: gate.request.doctorName,
    status: gate.request.status,
    draft,
    currentStep: gate.request.currentStep,
    maxStepReached: gate.request.maxStepReached,
    expiresAt: gate.request.tokenExpiresAt.toISOString(),
    completionPercent: getCompletionPercent(draft),
    missingSections: getMissingSections(draft),
  }
}

// ─── Save draft (Save & Resume — server-side persistence) ────────

export async function saveOnboardingDraft(input: {
  token: string
  draft: unknown
  currentStep?: number
}): Promise<ActionResult<{ savedAt: string; completionPercent: number }>> {
  const rate = await guardPublicRateLimit("WRITE")
  if (rate) return { success: false, error: rate.error }

  const validated = saveOnboardingDraftSchema.safeParse(input)
  if (!validated.success) {
    return { success: false, error: "Invalid draft payload." }
  }

  const gate = await gateByToken(validated.data.token)
  if (!gate.ok) return { success: false, error: errorForReason(gate.reason) }

  // Only NOT_STARTED / IN_PROGRESS requests accept edits.
  if (gate.request.status !== "NOT_STARTED" && gate.request.status !== "IN_PROGRESS") {
    return {
      success: false,
      error: "This form was already submitted. Contact Nexora to request changes.",
    }
  }

  const draft = validated.data.draft as OnboardingDraft
  const jsonSize = JSON.stringify(draft ?? {}).length
  if (jsonSize > MAX_DRAFT_JSON_BYTES) {
    return { success: false, error: "Draft is too large. Please shorten long text fields." }
  }

  const step = Math.max(0, Math.floor(validated.data.currentStep ?? 0))
  const completion = getCompletionPercent(draft)
  const missing = getMissingSections(draft)

  const updated = await prisma.doctorOnboardingRequest.update({
    where: { id: gate.request.id },
    data: {
      draftData: (draft ?? {}) as object,
      currentStep: step,
      maxStepReached: Math.max(gate.request.maxStepReached, step),
      completionPercent: completion,
      missingSections: missing,
      status: "IN_PROGRESS",
    },
  })

  return {
    success: true,
    message: "Progress saved.",
    data: { savedAt: updated.updatedAt.toISOString(), completionPercent: completion },
  }
}

// ─── Submit (complete or incomplete — never blocks on missing data) ──

export async function submitOnboarding(input: {
  token: string
  draft: unknown
}): Promise<
  ActionResult<{
    requestId: string
    status: "SUBMITTED" | "SUBMITTED_INCOMPLETE"
    completionPercent: number
    missingSections: string[]
  }>
> {
  const rate = await guardPublicRateLimit("WRITE")
  if (rate) return { success: false, error: rate.error }

  const validated = saveOnboardingDraftSchema.safeParse(input)
  if (!validated.success) {
    return { success: false, error: "Invalid submission payload." }
  }

  const gate = await gateByToken(validated.data.token)
  if (!gate.ok) return { success: false, error: errorForReason(gate.reason) }

  if (gate.request.status !== "NOT_STARTED" && gate.request.status !== "IN_PROGRESS") {
    return {
      success: false,
      error: "This form was already submitted. Contact Nexora to request changes.",
    }
  }

  const draft = validated.data.draft as OnboardingDraft
  const jsonSize = JSON.stringify(draft ?? {}).length
  if (jsonSize > MAX_DRAFT_JSON_BYTES) {
    return { success: false, error: "Submission is too large. Please shorten long text fields." }
  }

  const completion = getCompletionPercent(draft)
  const missing = getMissingSections(draft)
  const isComplete = missing.length === 0

  // NOTE: an incomplete submission is a first-class outcome — it is stored,
  // flagged, and clearly shown to the Super Admin during review. Empty
  // answers remain empty. Nothing is auto-filled or assumed.
  const status: "SUBMITTED" | "SUBMITTED_INCOMPLETE" = isComplete
    ? "SUBMITTED"
    : "SUBMITTED_INCOMPLETE"

  const updated = await prisma.doctorOnboardingRequest.update({
    where: { id: gate.request.id },
    data: {
      draftData: (draft ?? {}) as object,
      currentStep: validated.data.currentStep ?? 0,
      completionPercent: completion,
      missingSections: missing,
      status,
      submittedAt: new Date(),
      isPartialSubmission: !isComplete,
    },
  })

  await prisma.auditLog.create({
    data: {
      clinicId: "SYSTEM",
      action: "ONBOARDING_FORM_SUBMITTED",
      entityType: "ONBOARDING_REQUEST",
      entityId: updated.id,
      newValues: { status, completionPercent: completion, missingSections: missing },
    },
  })

  await notifySuperAdmin(
    "ONBOARDING_FORM_SUBMITTED",
    isComplete ? "Onboarding Form Submitted" : "Onboarding Form Submitted (Incomplete)",
    `Dr. ${gate.request.doctorName} submitted the onboarding form (${
      isComplete ? "all sections filled" : `${missing.length} section(s) left empty`
    }).`,
    undefined,
    `/super-admin/onboarding/${updated.id}`
  )

  revalidatePath("/super-admin/onboarding")

  return {
    success: true,
    message: "Submission received.",
    data: {
      requestId: updated.id,
      status,
      completionPercent: completion,
      missingSections: missing,
    },
  }
}

// ─── Logo upload (branding step) ─────────────────────────────────

const ALLOWED_LOGO_TYPES = ["image/jpeg", "image/png", "image/webp"]
const MAX_LOGO_BYTES = 2 * 1024 * 1024

export async function uploadOnboardingLogo(
  token: string,
  formData: FormData
): Promise<ActionResult<{ url: string }>> {
  const rate = await guardPublicRateLimit("WRITE")
  if (rate) return { success: false, error: rate.error }

  if (!token || !isValidTokenFormat(token)) {
    return { success: false, error: errorForReason("INVALID") }
  }

  const gate = await gateByToken(token)
  if (!gate.ok) return { success: false, error: errorForReason(gate.reason) }

  if (gate.request.status !== "NOT_STARTED" && gate.request.status !== "IN_PROGRESS") {
    return { success: false, error: "This form was already submitted. Logo upload is closed." }
  }

  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY) {
    return {
      success: false,
      error: "Image storage is not configured yet. You can continue without a logo.",
    }
  }

  const file = formData.get("file") as File | null
  if (!file || !(file instanceof File)) {
    return { success: false, error: "No file provided." }
  }
  if (!ALLOWED_LOGO_TYPES.includes(file.type)) {
    return { success: false, error: "Only JPG, PNG, or WebP images are allowed." }
  }
  if (file.size > MAX_LOGO_BYTES) {
    return { success: false, error: "Logo must be 2MB or smaller." }
  }

  try {
    const bytes = await file.arrayBuffer()
    const buffer = Buffer.from(bytes)

    const result = await new Promise((resolve, reject) => {
      cloudinary.uploader
        .upload_stream(
          {
            resource_type: "image",
            folder: `onboarding/${gate.request.id}`,
            public_id: `logo_${Date.now()}`,
          },
          (error, uploadResult) => {
            if (error) reject(error)
            else resolve(uploadResult)
          }
        )
        .end(buffer)
    })

    const uploadResult = result as { secure_url?: string }
    if (!uploadResult?.secure_url) {
      return { success: false, error: "Upload failed. Please try again." }
    }

    return { success: true, data: { url: uploadResult.secure_url } }
  } catch (error) {
    console.error("Onboarding logo upload error:", error)
    return { success: false, error: "Upload failed. Please try again." }
  }
}

// ─── Helpers ──────────────────────────────────────────────────────

function errorForReason(reason: "INVALID" | "EXPIRED" | "REVOKED" | "ACTIVATED"): string {
  switch (reason) {
    case "EXPIRED":
      return "This onboarding link has expired. Ask Nexora to send you a fresh link."
    case "REVOKED":
      return "This onboarding link was revoked. Ask Nexora to send you a new one."
    case "ACTIVATED":
      return "This onboarding request is already completed and activated."
    default:
      return "This onboarding link is invalid. Please check the link you received."
  }
}