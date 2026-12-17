// src/lib/actions/onboarding.ts
//
// Doctor Onboarding Portal — SUPER ADMIN side server actions.
//
// Part of the onboarding workflow described in the product spec:
//   Super Admin creates a request → shares the generated secure link
//   manually → the doctor fills the public questionnaire → Super Admin
//   reviews the answers → uses them while manually provisioning the real
//   clinic + doctor account (see src/lib/actions/manual-provisioning.ts).
//
// This file NEVER sends emails and NEVER creates clinics or accounts.
// Raw onboarding tokens are shown exactly once (at creation / regeneration)
// and are stored only as SHA-256 hashes.

"use server"

import { prisma } from "@/lib/db"
import { requireRole, AuthenticationError, AuthorizationError } from "@/lib/permissions"
import { revalidatePath } from "next/cache"
import type { ActionResult } from "@/types"
import {
  createOnboardingRequestSchema,
  updateOnboardingReviewSchema,
  onboardingDraftSchema,
  type OnboardingDraft,
} from "@/lib/validations/onboarding"
import { buildImportPreview, type OnboardingImportPreview } from "@/lib/onboarding/import-mapper"
import {
  generateOnboardingToken,
  hashOnboardingToken,
  logOnboardingAudit,
} from "@/lib/services/onboarding-security"
import { notifySuperAdmin } from "@/lib/notifications/super-admin-notifier"

const DEFAULT_LINK_DAYS = 14
const MAX_LINK_DAYS = 90

function handleAuthError<T = void>(error: unknown): ActionResult<T> {
  if (error instanceof AuthenticationError) return { success: false, error: error.message }
  if (error instanceof AuthorizationError) return { success: false, error: error.message }
  return { success: false, error: "An unexpected error occurred" }
}

function buildOnboardingUrl(rawToken: string): string {
  // The link is assembled from request headers so it matches the deployment host.
  // Headers may be unavailable in some contexts (e.g. cron) — fall back to a
  // relative marker the caller can resolve.
  return `/onboard/${rawToken}`
}

// ─── CREATE REQUEST ───────────────────────────────────────────────

export async function createOnboardingRequest(input: unknown): Promise<
  ActionResult<{ requestId: string; url: string; expiresAt: string; doctorName: string }>
> {
  try {
    const session = await requireRole("SUPER_ADMIN")

    const validated = createOnboardingRequestSchema.safeParse(input)
    if (!validated.success) {
      return {
        success: false,
        error: "Validation failed",
        fieldErrors: validated.error.flatten().fieldErrors as Record<string, string[]>,
      }
    }

    const { doctorName, contactEmail, contactPhone, specialty, notes, linkValidDays } =
      validated.data

    const days = Math.min(Math.max(linkValidDays || DEFAULT_LINK_DAYS, 1), MAX_LINK_DAYS)
    const rawToken = generateOnboardingToken()
    const tokenHash = hashOnboardingToken(rawToken)
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000)

    const request = await prisma.doctorOnboardingRequest.create({
      data: {
        doctorName,
        contactEmail: contactEmail || null,
        contactPhone: contactPhone || null,
        specialty: specialty || null,
        notes: notes || null,
        tokenHash,
        tokenExpiresAt: expiresAt,
        createdById: session.userId,
        status: "NOT_STARTED",
      },
    })

    await logOnboardingAudit({
      userId: session.userId,
      action: "ONBOARDING_REQUEST_CREATED",
      entityType: "ONBOARDING_REQUEST",
      entityId: request.id,
      newValues: { doctorName, contactEmail: contactEmail || null, linkValidDays: days },
    })

    await notifySuperAdmin(
      "ONBOARDING_REQUEST_CREATED",
      "Onboarding Link Created",
      `A secure onboarding link was created for Dr. ${doctorName}.`,
      undefined,
      `/super-admin/onboarding/${request.id}`
    )

    revalidatePath("/super-admin/onboarding")

    return {
      success: true,
      message: "Onboarding request created. Copy the secure link now — it is shown only once.",
      data: {
        requestId: request.id,
        url: buildOnboardingUrl(rawToken),
        expiresAt: expiresAt.toISOString(),
        doctorName,
      },
    }
  } catch (error) {
    return handleAuthError(error)
  }
}

// ─── LIST / STATS / DETAILS ───────────────────────────────────────

function serializeRequest(r: {
  id: string
  doctorName: string
  contactEmail: string | null
  contactPhone: string | null
  specialty: string | null
  notes: string | null
  status: string
  tokenExpiresAt: Date
  revokedAt: Date | null
  lastAccessedAt: Date | null
  accessCount: number
  completionPercent: number
  missingSections: string[]
  submittedAt: Date | null
  isPartialSubmission: boolean
  reviewedAt: Date | null
  reviewNotes: string | null
  provisionedClinicId: string | null
  activatedAt: Date | null
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: r.id,
    doctorName: r.doctorName,
    contactEmail: r.contactEmail,
    contactPhone: r.contactPhone,
    specialty: r.specialty,
    notes: r.notes,
    status: r.status as string,
    tokenExpiresAt: r.tokenExpiresAt.toISOString(),
    revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null,
    lastAccessedAt: r.lastAccessedAt ? r.lastAccessedAt.toISOString() : null,
    accessCount: r.accessCount,
    completionPercent: r.completionPercent,
    missingSections: r.missingSections,
    submittedAt: r.submittedAt ? r.submittedAt.toISOString() : null,
    isPartialSubmission: r.isPartialSubmission,
    reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
    reviewNotes: r.reviewNotes,
    provisionedClinicId: r.provisionedClinicId,
    activatedAt: r.activatedAt ? r.activatedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }
}

export type OnboardingRequestListItem = ReturnType<typeof serializeRequest>

export async function listOnboardingRequests(): Promise<OnboardingRequestListItem[]> {
  try {
    await requireRole("SUPER_ADMIN")
    const rows = await prisma.doctorOnboardingRequest.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
    })
    return rows.map(serializeRequest)
  } catch (error) {
    console.error("listOnboardingRequests error:", error)
    return []
  }
}

export async function getOnboardingRequestDetails(requestId: string) {
  try {
    await requireRole("SUPER_ADMIN")

    const request = await prisma.doctorOnboardingRequest.findUnique({
      where: { id: requestId },
    })
    if (!request) return null

    let provisionedClinicName: string | null = null
    if (request.provisionedClinicId) {
      const clinic = await prisma.clinic.findUnique({
        where: { id: request.provisionedClinicId },
        select: { name: true },
      })
      provisionedClinicName = clinic?.name || null
    }

    return {
      ...serializeRequest(request),
      draftData: request.draftData ?? null,
      provisionedClinicName,
      // Security: currentStep/maxStepReached are safe to expose to the admin UI
      currentStep: request.currentStep,
      maxStepReached: request.maxStepReached,
    }
  } catch (error) {
    console.error("getOnboardingRequestDetails error:", error)
    return null
  }
}

export async function getOnboardingStats() {
  try {
    await requireRole("SUPER_ADMIN")

    const [
      total,
      notStarted,
      inProgress,
      submitted,
      submittedIncomplete,
      underReview,
      approved,
      activated,
    ] = await Promise.all([
      prisma.doctorOnboardingRequest.count(),
      prisma.doctorOnboardingRequest.count({ where: { status: "NOT_STARTED" } }),
      prisma.doctorOnboardingRequest.count({ where: { status: "IN_PROGRESS" } }),
      prisma.doctorOnboardingRequest.count({ where: { status: "SUBMITTED" } }),
      prisma.doctorOnboardingRequest.count({ where: { status: "SUBMITTED_INCOMPLETE" } }),
      prisma.doctorOnboardingRequest.count({ where: { status: "UNDER_REVIEW" } }),
      prisma.doctorOnboardingRequest.count({ where: { status: "APPROVED" } }),
      prisma.doctorOnboardingRequest.count({ where: { status: "ACTIVATED" } }),
    ])

    return { total, notStarted, inProgress, submitted, submittedIncomplete, underReview, approved, activated }
  } catch (error) {
    console.error("getOnboardingStats error:", error)
    return null
  }
}

// ─── LINK MANAGEMENT (revoke / extend / regenerate) ──────────────

export async function revokeOnboardingLink(requestId: string): Promise<ActionResult> {
  try {
    const session = await requireRole("SUPER_ADMIN")

    const request = await prisma.doctorOnboardingRequest.findUnique({ where: { id: requestId } })
    if (!request) return { success: false, error: "Onboarding request not found." }
    if (request.revokedAt) return { success: false, error: "This link is already revoked." }
    if (request.status === "ACTIVATED") {
      return { success: false, error: "This request is already activated." }
    }

    await prisma.doctorOnboardingRequest.update({
      where: { id: requestId },
      data: { revokedAt: new Date() },
    })

    await logOnboardingAudit({
      userId: session.userId,
      action: "ONBOARDING_LINK_REVOKED",
      entityType: "ONBOARDING_REQUEST",
      entityId: requestId,
    })

    revalidatePath("/super-admin/onboarding")
    revalidatePath(`/super-admin/onboarding/${requestId}`)
    return { success: true, message: "Link revoked. The doctor can no longer access the form." }
  } catch (error) {
    return handleAuthError(error)
  }
}

export async function extendOnboardingLink(
  requestId: string,
  days: number
): Promise<ActionResult<{ expiresAt: string }>> {
  try {
    const session = await requireRole("SUPER_ADMIN")

    const safeDays = Math.min(Math.max(Math.floor(days) || DEFAULT_LINK_DAYS, 1), MAX_LINK_DAYS)

    const request = await prisma.doctorOnboardingRequest.findUnique({ where: { id: requestId } })
    if (!request) return { success: false, error: "Onboarding request not found." }
    if (request.revokedAt) {
      return { success: false, error: "This link is revoked. Regenerate it instead." }
    }

    const base =
      request.tokenExpiresAt && request.tokenExpiresAt > new Date()
        ? request.tokenExpiresAt
        : new Date()
    const expiresAt = new Date(base.getTime() + safeDays * 24 * 60 * 60 * 1000)

    await prisma.doctorOnboardingRequest.update({
      where: { id: requestId },
      data: { tokenExpiresAt: expiresAt },
    })

    await logOnboardingAudit({
      userId: session.userId,
      action: "ONBOARDING_LINK_EXTENDED",
      entityType: "ONBOARDING_REQUEST",
      entityId: requestId,
      newValues: { days: safeDays },
    })

    revalidatePath("/super-admin/onboarding")
    revalidatePath(`/super-admin/onboarding/${requestId}`)
    return { success: true, message: `Link extended by ${safeDays} days.`, data: { expiresAt: expiresAt.toISOString() } }
  } catch (error) {
    return handleAuthError(error)
  }
}

export async function regenerateOnboardingLink(
  requestId: string
): Promise<ActionResult<{ url: string; expiresAt: string }>> {
  try {
    const session = await requireRole("SUPER_ADMIN")

    const request = await prisma.doctorOnboardingRequest.findUnique({ where: { id: requestId } })
    if (!request) return { success: false, error: "Onboarding request not found." }
    if (request.status === "ACTIVATED") {
      return { success: false, error: "This request is already activated." }
    }
    if (request.submittedAt) {
      return {
        success: false,
        error:
          "The doctor already submitted this form. Regenerating a link is not needed — review the submission instead.",
      }
    }

    // Invalidate the previous hash by replacing it and extend validity.
    const rawToken = generateOnboardingToken()
    const tokenHash = hashOnboardingToken(rawToken)
    const expiresAt = new Date(Date.now() + DEFAULT_LINK_DAYS * 24 * 60 * 60 * 1000)

    await prisma.doctorOnboardingRequest.update({
      where: { id: requestId },
      data: {
        tokenHash,
        tokenExpiresAt: expiresAt,
        revokedAt: null,
        accessCount: 0,
        lastAccessedAt: null,
      },
    })

    await logOnboardingAudit({
      userId: session.userId,
      action: "ONBOARDING_LINK_REGENERATED",
      entityType: "ONBOARDING_REQUEST",
      entityId: requestId,
    })

    revalidatePath("/super-admin/onboarding")
    revalidatePath(`/super-admin/onboarding/${requestId}`)

    return {
      success: true,
      message: "New link generated. The previous link no longer works. Copy it now — shown only once.",
      data: { url: buildOnboardingUrl(rawToken), expiresAt: expiresAt.toISOString() },
    }
  } catch (error) {
    return handleAuthError(error)
  }
}

// ─── REVIEW WORKFLOW ──────────────────────────────────────────────

export async function updateOnboardingReview(input: unknown): Promise<ActionResult> {
  try {
    const session = await requireRole("SUPER_ADMIN")

    const validated = updateOnboardingReviewSchema.safeParse(input)
    if (!validated.success) {
      return {
        success: false,
        error: "Validation failed",
        fieldErrors: validated.error.flatten().fieldErrors as Record<string, string[]>,
      }
    }

    const { requestId, action, reviewNotes } = validated.data

    const request = await prisma.doctorOnboardingRequest.findUnique({ where: { id: requestId } })
    if (!request) return { success: false, error: "Onboarding request not found." }

    if (!request.submittedAt) {
      return { success: false, error: "The doctor has not submitted this form yet." }
    }
    if (request.status === "ACTIVATED") {
      return { success: false, error: "This request is already activated." }
    }

    let newStatus: "UNDER_REVIEW" | "APPROVED" | "IN_PROGRESS"
    if (action === "START_REVIEW") newStatus = "UNDER_REVIEW"
    else if (action === "APPROVE") newStatus = "APPROVED"
    else newStatus = "IN_PROGRESS" // REQUEST_CHANGES → doctor may edit again via a regenerated link

    if (action === "REQUEST_CHANGES" && request.revokedAt) {
      return {
        success: false,
        error:
          "The link is revoked. Regenerate the link first so the doctor can update their answers.",
      }
    }

    await prisma.doctorOnboardingRequest.update({
      where: { id: requestId },
      data: {
        status: newStatus,
        reviewedAt: new Date(),
        reviewNotes: reviewNotes || request.reviewNotes || null,
      },
    })

    await logOnboardingAudit({
      userId: session.userId,
      action: `ONBOARDING_REVIEW_${action}`,
      entityType: "ONBOARDING_REQUEST",
      entityId: requestId,
      newValues: { status: newStatus, reviewNotes: reviewNotes || null },
    })

    revalidatePath("/super-admin/onboarding")
    revalidatePath(`/super-admin/onboarding/${requestId}`)
    return { success: true, message: `Status updated to ${newStatus}.` }
  } catch (error) {
    return handleAuthError(error)
  }
}

// ─── SMART CLINIC SETUP — import data loader ──────────────────────
// Loads one submitted onboarding request and maps it (via the shared,
// never-invents-values mapper) to the exact shape the Create Clinic wizard
// consumes. This is a READ-ONLY action: it creates nothing and changes no
// status. The actual mapping is re-derived server-side inside
// createClinicComplete, so what the Super Admin sees here is exactly what
// gets applied at creation time.

export type OnboardingImportPayload = {
  request: {
    id: string
    doctorName: string
    status: string
    submittedAt: string | null
    completionPercent: number
    missingSections: string[]
  }
  preview: OnboardingImportPreview
}

export async function getOnboardingImportData(requestId: string): Promise<ActionResult<OnboardingImportPayload>> {
  try {
    await requireRole("SUPER_ADMIN")

    const request = await prisma.doctorOnboardingRequest.findUnique({
      where: { id: requestId },
    })
    if (!request) return { success: false, error: "Onboarding request not found." }
    if (!request.submittedAt) {
      return { success: false, error: "The doctor has not submitted this form yet — nothing to import." }
    }
    if (request.provisionedClinicId) {
      return { success: false, error: "This onboarding request is already linked to a created clinic." }
    }

    const draftParsed = onboardingDraftSchema.safeParse(request.draftData)
    const preview = buildImportPreview(
      draftParsed.success ? (draftParsed.data as OnboardingDraft) : null,
      request.doctorName
    )

    return {
      success: true,
      data: {
        request: {
          id: request.id,
          doctorName: request.doctorName,
          status: request.status,
          submittedAt: request.submittedAt.toISOString(),
          completionPercent: request.completionPercent,
          missingSections: request.missingSections,
        },
        preview,
      },
    }
  } catch (error) {
    return handleAuthError(error)
  }
}

// ─── DELETE (housekeeping) ────────────────────────────────────────

export async function deleteOnboardingRequest(requestId: string): Promise<ActionResult> {
  try {
    const session = await requireRole("SUPER_ADMIN")

    const request = await prisma.doctorOnboardingRequest.findUnique({ where: { id: requestId } })
    if (!request) return { success: false, error: "Onboarding request not found." }
    if (request.status === "ACTIVATED") {
      return {
        success: false,
        error:
          "This request is linked to a provisioned clinic. Keep it for the audit trail instead of deleting it.",
      }
    }

    await prisma.doctorOnboardingRequest.delete({ where: { id: requestId } })

    await logOnboardingAudit({
      userId: session.userId,
      action: "ONBOARDING_REQUEST_DELETED",
      entityType: "ONBOARDING_REQUEST",
      entityId: requestId,
      oldValues: { doctorName: request.doctorName, status: request.status },
    })

    revalidatePath("/super-admin/onboarding")
    return { success: true, message: "Onboarding request deleted." }
  } catch (error) {
    return handleAuthError(error)
  }
}