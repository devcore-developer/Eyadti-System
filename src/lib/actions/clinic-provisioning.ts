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
import { hashPassword } from "@/lib/password" // ✨ TASK 1: نفس آلية الـ hashing الموجودة (bcryptjs, 12 rounds)
import { FEATURES, getFeature } from "@/lib/features/catalog" // ✨ TASK 2 (Part 4)
// ✨ SMART CLINIC SETUP: الخريطة الموحدة من استبيان الـ onboarding إلى نماذج النظام
import { buildImportPreview, type ImportedServiceItem } from "@/lib/onboarding/import-mapper"
import { onboardingDraftSchema, type OnboardingDraft } from "@/lib/validations/onboarding"

// ═══════════════════════════════════════════════════════════════
// ✨ MODIFIED (Manual Account Credentials fix — TASK 1 + TASK 2):
// إنشاء عيادة كاملة (عيادة + إعدادات + فرع أساسي + اشتراك على خطة موجودة
// + حساب مدير + دكاترة + ريسبشن) من صفحة All Clinics.
//
// ما تغيّر عن النسخة السابقة:
// - ✨ TASK 1: مفيش أي إيميل في الـ flow ده خالص. كل حساب بيتإنشاء بباسورد
//   مبدئي يدخله السوبر أدمن (hashed بـ hashPassword الموجودة) — الحسابات
//   تقدر تسجّل دخول فورًا بدون أي دعوة أو تحقق إيميل. رسائل "تم إرسال دعوة"
//   اتشالت من الرد كليًا.
// - ✨ TASK 2: الرد بيرجع counts محسوبة من نتائج الإنشاء الفعلية جوّه
//   الـ transaction (provisioned[]) — مش من طول المصفوفات ولا من state.
// - الباسوردات النصية بتنفذ hash قبل الـ transaction (Promise.all) وبتترجع
//   للسوبر أدمن مرة واحدة في الرد لليد اليدوي — عمرها ما بتتخزن نصيًا ولا
//   بتتكتب في أي log أو audit entry.
//
// مبادئ التصميم الثابتة (زي ما هي):
// - كل حاجة بتتنفذ server-side وبتتعمل في transaction واحدة —
//   لو أي خطوة فشلت مفيش orphan records (نمط signupAction).
// - مفيش باسوردات نصية ولا توكنات في الـ audit logs أو الردود.
// - resendInvitation وgetClinicProvisioningSummary لسه شغالين زي ما هما
//   لأي حسابات دعوات تانية — التغيير محصور في الـ wizard flow ده بس.
// ═══════════════════════════════════════════════════════════════

const INVITATION_EXPIRY_HOURS = 48 // مستخدم في resendInvitation — من غير أي تغيير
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

type StaffInput = { fullName: string; email: string; phone?: string; specialty?: string; degree?: string; password?: string }

// ✨ TASK 2 (Part 4): افتراضي الخطة لكل ميزة — بنفس منطق المحرك (buildPlanIncluded):
//   core → دايمًا متاح • planFlag → عمود الخطة نفسه • بدون planFlag → متاحة افتراضيًا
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

// ─── Overview (All Clinics page) ─────────────────────────────────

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

// ─── Create Clinic Wizard (server-side provisioning) ─────────────

// ✨ TASK 1: الحساب بيتأكد من إنه اتأنشأ فعلًا (id حقيقي من الـ transaction)
// والباسورد النصي بيرجع للسوبر أدمن مرة واحدة فقط لليد اليدوي.
type ProvisionedAccount = {
  id: string
  name: string
  email: string
  role: string
  temporaryPassword: string
}

// ✨ TASK 2: counts محسوبة من نتائج الإنشاء الفعلية — مش من state ولا hardcoded.
// ✨ SMART SETUP: لما الإنشاء يتربط بطلب onboarding، الرد بيرجع ملخص الاستيراد.
export type CreateClinicResult = {
  clinicId: string
  clinicName: string
  accounts: ProvisionedAccount[]
  counts: { admins: number; doctors: number; receptionists: number }
  onboarding: null | {
    requestId: string
    doctorName: string
    servicesImported: number
    visitTypesImported: number
  }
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

    // ── ✨ SMART CLINIC SETUP: ربط طلب الـ onboarding والاستيراد من مصدره ──
    // الـ Super Admin مبيعدش يدخل نفس البيانات مرتين: بنرجع لطلب الـ onboarding
    // من الداتابيز مباشرة (مش بناخد البيانات المستوردة من الـ client) وبنعيد
    // اشتقاق الـ mapping عند الإنشاء من نفس الملف المشترك (import-mapper).
    let onboardingRequestId: string | null = null
    let onboardingDoctorName: string | null = null
    let importedServices: ImportedServiceItem[] = []
    if (input.onboardingRequestId) {
      const request = await prisma.doctorOnboardingRequest.findUnique({
        where: { id: input.onboardingRequestId },
        select: {
          id: true,
          doctorName: true,
          draftData: true,
          submittedAt: true,
          provisionedClinicId: true,
        },
      })
      if (!request) {
        return { success: false, error: "Linked onboarding request was not found." }
      }
      if (request.provisionedClinicId) {
        return {
          success: false,
          error:
            "This onboarding request is already linked to a created clinic. Nothing was created — aborting to prevent duplicates.",
        }
      }
      if (!request.submittedAt) {
        return { success: false, error: "The doctor has not submitted this onboarding form yet." }
      }

      const draftParsed = onboardingDraftSchema.safeParse(request.draftData)
      const preview = buildImportPreview(
        draftParsed.success ? (draftParsed.data as OnboardingDraft) : null,
        request.doctorName
      )
      if (input.importServices) {
        importedServices = preview.services.importable
      }
      onboardingRequestId = request.id
      onboardingDoctorName = request.doctorName
    }

    // ── فحوصات التفرد قبل الـ transaction ─────────────────────────
    // 1) البريد الإيميلي مطلوب يكوّن فريد على مستوى المنصة (email @unique
    //    وكل مستخدم مرتبط بعيادة واحدة) — لو الإيميل موجود بنرفض بوضوح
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

    // ✨ TASK 2 (Part 4): الـ overrides الابتدائية = **فقط الفروق** عن افتراضي الخطة —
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

    // ── فترة الاشتراك (نفس قواعد signup/renew الموجودة) ──────────
    const isTrial = input.startWithTrial
    const startDate = new Date()
    const periodDays = isTrial ? TRIAL_DAYS : input.billingCycle === "YEARLY" ? 365 : 30
    const endDate = new Date(startDate.getTime() + periodDays * 24 * 60 * 60 * 1000)

    // ✨ TASK 1: الـ hashing بيحصل قبل الـ transaction (bcrypt 12 rounds لكل حساب
    // بالتوازي) — عشان الـ transaction يفضل قصيرة. الباسوردات النصية عمرها ما
    // بتلمس الداتابيز ولا أي log — الـ hash بس هو اللي بيتخزن.
    const adminPasswordHash = await hashPassword(input.admin.password)
    const doctorPasswordHashes = await Promise.all(input.doctors.map((d) => hashPassword(d.password)))
    const receptionistPasswordHashes = await Promise.all(input.receptionists.map((r) => hashPassword(r.password)))

    const provisioned: ProvisionedAccount[] = []
    // ✨ SMART SETUP: نتائج استيراد الخدمات الفعلية (بتتعبى جوّه الـ transaction)
    let servicesImported = 0
    let visitTypesImported = 0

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

      // ✨ TASK 1: حساب المدير بباسورد فعلي — يسجل دخول فورًا. مفيش resetToken
      // ولا دعوة؛ تغيير الباسورد بعدين بيتم من Users & Roles كالمعتاد.
      const admin = await tx.user.create({
        data: {
          name: input.admin.fullName.trim(),
          email: input.admin.email.toLowerCase().trim(),
          role: "ADMIN",
          clinicId: newClinic.id,
          status: "ACTIVE",
          allBranchAccess: true,
          password: adminPasswordHash,
          // ✨ Smart Setup: التخصص/الدرجة العلمية من ملف الطبيب في الاستبيان
          specialty: input.admin.specialty?.trim() || null,
          degree: input.admin.degree?.trim() || null,
        },
      })
      provisioned.push({
        id: admin.id,
        name: admin.name,
        email: admin.email,
        role: "ADMIN",
        temporaryPassword: input.admin.password,
      })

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
          // ✨ Smart Setup: تفاصيل العيادة الإضافية من الاستبيان → أعمدة ClinicSettings الحقيقية
          website: input.clinic.website?.trim() || null,
          locationUrl: input.clinic.locationUrl?.trim() || null,
          taxNumber: input.clinic.taxNumber?.trim() || null,
          currency: input.settings.currency,
          timezone: input.settings.timezone,
          defaultAppointmentDuration: input.settings.defaultAppointmentDuration,
          paymentWorkflow: input.settings.paymentWorkflow,
          enableNotifications: input.settings.enableNotifications,
          // ✨ Smart Setup: تفضيل الحجز الإلكتروني الصريح من الدكتور — لو مجاوبش
          // يفضل false زي ما هو؛ تفعيل الميزة نفسها بيفضل محكوم بالخطة/الـ overrides
          enableOnlineBooking: input.settings.enableOnlineBooking ?? false,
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

      // ✨ TASK 2 (Part 4): تخزين فروق الميزات الابتدائية داخل نفس الـ transaction —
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

      // ── ✨ SMART SETUP: الخدمات والأسعار المستوردة من استبيان الـ onboarding ──
      // نفس بنية الخدمات والأسعار الحالية (ClinicVisitType لسعر الكشف + ClinicService
      // لكاتالوج الخدمات/الفواتير) — بدون أي نظام جديد. createMany + skipDuplicates
      // ([clinicId, name] unique) مع إعادة المحاولة مفيش فيها تكرار سجلات.
      if (onboardingRequestId && importedServices.length > 0) {
        const visitTypes = await tx.clinicVisitType.createMany({
          data: importedServices.map((s, i) => ({
            clinicId: newClinic.id,
            name: s.name,
            defaultPrice: s.price,
            sortOrder: i,
          })),
          skipDuplicates: true,
        })
        const services = await tx.clinicService.createMany({
          data: importedServices.map((s, i) => ({
            clinicId: newClinic.id,
            name: s.name,
            price: s.price,
            category: s.category || null,
            sortOrder: i,
          })),
          skipDuplicates: true,
        })
        visitTypesImported = visitTypes.count
        servicesImported = services.count
      }

      // ── ✨ SMART SETUP: ربط طلب الـ onboarding جوّه نفس الـ transaction ──
      // الحالة بتبقى ACTIVATED بعد نجاح الإنشاء الفعلي فقط (عكس أي ربط قبل
      // الـ transaction). updateMany المشروط بـ provisionedClinicId: null
      // بيمنع سباق الإرسال المزدوج: لو عملية تانية ربطت الطلب قبلنا count=0
      // → نرمي خطأ → الـ transaction كلها rollback بالكامل.
      if (onboardingRequestId) {
        const linked = await tx.doctorOnboardingRequest.updateMany({
          where: { id: onboardingRequestId, provisionedClinicId: null },
          data: {
            status: "ACTIVATED",
            provisionedClinicId: newClinic.id,
            provisionedUserId: admin.id,
            activatedAt: startDate,
          },
        })
        if (linked.count === 0) {
          throw new Error("ONBOARDING_ALREADY_LINKED")
        }
        await tx.auditLog.create({
          data: {
            clinicId: newClinic.id,
            userId: session.userId,
            action: "ONBOARDING_REQUEST_ACTIVATED",
            entityType: "ONBOARDING_REQUEST",
            entityId: onboardingRequestId,
            // مفيش أي بيانات حساسة هنا — IDs وأعداد فقط
            newValues: { clinicId: newClinic.id, userId: admin.id, servicesImported, visitTypesImported },
          },
        })
      }


      for (let i = 0; i < input.doctors.length; i++) {
        const doctor = input.doctors[i]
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
            password: doctorPasswordHashes[i],
          },
        })
        provisioned.push({
          id: created.id,
          name: created.name,
          email: created.email,
          role: "DOCTOR",
          temporaryPassword: doctor.password,
        })
        if (assignToBranch) {
          await tx.doctorBranch.create({
            data: { doctorId: created.id, branchId: primaryBranch.id },
          })
        }
      }

      for (let i = 0; i < input.receptionists.length; i++) {
        const receptionist = input.receptionists[i]
        const created = await tx.user.create({
          data: {
            name: receptionist.fullName.trim(),
            email: receptionist.email.toLowerCase().trim(),
            role: "RECEPTIONIST",
            clinicId: newClinic.id,
            status: "ACTIVE",
            allBranchAccess: false,
            password: receptionistPasswordHashes[i],
          },
        })
        provisioned.push({
          id: created.id,
          name: created.name,
          email: created.email,
          role: "RECEPTIONIST",
          temporaryPassword: receptionist.password,
        })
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
    // ✨ TASK 1: مفيش INVITATION_SENT خالص — بنتسجل إن الحساب اتعمل بباسورد
    // مبدئي من السوبر أدمن. مفيش أي باسورد نصي هنا.
    await auditLog({
      clinicId: clinic.id,
      userId: session.userId,
      action: "CREATE",
      entityType: "CLINIC",
      entityId: clinic.id,
      newValues: {
        name: clinic.name,
        slug: clinic.slug,
        plan: plan.name,
        billingCycle: input.billingCycle,
        trial: isTrial,
        // ✨ Smart Setup: تتبع الاستيراد في الـ audit — IDs وأعداد فقط
        ...(onboardingRequestId
          ? { onboardingRequestId, onboardingDoctorName, servicesImported, visitTypesImported }
          : {}),
      },
    })

    for (const account of provisioned) {
      await auditLog({
        clinicId: clinic.id,
        userId: session.userId,
        action: "CREATE",
        entityType: "USER",
        entityId: account.id,
        newValues: { name: account.name, email: account.email, role: account.role, credentialsSetBySuperAdmin: true },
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

    // ✨ TASK 2 (Part 4): audit لاختيار الميزات الابتدائي (لو في فيه فروق اتخزنت)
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

    // ✨ TASK 2: العد من نتائج الإنشاء الفعلية — provisioned[] بيتزوّد بس بعد ما
    // tx.user.create ينجح، ولو أي create فشل الـ transaction كلها بترجع rollback
    // فمفيش عد جزئي ولا عد مكرر على إعادة المحاولة.
    const counts = {
      admins: provisioned.filter((a) => a.role === "ADMIN").length,
      doctors: provisioned.filter((a) => a.role === "DOCTOR").length,
      receptionists: provisioned.filter((a) => a.role === "RECEPTIONIST").length,
    }

    revalidatePath("/super-admin/clinics")
    revalidatePath("/super-admin")

    // ✨ TASK 1: الرد بيحتوي الباسوردات النصية مرة واحدة فقط لتسليم يدوي فوري —
    // مش بتتخزن في أي مكان (ولا localStorage ولا session storage ولا DB).
    return {
      success: true,
      data: {
        clinicId: clinic.id,
        clinicName: clinic.name,
        accounts: provisioned,
        counts,
        // ✨ Smart Setup: ملخص الاستيراد — النتائج الفعلية من الـ transaction
        onboarding: onboardingRequestId
          ? {
              requestId: onboardingRequestId,
              doctorName: onboardingDoctorName || "",
              servicesImported,
              visitTypesImported,
            }
          : null,
      },
    }
  } catch (error) {
    // ✨ Smart Setup: سباق الربط (إرسال مزدوج) — الـ transaction اترجعت بالكامل
    if ((error as Error)?.message === "ONBOARDING_ALREADY_LINKED") {
      return {
        success: false,
        error:
          "This onboarding request was already linked to a clinic by another run. Nothing was created or duplicated.",
      }
    }
    const errCode = (error as { code?: string })?.code
    if (errCode === "P2002") {
      return { success: false, error: "A clinic or account with the same unique value already exists." }
    }
    console.error("Clinic provisioning error:", error)
    return { success: false, error: (error as Error)?.message || "Failed to create clinic." }
  }
}

// ─── Resend Invitation ────────────────────────────────────────────
// (زي ما هي — flow مستقل لأي حسابات دعوات قديمة/أخرى؛ مش جزء من الـ wizard)

export async function resendInvitation(userId: string): Promise<ActionResult<{ invitationUrl: string; delivery: "SENT" | "FAILED" | "NOT_CONFIGURED" }>> {
  try {
    await requireRole("SUPER_ADMIN")

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { clinic: { select: { id: true, name: true } } },
    })
    if (!user) return { success: false, error: "Account not found." }

    // لو المستخدم فعّّل حسابه (عيّن باسورد) مفيش دعوة تتبعت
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
        const { sendStaffInvitationEmail } = await import("@/lib/email")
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

// ─── Provisioning Summary (success banner + staff statuses) ──────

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

// ─── Edit Clinic (All Clinics → Edit Clinic action) ──────────────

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

    // نلبقي ClinicSettings.clinicName متطابق مع اسم العيادة (لو الإعدادات موجودة)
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

// ─── Clinic Operational Status (Activate / Deactivate) ───────────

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