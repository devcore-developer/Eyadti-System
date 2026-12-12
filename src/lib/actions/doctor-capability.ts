"use server"

// ── Doctor Capability actions (Task 2 §5/§9/§10 — ADMIN بقدرة طبيب) ──
//
// المبدأ (Option A من المواصفة): الطبيب في Nexora صف User.
//   - role = DOCTOR                    → طبيب دايمًا.
//   - role = ADMIN  و isDoctor = true  → أدمن عنده كمان تأهيل طبيب.
//   - role = ADMIN  و isDoctor = false → أدمن بس (مش هيظهر في قوائم الأطباء أبدًا).
//
// كل عمليات الملف دي ضمن نفس العيادة (tenant isolation):
//   ADMIN بيدير مستخدمي عيادته بس، السوبر أدمن بيدير الكل.
//
// §10: إزالة تأهيل الطبيب (أو إيقاف مستخدم طبيب) ممنوعة لو عليه مواعيد
// مستقبلية — لازم إعادة جدولة/إسناد الأول.

import { z } from "zod"
import { prisma } from "@/lib/db"
import { requireUserManagement } from "@/lib/permissions"
import { revalidatePath } from "next/cache"
import { auditLog } from "@/lib/services/audit"
import type { ActionResult } from "@/types"

// ── Schemas ─────────────────────────────────────────────────────────────────

const setCapabilitySchema = z.object({
  userId: z.string().min(1),
  isDoctor: z.boolean(),
  branchIds: z.array(z.string().min(1)).optional(), // اختياري: فروع الطبيب
})

// ── Shared helpers ──────────────────────────────────────────────────────────

/** المواعيد المستقبلية النشطة (اللي بتمنع شل الطبيب) — نفس التعريف لكل الفحوصات. */
async function countFutureAppointments(doctorId: string): Promise<number> {
  return prisma.appointment.count({
    where: {
      doctorId,
      dateTime: { gte: new Date() },
      status: { in: ["SCHEDULED", "CONFIRMED"] },
    },
  })
}

/** فحص المواعيد المستقبلية قبل أي إزالة تأهيل/إيقاف — §10. */
async function assertNoFutureAppointments(doctorId: string): Promise<number | null> {
  const futureAppointments = await countFutureAppointments(doctorId)
  if (futureAppointments > 0) return futureAppointments
  return null
}

// ── Enable / Disable doctor capability ──────────────────────────────────────

export async function setDoctorCapability(
  input: unknown
): Promise<ActionResult<{ primaryPatients?: number }>> {
  try {
    const ctx = await requireUserManagement() // SUPER_ADMIN أو ADMIN بس

    const parsed = setCapabilitySchema.safeParse(input)
    if (!parsed.success) {
      return {
        success: false,
        error: "Validation failed",
        fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
      }
    }
    const { userId, isDoctor, branchIds } = parsed.data

    const target = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, clinicId: true, role: true, isDoctor: true, status: true },
    })
    if (!target) return { success: false, error: "User not found" }

    // Tenant isolation: الأدمن بيدير مستخدمي عيادته بس.
    if (ctx.role === "ADMIN") {
      if (!ctx.clinicId || target.clinicId !== ctx.clinicId) {
        return { success: false, error: "You can only manage users in your own clinic." }
      }
    }

    if (target.role === "DOCTOR") {
      return { success: false, error: "This user is already a doctor by role." }
    }
    if (target.role !== "ADMIN") {
      return { success: false, error: "Doctor capability can only be enabled or disabled for ADMIN accounts." }
    }

    if (isDoctor) {
      // ── تفعيل التأهيل ──
      if (target.status !== "ACTIVE") {
        return { success: false, error: "Inactive users cannot be granted doctor capability." }
      }

      if (branchIds) {
        const validBranches = await prisma.branch.findMany({
          where: { id: { in: branchIds }, clinicId: target.clinicId },
          select: { id: true },
        })
        if (validBranches.length !== branchIds.length) {
          return { success: false, error: "One or more branches do not belong to this user's clinic." }
        }
      }

      const updated = await prisma.user.update({
        where: { id: target.id },
        data: { isDoctor: true },
      })

      if (branchIds) {
        await prisma.$transaction([
          prisma.doctorBranch.deleteMany({ where: { doctorId: target.id } }),
          prisma.doctorBranch.createMany({
            data: branchIds.map((branchId) => ({ doctorId: target.id, branchId })),
          }),
        ])
      }

      await auditLog({
        clinicId: target.clinicId,
        userId: ctx.userId,
        action: "UPDATE",
        entityType: "USER",
        entityId: target.id,
        oldValues: { isDoctor: target.isDoctor },
        newValues: { isDoctor: updated.isDoctor, branches: branchIds ?? "unchanged" },
      })
    } else {
      // ── إزالة التأهيل — §10: ممنوع لو عليه مواعيد مستقبلية ──
      const futureAppointments = await assertNoFutureAppointments(target.id)
      if (futureAppointments !== null) {
        return {
          success: false,
          error: `This admin doctor still has ${futureAppointments} upcoming appointment(s). Reassign or cancel them before removing the doctor capability.`,
        }
      }

      const primaryPatients = await prisma.patient.count({
        where: { primaryDoctorId: target.id, clinicId: target.clinicId },
      })

      const updated = await prisma.user.update({
        where: { id: target.id },
        data: { isDoctor: false },
      })

      await auditLog({
        clinicId: target.clinicId,
        userId: ctx.userId,
        action: "UPDATE",
        entityType: "USER",
        entityId: target.id,
        oldValues: { isDoctor: target.isDoctor },
        newValues: { isDoctor: updated.isDoctor },
      })

      // معلومة للواجهة: لو > 0 المرضى لسه مسجلين باسمه كطبيب مسؤول
      // (مش مانع — بس الواجهة تعرض تنبيه إعادة الإسناد).
      revalidatePath("/dashboard", "layout")
      return { success: true, data: { primaryPatients } }
    }

    revalidatePath("/dashboard", "layout")
    revalidatePath("/dashboard/users")
    return { success: true }
  } catch (error: any) {
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: "Failed to update doctor capability." }
  }
}

// ── قراءة حالة التأهيل (للتوغل/الـ toggle UI) ────────────────────────────────

export async function getDoctorCapability(
  userId: string
): Promise<
  ActionResult<{
    isDoctor: boolean
    role: string
    status: string
    branches: { id: string; name: string }[]
    futureAppointments: number
    primaryPatients: number
  }>
> {
  try {
    const ctx = await requireUserManagement()

    const target = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        clinicId: true,
        role: true,
        isDoctor: true,
        status: true,
        doctorBranches: { select: { branch: { select: { id: true, name: true } } } },
      },
    })
    if (!target) return { success: false, error: "User not found" }

    if (ctx.role === "ADMIN") {
      if (!ctx.clinicId || target.clinicId !== ctx.clinicId) {
        return { success: false, error: "You can only manage users in your own clinic." }
      }
    }

    const [futureAppointments, primaryPatients] = await Promise.all([
      countFutureAppointments(target.id),
      prisma.patient.count({ where: { primaryDoctorId: target.id, clinicId: target.clinicId } }),
    ])

    return {
      success: true,
      data: {
        isDoctor: target.isDoctor,
        role: target.role,
        status: target.status,
        branches: target.doctorBranches.map((db) => ({ id: db.branch.id, name: db.branch.name })),
        futureAppointments,
        primaryPatients,
      },
    }
  } catch (error: any) {
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: "Failed to load doctor capability." }
  }
}

// ── §10: helper جاهز لأكشن الإيقاف/تغيير الدور الموجود عندك ──────────────────
//
// قبل ما toggleUserStatus / updateUser عندك يحط status = INACTIVE أو يغير
// الدور من طبيب لحاجة تانية، نادي الدالة دي — لو رجعت allowed: false
// ارفض العملية برسالة واضحة فيها عدد المواعيد المستقبلية.
export async function validateDoctorDeactivation(
  userId: string
): Promise<ActionResult<{ allowed: boolean; futureAppointments: number }>> {
  try {
    const ctx = await requireUserManagement()

    const target = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, clinicId: true, role: true, isDoctor: true, status: true },
    })
    if (!target) return { success: false, error: "User not found" }

    if (ctx.role === "ADMIN") {
      if (!ctx.clinicId || target.clinicId !== ctx.clinicId) {
        return { success: false, error: "You can only manage users in your own clinic." }
      }
    }

    const isDoctorUser = target.role === "DOCTOR" || (target.role === "ADMIN" && target.isDoctor)
    if (!isDoctorUser) return { success: true, data: { allowed: true, futureAppointments: 0 } }

    const futureAppointments = await countFutureAppointments(target.id)
    return { success: true, data: { allowed: futureAppointments === 0, futureAppointments } }
  } catch (error: any) {
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: "Failed to validate doctor deactivation." }
  }
}