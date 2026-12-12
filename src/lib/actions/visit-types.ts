"use server"

// src/lib/actions/visit-types.ts
// ✨ TASK 4 (spec §10/§11/§13/§22): إدارة أنواع الزيارات المخصصة (Visit Types & Fees).
//
// - قسم إعداد العيادة (Settings → Visit Types & Fees) — مسار /settings/visit-types.
// - صلاحيات §29: Clinic Administrator فقط (SUPER_ADMIN/ADMIN). الاستقبال (RECEPTIONIST)
//   بيستخدم الأنواع النشطة في الحجز عبر getActiveVisitTypesForBooking() — من غير
//   أي صلاحية تعديل على الأسعار الدائمة.
// - عزل tenant كامل: كل استعلام scoped بـ clinicId من الجلسة — مستحيل لمسة لأنواع
//   عيادة تانية (§30).
// - الحذف الآمن: النوع المربوط بمواعيد/زيارات تاريخية ميتحذفش — بيتقفل (deactivate)
//   بدل الحذف عشان السجلات التاريخية تفضل بتعرض الاسم والسعر الأصلي (§21/§22/§32).

import { prisma } from "@/lib/db"
import { requireRole } from "@/lib/permissions"
import { z } from "zod"
import type { ActionResult } from "@/types"
import { revalidatePath } from "next/cache"
import { auditLog } from "@/lib/services/audit"

const visitTypeSchema = z.object({
  name: z.string().trim().min(1, "Visit type name is required").max(80),
  nameAr: z.string().trim().max(80).optional().or(z.literal("")),
  description: z.string().trim().max(300).optional().or(z.literal("")),
  defaultPrice: z.coerce.number().min(0, "Price cannot be negative"),
  isActive: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).default(0),
})

function str(formData: FormData, key: string): string {
  return ((formData.get(key) as string) || "").trim()
}

// ─── List (settings page) ────────────────────────────

export type ClinicVisitTypeRow = {
  id: string
  name: string
  nameAr: string | null
  description: string | null
  defaultPrice: number
  isActive: boolean
  sortOrder: number
  appointmentsCount: number
  visitsCount: number
}

export async function getClinicVisitTypes(): Promise<ActionResult<ClinicVisitTypeRow[]>> {
  try {
    const { clinicId } = await requireRole("SUPER_ADMIN", "ADMIN")

    const types = await prisma.clinicVisitType.findMany({
      where: { clinicId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      include: {
        _count: { select: { appointments: true, visits: true } },
      },
    })

    return {
      success: true,
      data: types.map((t) => ({
        id: t.id,
        name: t.name,
        nameAr: t.nameAr,
        description: t.description,
        defaultPrice: Number(t.defaultPrice),
        isActive: t.isActive,
        sortOrder: t.sortOrder,
        appointmentsCount: t._count.appointments,
        visitsCount: t._count.visits,
      })),
    }
  } catch (error: any) {
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: "Failed to load visit types." }
  }
}

// ─── Active types (receptionist booking dropdown — §14) ──

export type BookableVisitType = {
  id: string
  name: string
  nameAr: string | null
  defaultPrice: number
}

export async function getActiveVisitTypesForBooking(): Promise<ActionResult<BookableVisitType[]>> {
  try {
    const { clinicId } = await requireRole("SUPER_ADMIN", "ADMIN", "DOCTOR", "RECEPTIONIST")

    const types = await prisma.clinicVisitType.findMany({
      where: { clinicId, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, nameAr: true, defaultPrice: true },
    })

    return {
      success: true,
      data: types.map((t) => ({ id: t.id, name: t.name, nameAr: t.nameAr, defaultPrice: Number(t.defaultPrice) })),
    }
  } catch (error: any) {
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: "Failed to load visit types." }
  }
}

// ─── Create ──────────────────────────────────────────

export async function createVisitType(formData: FormData): Promise<ActionResult> {
  try {
    const { clinicId, userId } = await requireRole("SUPER_ADMIN", "ADMIN")

    const raw = {
      name: str(formData, "name"),
      nameAr: str(formData, "nameAr"),
      description: str(formData, "description"),
      defaultPrice: str(formData, "defaultPrice"),
      isActive: (formData.get("isActive") as string) === "true",
      sortOrder: str(formData, "sortOrder") || "0",
    }

    const validated = visitTypeSchema.safeParse(raw)
    if (!validated.success) {
      return {
        success: false,
        error: "Validation failed",
        fieldErrors: validated.error.flatten().fieldErrors as Record<string, string[]>,
      }
    }

    // أول نوع في العيادة ياخد sortOrder 0 تلقائيًا — الباقي بعد آخر عنصر
    const maxSort = await prisma.clinicVisitType.aggregate({
      where: { clinicId },
      _max: { sortOrder: true },
    })

    const created = await prisma.clinicVisitType.create({
      data: {
        clinicId,
        name: validated.data.name,
        nameAr: validated.data.nameAr || null,
        description: validated.data.description || null,
        defaultPrice: validated.data.defaultPrice,
        isActive: validated.data.isActive,
        sortOrder: str(formData, "sortOrder") ? validated.data.sortOrder : (maxSort._max.sortOrder ?? -1) + 1,
      },
    })

    await auditLog({
      clinicId,
      userId,
      action: "CREATE" as any,
      entityType: "VISIT_TYPE",
      entityId: created.id,
      newValues: created,
    })
  } catch (error: any) {
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    if (error?.code === "P2002") {
      return { success: false, error: "A visit type with this name already exists in your clinic." }
    }
    console.error(error)
    return { success: false, error: error.message || "Failed to create visit type." }
  }

  revalidatePath("/settings/visit-types")
  return { success: true }
}

// ─── Update (name / price / order — §10) ─────────────

export async function updateVisitType(id: string, formData: FormData): Promise<ActionResult> {
  try {
    const { clinicId, userId } = await requireRole("SUPER_ADMIN", "ADMIN")

    const existing = await prisma.clinicVisitType.findFirst({ where: { id, clinicId } })
    if (!existing) return { success: false, error: "Visit type not found" }

    const raw = {
      name: str(formData, "name"),
      nameAr: str(formData, "nameAr"),
      description: str(formData, "description"),
      defaultPrice: str(formData, "defaultPrice"),
      isActive: (formData.get("isActive") as string) === "true",
      sortOrder: str(formData, "sortOrder") || String(existing.sortOrder),
    }

    const validated = visitTypeSchema.safeParse(raw)
    if (!validated.success) {
      return {
        success: false,
        error: "Validation failed",
        fieldErrors: validated.error.flatten().fieldErrors as Record<string, string[]>,
      }
    }

    const updated = await prisma.clinicVisitType.update({
      where: { id },
      data: {
        name: validated.data.name,
        nameAr: validated.data.nameAr || null,
        description: validated.data.description || null,
        defaultPrice: validated.data.defaultPrice,
        isActive: validated.data.isActive,
        sortOrder: validated.data.sortOrder,
      },
    })

    // §32: تغيير السعر الافتراضي مبيأثرش على الزيارات القديمة — السناب شوت
    // على كل موعد/زيارة بيفضل محفوظ زي ما هو.
    await auditLog({
      clinicId,
      userId,
      action: "UPDATE" as any,
      entityType: "VISIT_TYPE",
      entityId: id,
      oldValues: { name: existing.name, defaultPrice: Number(existing.defaultPrice), isActive: existing.isActive, sortOrder: existing.sortOrder },
      newValues: { name: updated.name, defaultPrice: Number(updated.defaultPrice), isActive: updated.isActive, sortOrder: updated.sortOrder },
    })
  } catch (error: any) {
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    if (error?.code === "P2002") {
      return { success: false, error: "A visit type with this name already exists in your clinic." }
    }
    console.error(error)
    return { success: false, error: error.message || "Failed to update visit type." }
  }

  revalidatePath("/settings/visit-types")
  return { success: true }
}

// ─── Activate / Deactivate (§22: الأرشفة الآمنة) ─────

export async function setVisitTypeActive(id: string, isActive: boolean): Promise<ActionResult> {
  try {
    const { clinicId, userId } = await requireRole("SUPER_ADMIN", "ADMIN")

    const existing = await prisma.clinicVisitType.findFirst({ where: { id, clinicId } })
    if (!existing) return { success: false, error: "Visit type not found" }

    await prisma.clinicVisitType.update({ where: { id }, data: { isActive } })

    await auditLog({
      clinicId,
      userId,
      action: isActive ? "ACTIVATE" as any : "DEACTIVATE" as any,
      entityType: "VISIT_TYPE",
      entityId: id,
      oldValues: { isActive: existing.isActive },
      newValues: { isActive },
    })
  } catch (error: any) {
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: error.message || "Failed to update visit type status." }
  }

  revalidatePath("/settings/visit-types")
  return { success: true }
}

// ─── Display order (up/down swap — §10) ──────────────

export async function moveVisitType(id: string, direction: "up" | "down"): Promise<ActionResult> {
  try {
    const { clinicId, userId } = await requireRole("SUPER_ADMIN", "ADMIN")

    const types = await prisma.clinicVisitType.findMany({
      where: { clinicId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true, sortOrder: true },
    })

    const index = types.findIndex((t) => t.id === id)
    if (index === -1) return { success: false, error: "Visit type not found" }

    const swapWith = direction === "up" ? index - 1 : index + 1
    if (swapWith < 0 || swapWith >= types.length) return { success: true } // بالفعل في الطرف

    await prisma.$transaction(async (tx) => {
      await tx.clinicVisitType.update({
        where: { id: types[index].id },
        data: { sortOrder: types[swapWith].sortOrder },
      })
      await tx.clinicVisitType.update({
        where: { id: types[swapWith].id },
        data: { sortOrder: types[index].sortOrder },
      })
    })

    await auditLog({
      clinicId,
      userId,
      action: "REORDER" as any,
      entityType: "VISIT_TYPE",
      entityId: id,
      newValues: { direction },
    })
  } catch (error: any) {
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: error.message || "Failed to reorder visit types." }
  }

  revalidatePath("/settings/visit-types")
  return { success: true }
}

// ─── Delete (فقط لو آمن — §10/§21/§22) ───────────────

export async function deleteVisitType(id: string): Promise<ActionResult> {
  try {
    const { clinicId, userId } = await requireRole("SUPER_ADMIN", "ADMIN")

    const existing = await prisma.clinicVisitType.findFirst({ where: { id, clinicId } })
    if (!existing) return { success: false, error: "Visit type not found" }

    const [appointments, visits] = await Promise.all([
      prisma.appointment.count({ where: { visitTypeId: id } }),
      prisma.visit.count({ where: { visitTypeId: id } }),
    ])

    if (appointments > 0 || visits > 0) {
      return {
        success: false,
        error: `This visit type is referenced by ${appointments + visits} historical appointment(s)/visit(s) and cannot be deleted. Deactivate it instead — history stays intact.`,
      }
    }

    await prisma.clinicVisitType.delete({ where: { id } })

    await auditLog({
      clinicId,
      userId,
      action: "DELETE" as any,
      entityType: "VISIT_TYPE",
      entityId: id,
      oldValues: { name: existing.name, defaultPrice: Number(existing.defaultPrice) },
    })
  } catch (error: any) {
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: error.message || "Failed to delete visit type." }
  }

  revalidatePath("/settings/visit-types")
  return { success: true }
}