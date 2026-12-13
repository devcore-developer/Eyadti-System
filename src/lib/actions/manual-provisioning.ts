// src/lib/actions/manual-provisioning.ts
//
// TASK 1 — Manual clinic account credential provisioning by Super Admin.
//
// This action implements the manual provisioning workflow WITHOUT any
// dependency on email delivery:
//   1. Super Admin manually enters the doctor's email address.
//   2. Super Admin manually sets the initial password.
//   3. Clinic + doctor account are created with the EXISTING architecture
//      (same transaction shape as signupAction: clinic → user → ownerId →
//      ClinicSettings → Main Branch → subscription), bcrypt hashing via the
//      shared password helper, NextAuth credentials login stays untouched.
//   4. NO invitation / verification / credentials email is sent — the flow
//      is fully email-free by design.
//   5. The action returns the entered credentials ONCE so the Super Admin
//      sees a success screen and hands them to the doctor manually.
//   6. Plaintext passwords are never persisted, never logged, and never
//      stored on any audit trail — only the bcrypt hash goes to the DB,
//      and audit entries reference the email, not the password.
//   7. No security rule is weakened: SUPER_ADMIN-only, full zod validation,
//      duplicate email / clinic checks, Prisma transaction.
//
// Integration note: this is a standalone action file. It can be wired into
// the existing Super Admin clinic wizard (a password field + this action +
// the ManualProvisioningDialog success screen) without touching any other
// provisioning logic.

"use server"

import { prisma } from "@/lib/db"
import { requireRole, AuthenticationError, AuthorizationError } from "@/lib/permissions"
import { revalidatePath } from "next/cache"
import { randomUUID } from "crypto"
import { Prisma } from "@prisma/client"
import { hashPassword } from "@/lib/password"
import type { ActionResult } from "@/types"
import { provisionClinicAccountSchema } from "@/lib/validations/onboarding"
import { notifySuperAdmin } from "@/lib/notifications/super-admin-notifier"

const AUDIT_SYSTEM_CLINIC = "SYSTEM"
const DEFAULT_TRIAL_DAYS = 7
const DEFAULT_PLAN_DAYS = 30

// Generic: TS infers T from each caller's declared return type, so the
// failure branch is assignable to ActionResult<ProvisionedAccountInfo> too.
function handleAuthError<T = void>(error: unknown): ActionResult<T> {
  if (error instanceof AuthenticationError) return { success: false, error: error.message }
  if (error instanceof AuthorizationError) return { success: false, error: error.message }
  return { success: false, error: "An unexpected error occurred" }
}

export interface ProvisionedAccountInfo {
  clinicId: string
  userId: string
  clinicName: string
  doctorEmail: string
  temporaryPassword: string
  loginUrl: string
  subscriptionStatus: string
  planName: string | null
  subscriptionEndDate: string | null
}

export async function provisionClinicAccount(
  input: unknown
): Promise<ActionResult<ProvisionedAccountInfo>> {
  try {
    const session = await requireRole("SUPER_ADMIN")

    const validated = provisionClinicAccountSchema.safeParse(input)
    if (!validated.success) {
      return {
        success: false,
        error: "Validation failed",
        fieldErrors: validated.error.flatten().fieldErrors as Record<string, string[]>,
      }
    }

    const {
      clinicName,
      doctorName,
      doctorEmail,
      password,
      specialty,
      clinicPhone,
      clinicAddress,
      clinicCity,
      planId,
      subscriptionDays,
      onboardingRequestId,
    } = validated.data

    // ── Uniqueness checks (same rules as the public signup) ─────────
    const emailTaken = await prisma.user.findFirst({
      where: { email: { equals: doctorEmail, mode: "insensitive" } },
      select: { id: true },
    })
    if (emailTaken) {
      return { success: false, error: "This email is already used by another account." }
    }

    const clinicNameTaken = await prisma.clinic.findFirst({
      where: { name: { equals: clinicName, mode: "insensitive" } },
      select: { id: true },
    })
    if (clinicNameTaken) {
      return { success: false, error: "A clinic with this name already exists." }
    }

    // ── Plan / subscription resolution (optional) ────────────────────
    let selectedPlan: { id: string; name: string } | null = null
    let isExplicitPlan = false
    if (planId) {
      const plan = await prisma.plan.findUnique({ where: { id: planId }, select: { id: true, name: true, active: true } })
      if (!plan || !plan.active) {
        return { success: false, error: "Selected plan was not found or is inactive." }
      }
      selectedPlan = { id: plan.id, name: plan.name }
      isExplicitPlan = true
    }

    // Trials still need a plan row (same as the signup flow). Pick the first
    // active plan as the default container for the trial subscription.
    if (!selectedPlan) {
      const fallbackPlan = await prisma.plan.findFirst({
        where: { active: true },
        select: { id: true, name: true },
        orderBy: { createdAt: "asc" },
      })
      if (!fallbackPlan) {
        return {
          success: false,
          error:
            "No active plans exist yet. Create a plan first, or select an explicit plan for this clinic.",
        }
      }
      selectedPlan = fallbackPlan
    }

    // ── Onboarding request linkage (TASK 3 — optional) ───────────────
    let onboardingRequest: { id: string; doctorName: string; provisionedClinicId: string | null; status: string } | null = null
    if (onboardingRequestId) {
      const request = await prisma.doctorOnboardingRequest.findUnique({
        where: { id: onboardingRequestId },
        select: { id: true, doctorName: true, provisionedClinicId: true, status: true },
      })
      if (!request) {
        return { success: false, error: "Linked onboarding request was not found." }
      }
      if (request.provisionedClinicId) {
        return {
          success: false,
          error:
            "This onboarding request is already linked to a provisioned clinic. Aborting to prevent duplicate accounts.",
        }
      }
      onboardingRequest = request
    }

    const hashedPassword = await hashPassword(password)
    const now = new Date()

    const days = subscriptionDays ?? (selectedPlan ? DEFAULT_PLAN_DAYS : DEFAULT_TRIAL_DAYS)
    const endDate = new Date(now.getTime() + days * 24 * 60 * 60 * 1000)

    const result = await prisma.$transaction(async (tx) => {
      const newClinicId = randomUUID()
      const newUserId = randomUUID()
      const newBranchId = randomUUID()

      // 1. Clinic — same shape as the existing signup flow
      const clinic = await tx.clinic.create({
        data: {
          id: newClinicId,
          name: clinicName,
          slug: `clinic-${newClinicId.substring(0, 8)}`,
          phone: clinicPhone || null,
          address: clinicAddress || null,
        },
      })

      // 2. Doctor account — existing auth architecture (bcrypt hash, ADMIN role)
      const user = await tx.user.create({
        data: {
          id: newUserId,
          name: doctorName,
          email: doctorEmail.toLowerCase().trim(),
          password: hashedPassword,
          role: "ADMIN",
          clinicId: clinic.id,
          specialty: specialty || null,
        },
      })

      // 3. Clinic owner
      await tx.clinic.update({
        where: { id: clinic.id },
        data: { ownerId: user.id },
      })

      // 4. Clinic settings (same as signup)
      await tx.clinicSettings.create({
        data: {
          clinicId: clinic.id,
          clinicName,
          phone: clinicPhone || null,
          address: clinicAddress || null,
        },
      })

      // 5. Main branch (same as signup)
      await tx.branch.create({
        data: {
          id: newBranchId,
          clinicId: clinic.id,
          name: "Main Branch",
          code: "MAIN",
        },
      })

      // 6. Subscription — explicit plan → ACTIVE, otherwise standard trial.
      //    (Super Admin can change/renew later through the existing
      //    subscription management actions.)
      //    NOTE: no truthiness ternary on selectedPlan here — inside this
      //    closure TS keeps it narrowed to non-null, so the false branch of
      //    `selectedPlan ? A : B` collapses to `never` (TS2339 on .id).
      //    isExplicitPlan carries the ACTIVE-vs-TRIAL decision instead.
      const subscription = await tx.subscription.create({
        data: {
          clinicId: clinic.id,
          planId: selectedPlan.id,
          status: isExplicitPlan ? "ACTIVE" : "TRIAL",
          startDate: now,
          trialEndsAt: isExplicitPlan ? null : endDate,
          currentPeriodEnd: endDate,
          endDate,
          billingCycle: "MONTHLY",
          amountPaid: 0,
        },
      })

      // 7. Audit entries — NEVER include the password
      await tx.auditLog.create({
        data: {
          clinicId: clinic.id,
          userId: session.userId,
          action: "CLINIC_MANUALLY_PROVISIONED",
          entityType: "CLINIC",
          entityId: clinic.id,
          newValues: {
            clinicName,
            ownerEmail: doctorEmail,
            ownerRole: "ADMIN",
            subscriptionStatus: subscription.status,
            // NOTE: password intentionally excluded — plaintext is never logged
          },
        },
      })
      await tx.auditLog.create({
        data: {
          clinicId: clinic.id,
          userId: session.userId,
          action: "CREATE",
          entityType: "USER",
          entityId: user.id,
          newValues: { name: doctorName, email: doctorEmail, role: "ADMIN" },
        },
      })

      // 8. Link the onboarding request (TASK 3) — inside the same transaction
      if (onboardingRequest) {
        await tx.doctorOnboardingRequest.update({
          where: { id: onboardingRequest.id },
          data: {
            status: "ACTIVATED",
            provisionedClinicId: clinic.id,
            provisionedUserId: user.id,
            activatedAt: now,
          },
        })
        await tx.auditLog.create({
          data: {
            clinicId: clinic.id,
            userId: session.userId,
            action: "ONBOARDING_REQUEST_ACTIVATED",
            entityType: "ONBOARDING_REQUEST",
            entityId: onboardingRequest.id,
            newValues: { clinicId: clinic.id, userId: user.id },
          },
        })
      }

      return { clinic, user, subscription }
    })

    // 9. Platform notification (in-app only — no email anywhere in this flow)
    await notifySuperAdmin(
      "CLINIC_PROVISIONED",
      "New Clinic Provisioned",
      `${clinicName} was manually provisioned for Dr. ${doctorName}. Credentials were delivered by the Super Admin.`,
      result.clinic.id,
      `/super-admin/clinics/${result.clinic.id}`
    )

    revalidatePath("/super-admin/clinics")
    revalidatePath("/super-admin")
    if (onboardingRequest) {
      revalidatePath("/super-admin/onboarding")
      revalidatePath(`/super-admin/onboarding/${onboardingRequest.id}`)
    }

    // 10. Credentials are returned to the Super Admin EXACTLY ONCE here.
    return {
      success: true,
      message:
        "Account created successfully. Save these credentials now — the password is shown only this one time.",
      data: {
        clinicId: result.clinic.id,
        userId: result.user.id,
        clinicName,
        doctorEmail: doctorEmail.toLowerCase().trim(),
        temporaryPassword: password,
        loginUrl: "/login",
        subscriptionStatus: result.subscription.status,
        planName: selectedPlan?.name ?? null,
        subscriptionEndDate: endDate.toISOString(),
      },
    }
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return {
        success: false,
        error: "A clinic or account with these details already exists. Nothing was created.",
      }
    }
    return handleAuthError(error)
  }
}