"use server"

import { prisma } from "@/lib/db"
import { requireRole } from "@/lib/permissions"
import { auditLog } from "@/lib/services/audit"
import { revalidatePath } from "next/cache"
import { randomUUID } from "crypto"
import { ActionResult } from "@/types"
import {
  clinicProvisioningSchema,
  clinicUpdateSchema,
  ClinicProvisioningInput,
} from "@/lib/validations/clinic-provisioning"
import { sendStaffInvitationEmail } from "@/lib/email"
import { FEATURES, getFeature } from "@/lib/features/catalog" // ✨ TASK 2 (Part 4)

// ═══════════════════════════════════════════════════════════════
// ✨ NEW FILE (Task 2): Super Admin Clinic Provisioning
// إنشاء عيادة كاملة (عيادة + إعدادات + فرع أساسي + اشتراك على خطة
// موجودة + حساب مدير + دكاترة + ريسبشن) من صفحة All Clinics.
//
// مبادئ التصميم:
// - كل حاجة بتتنفذ server-side وبتتعمل في transaction واحدة —
//   لو أي خطوة فشلت مفيش orphan records (نفس نمط signupAction).
// - الدعوات بتستخدم بنية resetToken/resetTokenExpires الموجودة أصلًا
//   في User ونفس flow صفحة /reset-password (من غير نظام جديد).
// - مفيش باسوردات نصية ولا توكنات في الـ audit logs أو الردود.
// - إرسال الإيميلات بيحصل بعد نجاح الـ transaction — فشل الإيميل
//   مش بيرجّع العيادة، والسوبر أدمن يقدر يعمل Resend.
// ═══════════════════════════════════════════════════════════════

const INVITATION_EXPIRY_HOURS = 48
const TRIAL_DAYS = 7 // نفس DEFAULT_TRIAL_DAYS في signupAction

function getBaseUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || "http://localhost:3000"
}

function buildInvitationUrl(token: string): string {
  return `${getBaseUrl()}/reset-password?token=${token}`
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40)
}

type StaffInput = { fullName: string; email: string; phone?: string; specialty?: string; degree?: string }

// ✨ TASK 2 (Part 4): افتراضي الخطة لكل ميزة — بنفس منطق المحرك (buildPlanIncluded):
//   core → دايمًا متاحة • planFlag → عمود الخطة نفسه • بدون planFlag → متاحة افتراضيًا
function computePlanIncludedKeys(plan: Record<string, unknown>): Set<string> {
  const included = new Set<string>()
  for (const f of FEATURES) {
    if (f.isCore) { included.add(f.key); continue }
    if (f.planFlag) {
      if (plan[f.planFlag] === true) included.add(f.key)
    } else {
      included.add(f.key)
    }
  }
  return included
}

// ─── Overview (All Clinics page) ────────────────────────────────

export type ClinicsOverviewRow = {
  id: string
  name: string
  nameAr: string | null
  slug: string
  operationalStatus: string
  createdAt: Date
  owner: { id: string; name: string; email: string } | null
  subscription: { status: string; endDate: Date | null; plan: { name: string } | null } | null
  counts: { admins: number; doctors: number; receptionists: number; branches: number; patients: number }
}

export type ClinicsOverview = {
  stats: { total: number; active: number; inactive: number; trial: number }
  clinics: ClinicsOverviewRow[]
}

export async function getClinicsOverview(): Promise<ClinicsOverview | null> {
  try {
    await requireRole("SUPER_ADMIN")

    const [clinics, staffByClinic] = await Promise.all([
      prisma.clinic.findMany({
        select: {
          id: true,
          name: true,
          nameAr: true,
          slug: true,
          operationalStatus: true,
          createdAt: true,
          owner: { select: { id: true, name: true, email: true } },
          subscription: {
            select: {
              status: true,
              endDate: true,
              plan: { select: { name: true } },
            },
          },
          _count: { select: { branches: true, patients: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.user.groupBy({
        by: ["clinicId", "role"],
        where: { role: { in: ["ADMIN", "DOCTOR", "RECEPTIONIST"] } },
        _count: { _all: true },
      }),
    ])

    const staffMap = new Map<string, { admins: number; doctors: number; receptionists: number }>()
    for (const row of staffByClinic) {
      const entry = staffMap.get(row.clinicId) || { admins: 0, doctors: 0, receptionists: 0 }
      if (row.role === "ADMIN") entry.admins += row._count._all
      if (row.role === "DOCTOR") entry.doctors += row._count._all
      if (row.role === "RECEPTIONIST") entry.receptionists += row._count._all
      staffMap.set(row.clinicId, entry)
    }

    // نفس تعريفات Active/Inactive المستخدمة في getClinicOverview الحالية
    const stats = {
      total: clinics.length,
      active: clinics.filter((c: { subscription?: { status: string } | null }) => c.subscription?.status === "ACTIVE" || c.subscription?.status === "TRIAL").length,
      inactive: clinics.filter(
        (c: { subscription?: { status: string } | null }) =>
          !c.subscription ||
          c.subscription.status === "EXPIRED" ||
          c.subscription.status === "SUSPENDED" ||
          c.subscription.status === "CANCELLED"
      ).length,
      trial: clinics.filter((c: { subscription?: { status: string } | null }) => c.subscription?.status === "TRIAL").length,
    }

    const rows: ClinicsOverviewRow[] = clinics.map(
      (c: { id: string; name: string; nameAr: string | null; slug: string; operationalStatus: string; createdAt: Date; owner: { id: string; name: string; email: string } | null; subscription: { status: string; endDate: Date | null; plan: { name: string } | null } | null; _count: { branches: number; patients: number } }) => {
      const staff = staffMap.get(c.id) || { admins: 0, doctors: 0, receptionists: 0 }
      return {
        id: c.id,
        name: c.name,
        nameAr: c.nameAr,
        slug: c.slug,
        operationalStatus: c.operationalStatus,
        createdAt: c.createdAt,
        owner: c.owner,
        subscription: c.subscription,
        counts: {
          admins: staff.admins,
          doctors: staff.doctors,
          receptionists: staff.receptionists,
          branches: c._count.branches,
          patients: c._count.patients,
        },
      }
    }
  )

    return { stats, clinics: rows }
  } catch (error) {
    console.error("Error fetching clinics overview:", error)
    return null
  }
}

// ─── Create Clinic Wizard (server-side provisioning) ────────────

type ProvisionedAccount = {
  id: string
  name: string
  email: string
  role: string
  resetToken: string
}

export type CreateClinicResult = {
  clinicId: string
  clinicName: string
  emailConfigured: boolean
  accounts: {
    id: string
    name: string
    email: string
    role: string
    invitationStatus: "SENT" | "FAILED" | "NOT_CONFIGURED"
  }[]
}

export async function createClinicComplete(payload: unknown): Promise<ActionResult<CreateClinicResult>> {
  try {
    const session = await requireRole("SUPER_ADMIN")

    const parsed = clinicProvisioningSchema.safeParse(payload)
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || "Validation failed",
        fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
      }
    }
    const input: ClinicProvisioningInput = parsed.data

    // ── فحوصات التفرد قبل الـ transaction ──────────────────────
    // 1) البريد الإيميلي مطلوب يكون فريد على مستوى المنصة (email @unique
    //    وكل مستخدم مربوط بعيادة واحدة) — لو الإيميل موجود بنرفض بوضوح
    //    بدون أي ربط صامت أو تغيير باسورد لحساب موجود.
    const allPeople: StaffInput[] = [input.admin, ...input.doctors, ...input.receptionists]
    const normalizedEmails = allPeople.map((p) => p.email.toLowerCase().trim())

    const internalDup = normalizedEmails.find((e, i) => normalizedEmails.indexOf(e) !== i)
    if (internalDup) {
      return { success: false, error: `The email ${internalDup} is used more than once in this wizard. Each account needs its own email.` }
    }

    const existingUsers = await prisma.user.findMany({
      where: { email: { in: normalizedEmails } },
      select: { email: true },
    })
    if (existingUsers.length > 0) {
      return {
        success: false,
        error: `These emails already have Nexora accounts: ${existingUsers
          .map((u: { email: string }) => u.email)
          .join(", ")}. Accounts are tied to a single clinic — use different emails or free them up first.`,
      }
    }

    // 2) الخطة لازم تكون موجودة ومفعّلة (من نفس نظام الاشتراكات الحالي)
    const plan = await prisma.plan.findUnique({ where: { id: input.planId } })
    if (!plan || !plan.active) {
      return { success: false, error: "Selected plan is not available." }
    }

    // ✨ TASK 2 (Part 4): مفاتيح الميزات لازم تكون معروفة في الكتالوج وغير أساسية
    if (input.features && Object.keys(input.features).length > 0) {
      const unknownKeys = Object.keys(input.features).filter((k) => !getFeature(k))
      if (unknownKeys.length > 0) {
        return { success: false, error: `Unknown feature(s): ${unknownKeys.join(", ")}` }
      }
      const coreKeys = Object.keys(input.features).filter((k) => getFeature(k)?.isCore)
      if (coreKeys.length > 0) {
        return { success: false, error: `Mandatory platform feature(s) cannot be overridden: ${coreKeys.join(", ")}` }
      }
    }

    // ✨ TASK 2 (Part 4): الـ overrides الابتدائية = **فقط الفروقات** عن افتراضي الخطة —
    // الباقي بيفضل بتابع الخطة (Default) فتغيير الخطة بعدين بيوصله طبيعي (§13/§22).
    const planIncludedKeys = computePlanIncludedKeys(plan as unknown as Record<string, unknown>)
    const initialFeatureOverrides = input.features
      ? Object.entries(input.features)
          .filter(([key, enabled]) => enabled !== planIncludedKeys.has(key))
          .map(([featureKey, enabled]) => ({ featureKey, enabled }))
      : []

    // 3) الـ slug: أوتوماتيك من الاسم لو فاضي، ولازم يكون فريد
    const baseSlug = input.clinic.slug?.trim() ? input.clinic.slug.trim() : slugify(input.clinic.name) || `clinic-${randomUUID().slice(0, 8)}`
    const slugTaken = await prisma.clinic.findUnique({ where: { slug: baseSlug }, select: { id: true } })
    if (slugTaken && input.clinic.slug?.trim()) {
      return { success: false, error: "This clinic slug is already in use. Please choose another one." }
    }
    const slug = slugTaken ? `${baseSlug}-${randomUUID().slice(0, 4)}` : baseSlug

    // ── فترة الاشتراك (نفس قواعد signup/renew الموجودة) ─────────
    const isTrial = input.startWithTrial
    const startDate = new Date()
    const periodDays = isTrial ? TRIAL_DAYS : input.billingCycle === "YEARLY" ? 365 : 30
    const endDate = new Date(startDate.getTime() + periodDays * 24 * 60 * 60 * 1000)

    const invitationExpiresAt = new Date(Date.now() + INVITATION_EXPIRY_HOURS * 60 * 60 * 1000)

    const provisioned: ProvisionedAccount[] = []

    // ── الـ transaction الواحدة: مفيش orphan records لو فشل أي جزء ──
    const clinic = await prisma.$transaction(async (tx) => {
      const newClinic = await tx.clinic.create({
        data: {
          name: input.clinic.name.trim(),
          slug,
          nameAr: input.clinic.nameAr?.trim() || null,
          address: input.clinic.address?.trim() || null,
          phone: input.clinic.phone?.trim() || null,
          logoUrl: input.clinic.logoUrl?.trim() || null,
        },
      })

      const adminToken = randomUUID()
      const admin = await tx.user.create({
        data: {
          name: input.admin.fullName.trim(),
          email: input.admin.email.toLowerCase().trim(),
          role: "ADMIN",
          clinicId: newClinic.id,
          status: "ACTIVE",
          allBranchAccess: true,
          // الدعوة: من غير باسورد — المستخدم بيعيّنه بنفسه من /reset-password
          password: null,
          resetToken: adminToken,
          resetTokenExpires: invitationExpiresAt,
        },
      })
      provisioned.push({ id: admin.id, name: admin.name, email: admin.email, role: "ADMIN", resetToken: adminToken })

      await tx.clinic.update({
        where: { id: newClinic.id },
        data: { ownerId: admin.id },
      })

      await tx.clinicSettings.create({
        data: {
          clinicId: newClinic.id,
          clinicName: input.clinic.name.trim(),
          logoUrl: input.clinic.logoUrl?.trim() || null,
          address: input.clinic.address?.trim() || null,
          phone: input.clinic.phone?.trim() || null,
          email: input.clinic.email?.trim() || null,
          website: null,
          currency: input.settings.currency,
          timezone: input.settings.timezone,
          defaultAppointmentDuration: input.settings.defaultAppointmentDuration,
          paymentWorkflow: input.settings.paymentWorkflow,
          enableNotifications: input.settings.enableNotifications,
          enableOnlineBooking: false, // بتتفعّل لاحقًا من إعدادات العيادة حسب الخطة
        },
      })

      const primaryBranch = await tx.branch.create({
        data: {
          clinicId: newClinic.id,
          name: input.branch.name.trim(),
          code: input.branch.code.trim().toUpperCase(),
          address: input.branch.address?.trim() || null,
          city: input.branch.city?.trim() || null,
          phone: input.branch.phone?.trim() || null,
          isActive: true,
        },
      })

      await tx.subscription.create({
        data: {
          clinicId: newClinic.id,
          planId: plan.id,
          status: isTrial ? "TRIAL" : "ACTIVE",
          startDate,
          trialEndsAt: isTrial ? endDate : null,
          currentPeriodEnd: endDate,
          endDate,
          billingCycle: input.billingCycle,
        },
      })

      // ✨ TASK 2 (Part 4): تخزين فروقات الميزات الابتدائية داخل نفس الـ transaction —
      // لو فشل أي جزء مفيش عيادة بتتقفل من غير ميزاتها المتفق عليها.
      if (initialFeatureOverrides.length > 0) {
        await tx.clinicFeatureOverride.createMany({
          data: initialFeatureOverrides.map((o) => ({
            clinicId: newClinic.id,
            featureKey: o.featureKey,
            enabled: o.enabled,
            note: "Initial feature selection at clinic creation (wizard)",
            expiresAt: null,
            createdByUserId: session.userId,
          })),
        })
      }

      const assignToBranch = input.assignAllStaffToPrimaryBranch

      for (const doctor of input.doctors) {
        const token = randomUUID()
        const created = await tx.user.create({
          data: {
            name: doctor.fullName.trim(),
            email: doctor.email.toLowerCase().trim(),
            role: "DOCTOR",
            clinicId: newClinic.id,
            status: "ACTIVE",
            allBranchAccess: false,
            specialty: doctor.specialty?.trim() || null,
            degree: doctor.degree?.trim() || null,
            password: null,
            resetToken: token,
            resetTokenExpires: invitationExpiresAt,
          },
        })
        provisioned.push({ id: created.id, name: created.name, email: created.email, role: "DOCTOR", resetToken: token })
        if (assignToBranch) {
          await tx.doctorBranch.create({
            data: { doctorId: created.id, branchId: primaryBranch.id },
          })
        }
      }

      for (const receptionist of input.receptionists) {
        const token = randomUUID()
        const created = await tx.user.create({
          data: {
            name: receptionist.fullName.trim(),
            email: receptionist.email.toLowerCase().trim(),
            role: "RECEPTIONIST",
            clinicId: newClinic.id,
            status: "ACTIVE",
            allBranchAccess: false,
            password: null,
            resetToken: token,
            resetTokenExpires: invitationExpiresAt,
          },
        })
        provisioned.push({ id: created.id, name: created.name, email: created.email, role: "RECEPTIONIST", resetToken: token })
        if (assignToBranch) {
          await tx.userBranch.create({
            data: { userId: created.id, branchId: primaryBranch.id },
          })
        }
      }

      if (input.workingHours && input.workingHours.length > 0) {
        await tx.clinicWorkingHours.createMany({
          data: input.workingHours.map((h) => ({
            clinicId: newClinic.id,
            dayOfWeek: h.dayOfWeek,
            startTime: h.startTime,
            endTime: h.endTime,
            isClosed: h.isClosed,
          })),
        })
      }

      return newClinic
    })

    // ── Audit Logs (بعد نجاح الـ transaction — نفس نمط patients.ts) ──
    await auditLog({
      clinicId: clinic.id,
      userId: session.userId,
      action: "CREATE",
      entityType: "CLINIC",
      entityId: clinic.id,
      newValues: { name: clinic.name, slug: clinic.slug, plan: plan.name, billingCycle: input.billingCycle, trial: isTrial },
    })

    for (const account of provisioned) {
      await auditLog({
        clinicId: clinic.id,
        userId: session.userId,
        action: "CREATE",
        entityType: "USER",
        entityId: account.id,
        newValues: { name: account.name, email: account.email, role: account.role, invited: true },
      })
    }

    await auditLog({
      clinicId: clinic.id,
      userId: session.userId,
      action: "UPDATE",
      entityType: "SUBSCRIPTION",
      entityId: clinic.id,
      newValues: { planId: plan.id, planName: plan.name, status: isTrial ? "TRIAL" : "ACTIVE", billingCycle: input.billingCycle, endDate },
    })

    // ✨ TASK 2 (Part 4): audit لاختيار الميزات الابتدائي (لو فيه فروقات اتخزنت)
    if (initialFeatureOverrides.length > 0) {
      await auditLog({
        clinicId: clinic.id,
        userId: session.userId,
        action: "BULK_UPDATE",
        entityType: "CLINIC_FEATURE_OVERRIDE",
        entityId: clinic.id,
        newValues: { initial: true, keys: initialFeatureOverrides.map((o) => `${o.featureKey}=${o.enabled}`) },
      })
    }

    // ── إرسال الدعوات (بعد الـ commit — الفشل مش بيلغي إنشاء العيادة) ──
    const emailConfigured = !!process.env.RESEND_API_KEY
    const accountStatuses: CreateClinicResult["accounts"] = []

    for (const account of provisioned) {
      const invitationUrl = buildInvitationUrl(account.resetToken)
      let delivery: "SENT" | "FAILED" | "NOT_CONFIGURED" = emailConfigured ? "FAILED" : "NOT_CONFIGURED"
      if (emailConfigured) {
        try {
          await sendStaffInvitationEmail({
            to: account.email,
            name: account.name,
            clinicName: clinic.name,
            role: account.role,
            invitationUrl,
          })
          delivery = "SENT"
        } catch (error) {
          console.error(`[INVITATION] Failed to send to ${account.email}`)
          delivery = "FAILED"
        }
      }

      accountStatuses.push({
        id: account.id,
        name: account.name,
        email: account.email,
        role: account.role,
        invitationStatus: delivery,
      })

      // التوكن نفسه ممنوع يتسجل في أي log — بنسجل حالة التسليم فقط
      await auditLog({
        clinicId: clinic.id,
        userId: session.userId,
        action: "INVITATION_SENT",
        entityType: "USER",
        entityId: account.id,
        newValues: { email: account.email, role: account.role, delivery },
      })
    }

    revalidatePath("/super-admin/clinics")
    revalidatePath("/super-admin")

    return {
      success: true,
      data: {
        clinicId: clinic.id,
        clinicName: clinic.name,
        emailConfigured,
        accounts: accountStatuses,
      },
    }
  } catch (error: any) {
    if (error?.code === "P2002") {
      return { success: false, error: "A clinic or account with the same unique value already exists." }
    }
    console.error("Clinic provisioning error:", error)
    return { success: false, error: error?.message || "Failed to create clinic." }
  }
}

// ─── Resend Invitation ──────────────────────────────────────────

export async function resendInvitation(userId: string): Promise<ActionResult<{ invitationUrl: string; delivery: "SENT" | "FAILED" | "NOT_CONFIGURED" }>> {
  try {
    await requireRole("SUPER_ADMIN")

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { clinic: { select: { id: true, name: true } } },
    })
    if (!user) return { success: false, error: "Account not found." }

    // لو المستخدم فعّل حسابه (عيّن باسورد) مفيش دعوة تتبعت
    if (user.password) {
      return { success: false, error: "This account has already been activated." }
    }

    const token = randomUUID()
    const expiresAt = new Date(Date.now() + INVITATION_EXPIRY_HOURS * 60 * 60 * 1000)

    await prisma.user.update({
      where: { id: user.id },
      data: { resetToken: token, resetTokenExpires: expiresAt },
    })

    const invitationUrl = buildInvitationUrl(token)
    const emailConfigured = !!process.env.RESEND_API_KEY
    let delivery: "SENT" | "FAILED" | "NOT_CONFIGURED" = emailConfigured ? "FAILED" : "NOT_CONFIGURED"
    if (emailConfigured) {
      try {
        await sendStaffInvitationEmail({
          to: user.email,
          name: user.name,
          clinicName: user.clinic.name,
          role: user.role,
          invitationUrl,
        })
        delivery = "SENT"
      } catch (error) {
        console.error(`[INVITATION RESEND] Failed to send to ${user.email}`)
        delivery = "FAILED"
      }
    }

    await auditLog({
      clinicId: user.clinic.id,
      userId: user.id,
      action: "INVITATION_RESENT",
      entityType: "USER",
      entityId: user.id,
      newValues: { email: user.email, role: user.role, delivery },
    })

    revalidatePath(`/super-admin/clinics/${user.clinic.id}`)

    // الرابط بيرجع للسوبر أدمن بس (مشاركة يدوية لو الإيميل مش متظبط)
    return { success: true, data: { invitationUrl, delivery } }
  } catch (error: any) {
    if (error?.name === "AuthorizationError" || error?.name === "AuthenticationError") {
      return { success: false, error: error.message }
    }
    console.error("Resend invitation error:", error)
    return { success: false, error: "Failed to resend invitation." }
  }
}

// ─── Provisioning Summary (success banner + staff statuses) ─────

export type ProvisioningSummaryAccount = {
  id: string
  name: string
  email: string
  role: string
  activated: boolean
  hasPendingInvitation: boolean
  createdAt: Date
}

export type ProvisioningSummary = {
  clinic: { id: string; name: string; slug: string; operationalStatus: string; createdAt: Date }
  plan: { name: string } | null
  subscriptionStatus: string | null
  branches: { id: string; name: string; code: string; city: string | null }[]
  accounts: ProvisioningSummaryAccount[]
  emailConfigured: boolean
}

export async function getClinicProvisioningSummary(clinicId: string): Promise<ProvisioningSummary | null> {
  try {
    await requireRole("SUPER_ADMIN")

    const clinic = await prisma.clinic.findUnique({
      where: { id: clinicId },
      select: {
        id: true,
        name: true,
        slug: true,
        operationalStatus: true,
        createdAt: true,
        subscription: { select: { status: true, plan: { select: { name: true } } } },
        branches: { select: { id: true, name: true, code: true, city: true }, orderBy: { createdAt: "asc" } },
        users: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            status: true,
            createdAt: true,
            resetTokenExpires: true,
            password: true, // بنستخدمه للتحقق من التفعيل فقط — مش بيرجع للـ client
          },
          orderBy: { createdAt: "asc" },
        },
      },
    })

    if (!clinic) return null

    const accounts: ProvisioningSummaryAccount[] = clinic.users.map(
    (u: { id: string; name: string; email: string; role: string; status: string; createdAt: Date; resetTokenExpires: Date | null; password: string | null }) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      // مفيش أي hash بينفع يرجع للـ client — بس boolean التفعيل
      activated: !!u.password,
      hasPendingInvitation: !u.password && !!u.resetTokenExpires && new Date(u.resetTokenExpires) > new Date(),
      createdAt: u.createdAt,
    })
  )

    return {
      clinic: {
        id: clinic.id,
        name: clinic.name,
        slug: clinic.slug,
        operationalStatus: clinic.operationalStatus,
        createdAt: clinic.createdAt,
      },
      plan: clinic.subscription?.plan ? { name: clinic.subscription.plan.name } : null,
      subscriptionStatus: clinic.subscription?.status ?? null,
      branches: clinic.branches,
      accounts,
      emailConfigured: !!process.env.RESEND_API_KEY,
    }
  } catch (error) {
    console.error("Error fetching provisioning summary:", error)
    return null
  }
}

// ─── Edit Clinic (All Clinics → Edit Clinic action) ─────────────

export async function updateClinicBasic(clinicId: string, formData: FormData): Promise<ActionResult> {
  try {
    const session = await requireRole("SUPER_ADMIN")

    const raw = {
      name: (formData.get("name") as string) || "",
      nameAr: (formData.get("nameAr") as string) || "",
      phone: (formData.get("phone") as string) || "",
      address: (formData.get("address") as string) || "",
    }

    const validated = clinicUpdateSchema.safeParse(raw)
    if (!validated.success) {
      return {
        success: false,
        error: "Validation failed",
        fieldErrors: validated.error.flatten().fieldErrors as Record<string, string[]>,
      }
    }

    const existing = await prisma.clinic.findUnique({ where: { id: clinicId } })
    if (!existing) return { success: false, error: "Clinic not found." }

    const updated = await prisma.clinic.update({
      where: { id: clinicId },
      data: {
        name: validated.data.name.trim(),
        nameAr: validated.data.nameAr?.trim() || null,
        phone: validated.data.phone?.trim() || null,
        address: validated.data.address?.trim() || null,
      },
    })

    // نبقي ClinicSettings.clinicName متطابق مع اسم العيادة (لو الإعدادات موجودة)
    await prisma.clinicSettings.updateMany({
      where: { clinicId },
      data: { clinicName: validated.data.name.trim() },
    })

    await auditLog({
      clinicId,
      userId: session.userId,
      action: "UPDATE",
      entityType: "CLINIC",
      entityId: clinicId,
      oldValues: { name: existing.name, nameAr: existing.nameAr, phone: existing.phone, address: existing.address },
      newValues: { name: updated.name, nameAr: updated.nameAr, phone: updated.phone, address: updated.address },
    })

    revalidatePath("/super-admin/clinics")
    revalidatePath(`/super-admin/clinics/${clinicId}`)
    return { success: true }
  } catch (error: any) {
    if (error?.name === "AuthorizationError" || error?.name === "AuthenticationError") {
      return { success: false, error: error.message }
    }
    console.error("Update clinic error:", error)
    return { success: false, error: "Failed to update clinic." }
  }
}

// ─── Clinic Operational Status (Activate / Deactivate) ──────────

export async function setClinicOperationalStatus(clinicId: string, status: "ACTIVE" | "SUSPENDED"): Promise<ActionResult> {
  try {
    const session = await requireRole("SUPER_ADMIN")

    if (status !== "ACTIVE" && status !== "SUSPENDED") {
      return { success: false, error: "Invalid status value." }
    }

    const existing = await prisma.clinic.findUnique({
      where: { id: clinicId },
      select: { id: true, name: true, operationalStatus: true },
    })
    if (!existing) return { success: false, error: "Clinic not found." }
    if (existing.operationalStatus === status) {
      return { success: false, error: `Clinic is already ${status.toLowerCase()}.` }
    }

    await prisma.clinic.update({
      where: { id: clinicId },
      data: { operationalStatus: status },
    })

    // existing mechanism: subscription-guard.tsx بيوقف الوصول لما الحالة SUSPENDED
    await auditLog({
      clinicId,
      userId: session.userId,
      action: status === "ACTIVE" ? "ACTIVATE" : "DEACTIVATE",
      entityType: "CLINIC",
      entityId: clinicId,
      oldValues: { operationalStatus: existing.operationalStatus },
      newValues: { operationalStatus: status },
    })

    revalidatePath("/super-admin/clinics")
    revalidatePath(`/super-admin/clinics/${clinicId}`)
    return { success: true, message: `Clinic ${status === "ACTIVE" ? "activated" : "deactivated"}.` }
  } catch (error: any) {
    if (error?.name === "AuthorizationError" || error?.name === "AuthenticationError") {
      return { success: false, error: error.message }
    }
    console.error("Set clinic status error:", error)
    return { success: false, error: "Failed to update clinic status." }
  }
}