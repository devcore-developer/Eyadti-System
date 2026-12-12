"use server"

// ── TASK 2 UPDATES (نفس ملف src/lib/actions/patients.ts للدوال المشتركة) ──
//
// 1) حارس الميزة (§20): requireRole للصلاحيات + assertClinicFeature(clinicId, "PATIENTS") للميزة.
// 2) الطبيب المسؤول (§7/§8): primaryDoctorId بيتحقق سيرفر سايد بـ requireEligibleDoctor.
//
// ملاحظة: النسخة الكاملة (بحث + حذف آمن + أرشفة + تاريخ طبي) في
// src/lib/actions/patients.ts — الملف ده للدوال الأساسية بس زي Task 1.

import { prisma } from "@/lib/db"
import { requireRole } from "@/lib/permissions" // ← استخدمنا الدالة الجديدة
import { assertClinicFeature } from "@/lib/features/feature-check" // ← TASK 2 (hotfix: façade متوافقة مع كل إصدارات entitlements)
import { requireEligibleDoctor } from "@/lib/features/doctor-eligibility" // ← TASK 2
import { patientCreateSchema, patientUpdateSchema } from "@/lib/validations/patient"
import type { ActionResult } from "@/types"
import { revalidatePath } from "next/cache"
import { Gender } from "@prisma/client"
import { notifyPatientCreated } from "@/lib/notifications/events"
import { enforceUsageLimit } from "@/lib/services/usage-limits"
import { auditLog } from "@/lib/services/audit"

// ─── Create Patient ──────────────────────────────────
export async function createPatient(formData: FormData): Promise<ActionResult> {
  try {
    // ✅ مسموح للأدمين والدكتور والريسبشن (والسوبر أدمن بيعدي من غير سؤال)
    const { clinicId, userId } = await requireRole("ADMIN", "DOCTOR", "RECEPTIONIST")
    // ✅ TASK 2: حارس الميزة — الصلاحيات فوق، والميزة هنا (§20)
    await assertClinicFeature(clinicId, "PATIENTS")

    const raw = {
      fullName: formData.get("fullName") as string,
      phone: (formData.get("phone") as string) || "",
      email: (formData.get("email") as string) || "",
      gender: (formData.get("gender") as string) || "",
      dateOfBirth: (formData.get("dateOfBirth") as string) || "",
      address: (formData.get("address") as string) || "",
    }

    const validated = patientCreateSchema.safeParse(raw)
    if (!validated.success) {
      return {
        success: false,
        error: "Validation failed",
        fieldErrors: validated.error.flatten().fieldErrors as Record<string, string[]>,
      }
    }

    // ✅ TASK 2 (§7/§8): الطبيب المسؤول إجباري عند الإنشاء + تحقق سيرفر سايد
    const primaryDoctorId = ((formData.get("primaryDoctorId") as string) || "").trim()
    await requireEligibleDoctor(clinicId, primaryDoctorId)

    await enforceUsageLimit(clinicId, "PATIENTS")

    const patient = await prisma.patient.create({
      data: {
        fullName: validated.data.fullName.trim(),
        phone: validated.data.phone.trim(),
        email: validated.data.email?.trim() || null,
        gender: validated.data.gender as Gender,
        dateOfBirth: validated.data.dateOfBirth ? new Date(validated.data.dateOfBirth) : null,
        address: validated.data.address?.trim() || null,
        primaryDoctorId: primaryDoctorId, // ← TASK 2: الطبيب المسؤول
        clinicId: clinicId, // ← استخدام الـ clinicId الجاهز
      },
    })

    if (patient) {
      await notifyPatientCreated(patient.id, patient.fullName, clinicId, userId)

      await auditLog({
        clinicId: clinicId,
        userId: userId,
        action: "CREATE",
        entityType: "PATIENT",
        entityId: patient.id,
        newValues: patient,
      })
    }
  } catch (error: any) {
    if (error.name === "FeatureDisabledError") return { success: false, error: "This feature is not available for your clinic." }
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: error.message || "Failed to create patient." }
  }

  revalidatePath("/patients")
  return { success: true }
}

// ─── Update Patient ──────────────────────────────────
export async function updatePatient(
  patientId: string,
  formData: FormData
): Promise<ActionResult> {
  try {
    // ✅ مسموح للأدمين والدكتور (والسوبر أدمن)
    const { clinicId, userId } = await requireRole("ADMIN", "DOCTOR")
    // ✅ TASK 2: حارس الميزة (§20)
    await assertClinicFeature(clinicId, "PATIENTS")

    const existing = await prisma.patient.findFirst({
      where: { id: patientId, clinicId: clinicId },
    })
    if (!existing) return { success: false, error: "Patient not found" }

    const raw = {
      fullName: formData.get("fullName") as string,
      phone: (formData.get("phone") as string) || "",
      email: (formData.get("email") as string) || "",
      gender: (formData.get("gender") as string) || "",
      dateOfBirth: (formData.get("dateOfBirth") as string) || "",
      address: (formData.get("address") as string) || "",
    }

    const validated = patientUpdateSchema.safeParse(raw)
    if (!validated.success) {
      return {
        success: false,
        error: "Validation failed",
        fieldErrors: validated.error.flatten().fieldErrors as Record<string, string[]>,
      }
    }

    // ✅ TASK 2 (§8): لو الفورم بعت طبيب مسؤول يتتحقق؛ لو مبعتش بيفضل القديم.
    const primaryDoctorId = ((formData.get("primaryDoctorId") as string) || "").trim()
    if (primaryDoctorId) {
      await requireEligibleDoctor(clinicId, primaryDoctorId)
    }

    const updatedPatient = await prisma.patient.update({
      where: { id: patientId },
      data: {
        fullName: validated.data.fullName.trim(),
        phone: validated.data.phone.trim(),
        email: validated.data.email?.trim() || null,
        gender: validated.data.gender as Gender,
        dateOfBirth: validated.data.dateOfBirth ? new Date(validated.data.dateOfBirth) : null,
        address: validated.data.address?.trim() || null,
        ...(primaryDoctorId ? { primaryDoctorId } : {}),
      },
    })

    await auditLog({
      clinicId: clinicId,
      userId: userId,
      action: "UPDATE",
      entityType: "PATIENT",
      entityId: patientId,
      oldValues: existing,
      newValues: updatedPatient,
    })
  } catch (error: any) {
    if (error.name === "FeatureDisabledError") return { success: false, error: "This feature is not available for your clinic." }
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: "Failed to update patient." }
  }

  revalidatePath("/patients")
  revalidatePath(`/patients/${patientId}`)
  return { success: true }
}

// ─── Delete Patient ──────────────────────────────────
// ✨ TASK 1 FIX: نفس إصلاح src/lib/actions/patients.ts (النسختين كانت
// متطابقتين والاتنين بيرجعوا "Cannot delete patient." على أي خطأ FK).
// دلوقتي: عدّ السجلات المرتبطة الحقيقية أولاً — الحذف النهائي للمريض
// اللي مالوش أي سجلات بس، وغير كده رسالة واضحة + بديل الأرشفة.
export async function deletePatient(
  patientId: string
): Promise<ActionResult<{ canHardDelete: boolean }>> {
  try {
    // ✅ مسموح للأدمين بس (والسوبر أدمن)
    const { clinicId, userId } = await requireRole("SUPER_ADMIN", "ADMIN")
    // ✅ TASK 2: حارس الميزة (§20)
    await assertClinicFeature(clinicId, "PATIENTS")

    const existing = await prisma.patient.findFirst({
      where: { id: patientId, clinicId: clinicId },
    })
    if (!existing) return { success: false, error: "Patient not found" }

    // عدّ السجلات المرتبطة (نفس قائمة العلاقات في السكيمة)
    const [
      appointments,
      visits,
      prescriptions,
      invoices,
      payments,
      labOrders,
      labReports,
      attachments,
      bookings,
      galleryItems,
      allergies,
      medicalHistory,
      surgicalHistory,
    ] = await Promise.all([
      prisma.appointment.count({ where: { patientId } }),
      prisma.visit.count({ where: { patientId } }),
      prisma.prescription.count({ where: { patientId } }),
      prisma.invoice.count({ where: { patientId } }),
      prisma.payment.count({ where: { invoice: { patientId } } }),
      prisma.labOrder.count({ where: { patientId } }),
      prisma.labReport.count({ where: { patientId } }),
      prisma.attachment.count({ where: { patientId } }),
      prisma.booking.count({ where: { patientId } }),
      prisma.galleryItem.count({ where: { patientId } }),
      prisma.patientAllergy.count({ where: { patientId } }),
      prisma.patientMedicalHistory.count({ where: { patientId } }),
      prisma.patientSurgicalHistory.count({ where: { patientId } }),
    ])

    const total =
      appointments + visits + prescriptions + invoices + payments + labOrders +
      labReports + attachments + bookings + galleryItems + allergies +
      medicalHistory + surgicalHistory

    if (total > 0) {
      return {
        success: false,
        error: "This patient has associated medical or financial records and cannot be permanently deleted. You can archive this patient instead.",
        data: { canHardDelete: false },
      }
    }

    await prisma.patient.delete({
      where: { id: patientId },
    })

    await auditLog({
      clinicId: clinicId,
      userId: userId,
      action: "DELETE",
      entityType: "PATIENT",
      entityId: patientId,
      oldValues: existing,
    })
  } catch (error: any) {
    if (error.name === "FeatureDisabledError") return { success: false, error: "This feature is not available for your clinic." }
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    if (error?.code === "P2003") {
      return {
        success: false,
        error: "This patient has associated medical or financial records and cannot be permanently deleted. You can archive this patient instead.",
        data: { canHardDelete: false },
      }
    }
    console.error(error)
    return { success: false, error: "Cannot delete patient." }
  }

  revalidatePath("/patients")
  return { success: true, data: { canHardDelete: true } }
}