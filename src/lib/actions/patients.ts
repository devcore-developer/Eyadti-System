"use server"

// ── TASK 2 UPDATES (باقي الكود بتاع Task 1 زي ما هو بالظبط) ──
//
// 1) حارس الميزة (§20): كل أكشن بيتعدل على بيانات المرضى بيبدأ بـ
//    requireRole(...) (الصلاحيات — نفس أدوار Task 1) وبعدها
//    assertClinicFeature(clinicId, "PATIENTS") (الميزة — من محرك الاستحقاق).
//    لو الميزة مطفية → FeatureDisabledError → رسالة واضحة للفرونت.
//
// 2) الطبيب المسؤول (§7/§8): createPatient/updatePatient بياخدوا
//    primaryDoctorId من الفورم ويتم التحقق منهم سيرفر سايد عبر
//    requireEligibleDoctor (طبيب عادي أو أدمن بقدرة طبيب، ACTIVE، ضمن نفس العيادة).
//
// 3) getEligibleDoctorsForClinic — قائمة الأطباء المؤهلين للـ dropdown.
//
// استثناء متعمد: searchPatients من غير حارس ميزة — لأنه بحث/اختيار
// بتستخدمه تدفقات تانية شغالة (مواعيد/زيارات/حجز)، والوصول ليه لسه
// محمي بالأدوار ونطاق العيادة. إدارة المرضى نفسها هي اللي متحوطة بالميزة.

import { allergySchema, medicalHistorySchema, surgicalHistorySchema } from "@/lib/validations/patient"
import { patientCreateSchema, patientUpdateSchema } from "@/lib/validations/patient"
import { Gender } from "@prisma/client"
import { prisma } from "@/lib/db"
import { requireRole } from "@/lib/permissions"
import { assertClinicFeature } from "@/lib/features/feature-check" // ← TASK 2 (hotfix: façade متوافقة مع كل إصدارات entitlements)
import { requireUserPermission } from "@/lib/permissions/user-permissions" // ← TASK 3
import { resolveFlexibleAge } from "@/lib/patients/patient-age" // ✨ TASK 4 (العمر المرن)
import { requireEligibleDoctor, getEligibleDoctors, type EligibleDoctor } from "@/lib/features/doctor-eligibility" // ← TASK 2
import type { ActionResult } from "@/types"
import { revalidatePath } from "next/cache"
import { notifyPatientCreated } from "@/lib/notifications/events"
import { enforceUsageLimit } from "@/lib/services/usage-limits"
import { auditLog } from "@/lib/services/audit"

// ─── Search Patient (For Reception) ───────────────────
// FIX: Changed to use requireRole() to extract clinicId securely from session
export async function searchPatients(query: string): Promise<ActionResult<{ id: string; phone: string; fullName: string; gender: string; dateOfBirth: Date | null }[]>> {
  try {
    const { clinicId } = await requireRole("ADMIN", "DOCTOR", "RECEPTIONIST")
    await requireUserPermission("patients.view")

    if (!query || query.length < 2) return { success: true, data: [] }

    const patients = await prisma.patient.findMany({
      where: {
        clinicId,
        // 🔒 TASK 1 FIX: المرضى المؤرشفين مبيظهروش في البحث/الاختيار
        // للحجز والزيارات الجديدة (تاريخهم القديم بيفضل متاح من غير تغيير)
        archivedAt: null,
        // ═══ صريح: لا نستبعد أي مريض ═══
        // إذا كان هناك حقل status، نضمن إرجاع النشط فقط
        // لكن لا نفلتر بناءً على الزيارات أو المواعيد
        OR: [
          { phone: { contains: query, mode: "insensitive" } },
          { fullName: { contains: query, mode: "insensitive" } },
        ],
      },
      select: {
        id: true,
        fullName: true,
        phone: true,
        gender: true,
        dateOfBirth: true,
        // ═══ أضف هذا مؤقتاً للتشخيص ═══
        // إذا كان هناك حقل status أو isArchived، ستبين هنا
        // status: true,
        // isArchived: true,
        // deletedAt: true,
      },
      orderBy: { fullName: "asc" },
      take: 10, // زودناها من 5 لـ 10
    })

    console.log(`[searchPatients] query="${query}" found=${patients.length} clinicId=${clinicId}`)

    return { success: true, data: patients }
  } catch (error: any) {
    console.error("[searchPatients] ERROR:", error)
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    return { success: false, error: "Failed to search patients." }
  }
}

// ─── Get Eligible Doctors (للـ dropdown في فورم المريض — TASK 2) ────
// طبيب عادي (DOCTOR) أو أدمن بقدرة طبيب (ADMIN + isDoctor) — كلهم ACTIVE
// وضمن نفس العيادة. ADMIN بدون القدرة مش هيظهر أبدًا.
export async function getEligibleDoctorsForClinic(): Promise<ActionResult<EligibleDoctor[]>> {
  try {
    const { clinicId } = await requireRole("ADMIN", "DOCTOR", "RECEPTIONIST")
    await assertClinicFeature(clinicId, "PATIENTS")
    const doctors = await getEligibleDoctors(clinicId)
    return { success: true, data: doctors }
  } catch (error: any) {
    if (error.name === "FeatureDisabledError") return { success: false, error: "This feature is not available for your clinic." }
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: "Failed to load doctors." }
  }
}

// ─── ✨ TASK 4 (§4/§5): قراءة العمر المرن من الفورم ────
// الترتيب: قسم Age & Date of Birth الجديد (ageMode) أولًا؛ وللمكوّنات القديمة
// اللي لسه بتبعت dateOfBirth كامل نستخدمه زي ما هو. في الحالتين: مفيش أي
// تاريخ ميلاد مصطنع — العمر لوحده بيتخزن مع تاريخ تسجيله، والسنة لوحدها BIRTH_YEAR.
function readFlexibleAgeFromForm(formData: FormData, now: Date = new Date()) {
  const ageMode = ((formData.get("ageMode") as string) || "").trim()
  if (ageMode) {
    return resolveFlexibleAge({
      mode: ageMode,
      ageYears: (formData.get("ageYears") as string) || null,
      birthYear: (formData.get("birthYear") as string) || null,
      dobYear: (formData.get("dobYear") as string) || null,
      dobMonth: (formData.get("dobMonth") as string) || null,
      dobDay: (formData.get("dobDay") as string) || null,
    }, now)
  }
  // Legacy path — فورم قديم بيبعت dateOfBirth كامل
  const legacyDob = ((formData.get("dateOfBirth") as string) || "").trim()
  if (legacyDob) {
    const d = new Date(legacyDob)
    if (!Number.isNaN(d.getTime()) && d.getFullYear() >= 1900 && d <= now) {
      return {
        dateOfBirth: d, birthYear: d.getFullYear(), ageAtRegistration: null,
        ageRecordedAt: null, ageSource: "EXACT_DOB" as const, warnings: [], errors: [],
      }
    }
  }
  return null // مفيش أي معلومة عمر في الفورم
}

// ─── Create Patient ──────────────────────────────────
export async function createPatient(formData: FormData): Promise<ActionResult> {
  try {
    const { clinicId, userId } = await requireRole("ADMIN", "DOCTOR", "RECEPTIONIST")
    // ✅ TASK 2: حارس الميزة — الصلاحيات فوق، والميزة هنا (§20)
    await assertClinicFeature(clinicId, "PATIENTS")
    // ── TASK 3: individual receptionist permission (after the role + feature layers) ──
    await requireUserPermission("patients.create")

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
    // (موجود، ACTIVE، طبيب عادي أو أدمن بقدرة طبيب، وضمن نفس العيادة)
    const primaryDoctorId = ((formData.get("primaryDoctorId") as string) || "").trim()
    await requireEligibleDoctor(clinicId, primaryDoctorId)

    await enforceUsageLimit(clinicId, "PATIENTS")

    // ✨ TASK 4 (§4): أي مصدر عمر واحد كافي — وأي قيمة خارج النطاق تترفض هنا
    const age = readFlexibleAgeFromForm(formData)
    if (age && age.errors.length > 0) {
      return { success: false, error: age.errors[0] }
    }

    const patient = await prisma.patient.create({
      data: {
        fullName: validated.data.fullName.trim(),
        phone: validated.data.phone.trim(),
        email: validated.data.email?.trim() || null,
        gender: validated.data.gender as Gender,
        // ✨ TASK 4: العمر المرن — التاريخ الكامل فقط لما اليوم والشهر والسنة متوفرين
        dateOfBirth: age?.dateOfBirth ?? null,
        birthYear: age?.birthYear ?? null,
        ageAtRegistration: age?.ageAtRegistration ?? null,
                ageRecordedAt: age?.ageRecordedAt ?? null,
        ageSource: age?.ageSource ?? null,
        address: validated.data.address?.trim() || null,
        primaryDoctorId: primaryDoctorId, // ← TASK 2: الطبيب المسؤول
        clinicId: clinicId,
      },
    })

    if (patient) {
      await notifyPatientCreated(patient.id, patient.fullName, clinicId, userId)
      await auditLog({ clinicId, userId, action: "CREATE", entityType: "PATIENT", entityId: patient.id, newValues: patient })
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
export async function updatePatient(patientId: string, formData: FormData): Promise<ActionResult> {
  try {
    const { clinicId, userId } = await requireRole("ADMIN", "DOCTOR", "RECEPTIONIST")

    // ✅ TASK 2: حارس الميزة (§20)
    await assertClinicFeature(clinicId, "PATIENTS")
    // ── TASK 3: RECEPTIONIST is now reachable so a Clinic ADMIN can grant it;
    // legacy receptionists lack patients.edit and stay blocked (unchanged behavior).
    await requireUserPermission("patients.edit")

    const existing = await prisma.patient.findFirst({ where: { id: patientId, clinicId: clinicId } })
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
      return { success: false, error: "Validation failed", fieldErrors: validated.error.flatten().fieldErrors as Record<string, string[]> }
    }

    // ✅ TASK 2 (§8): لو الفورم بعت طبيب مسؤول يتتحقق سيرفر سايد؛
    // لو مبعتش (متصلين قديم) بيفضل القديم زي ما هو.
    const primaryDoctorId = ((formData.get("primaryDoctorId") as string) || "").trim()
    if (primaryDoctorId) {
      await requireEligibleDoctor(clinicId, primaryDoctorId)
    }

    // ✨ TASK 4 (§7): تحديث العمر المرن — الفورم الجديد بيبعت ageMode دايمًا
    // (فالترقية من سنة ميلاد لتاريخ كامل بتستبدل المصدر باتساق). لو العميل
    // القديم مبعتش أي حقول عمر → المعلومات الحالية تفضل زي ما هي.
    const age = readFlexibleAgeFromForm(formData)
    if (age && age.errors.length > 0) {
      return { success: false, error: age.errors[0] }
    }

    const updatedPatient = await prisma.patient.update({
      where: { id: patientId },
      data: {
        fullName: validated.data.fullName.trim(),
        phone: validated.data.phone.trim(),
        email: validated.data.email?.trim() || null,
        gender: validated.data.gender as Gender,
        ...(age
          ? {
              dateOfBirth: age.dateOfBirth,
              birthYear: age.birthYear,
              ageAtRegistration: age.ageAtRegistration,
              ageRecordedAt: age.ageRecordedAt,
              ageSource: age.ageSource,
            }
          : {}),
        address: validated.data.address?.trim() || null,
        ...(primaryDoctorId ? { primaryDoctorId } : {}),
      },
    })

    await auditLog({ clinicId, userId, action: "UPDATE", entityType: "PATIENT", entityId: patientId, oldValues: existing, newValues: updatedPatient })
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

// ═══════════════════════════════════════════════════════
// ✨ TASK 1: Patient Deletion Info + Safe Deletion + Archiving
//
// السبب الجذري لمشكلة "Can't delete patient":
// deletePatient القديم كان بيعمل prisma.patient.delete مباشرة.
// في السكيمة: Appointment و Invoice مربوطين بـ onDelete: Restrict —
// فأي مريض ليه مواعيد أو فواتير بيضرب FK constraint (P2003) وبيقع
// في catch عام بيرجع "Cannot delete patient." بدون أي تفاصيل.
// أخطر من كده: Visit/Prescription/Booking/Attachment كلها Cascade —
// مريض عنده زيارات بس من غير مواعيد كان الحذف "ينجح" ويمسح
// السجلات الطبية بصمت!
//
// الحل:
// Case A — مريض من غير أي سجلات: حذف نهائي آمن + audit log.
// Case B — مريض له سجلات: رفض الحذف مع أعداد السجلات الحقيقية
//          من الداتابيز + بديل الأرشفة (archivedAt).
// ═══════════════════════════════════════════════════════

export type PatientDeletionCounts = {
  appointments: number
  visits: number
  prescriptions: number
  invoices: number
  payments: number
  labOrders: number
  labReports: number
  attachments: number
  bookings: number
  galleryItems: number
  allergies: number
  medicalHistory: number
  surgicalHistory: number
}

export type PatientDeletionInfo = {
  canHardDelete: boolean
  counts: PatientDeletionCounts
}

async function countPatientDependencies(patientId: string): Promise<PatientDeletionCounts> {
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

  return {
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
  }
}

// ─── Get Patient Deletion Info (للـ dialog قبل الحذف) ────
export async function getPatientDeletionInfo(patientId: string): Promise<ActionResult<PatientDeletionInfo>> {
  try {
    const { clinicId } = await requireRole("SUPER_ADMIN", "ADMIN")
    // ✅ TASK 2: حارس الميزة (§20)
    await assertClinicFeature(clinicId, "PATIENTS")

    const patient = await prisma.patient.findFirst({
      where: { id: patientId, clinicId },
      select: { id: true, fullName: true, archivedAt: true },
    })
    if (!patient) return { success: false, error: "Patient not found" }

    const counts = await countPatientDependencies(patientId)
    const total = Object.values(counts).reduce((sum, n) => sum + n, 0)

    return { success: true, data: { canHardDelete: total === 0, counts } }
  } catch (error: any) {
    if (error.name === "FeatureDisabledError") return { success: false, error: "This feature is not available for your clinic." }
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: "Failed to load patient deletion info." }
  }
}

// ─── Delete Patient ──────────────────────────────────
export async function deletePatient(patientId: string): Promise<ActionResult<PatientDeletionInfo>> {
  try {
    const { clinicId, userId } = await requireRole("SUPER_ADMIN", "ADMIN", "RECEPTIONIST")

    // ✅ TASK 2: حارس الميزة (§20)
    await assertClinicFeature(clinicId, "PATIENTS")
    // ── TASK 3: grantable per user; legacy receptionists stay blocked.
    await requireUserPermission("patients.delete")

    const existing = await prisma.patient.findFirst({ where: { id: patientId, clinicId: clinicId } })
    if (!existing) return { success: false, error: "Patient not found" }

    // ✅ TASK 1 FIX: بنعدّ السجلات المرتبطة الحقيقية قبل الحذف
    const counts = await countPatientDependencies(patientId)
    const total = Object.values(counts).reduce((sum, n) => sum + n, 0)

    // Case B — له تاريخ طبي/مالي: ممنوع الحذف النهائي، الأرشفة هي الحل
    if (total > 0) {
      return {
        success: false,
        error: "This patient has associated medical or financial records and cannot be permanently deleted. You can archive this patient instead.",
        data: { canHardDelete: false, counts },
      }
    }

    // Case A — من غير أي سجلات: حذف نهائي آمن
    // (نستخدم delete بحيث أي FK جديد يترصّد بوضوح بدل ما يمسح شئ بالغلط)
    try {
      await prisma.patient.delete({ where: { id: patientId } })
    } catch (fkError: any) {
      // حماية إضافية من race condition (سجل اتعمل بين العد والحذف)
      if (fkError?.code === "P2003") {
        const freshCounts = await countPatientDependencies(patientId)
        return {
          success: false,
          error: "This patient has associated medical or financial records and cannot be permanently deleted. You can archive this patient instead.",
          data: { canHardDelete: false, counts: freshCounts },
        }
      }
      throw fkError
    }

    await auditLog({ clinicId, userId, action: "DELETE", entityType: "PATIENT", entityId: patientId, oldValues: existing })
  } catch (error: any) {
    if (error.name === "FeatureDisabledError") return { success: false, error: "This feature is not available for your clinic." }
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: "Cannot delete patient." }
  }

  revalidatePath("/patients")
  return { success: true, data: { canHardDelete: true, counts: {
    appointments: 0, visits: 0, prescriptions: 0, invoices: 0, payments: 0,
    labOrders: 0, labReports: 0, attachments: 0, bookings: 0, galleryItems: 0,
    allergies: 0, medicalHistory: 0, surgicalHistory: 0,
  } } }
}

// ─── Archive Patient ─────────────────────────────────
// ✨ TASK 1: أرشفة آمنة — المريض بيختفي من القوائم والبحث الجديد،
// وكل سجلاته الطبية والمالية بتفضل زي ما هي بالكامل.
export async function archivePatient(patientId: string): Promise<ActionResult> {
  try {
    const { clinicId, userId } = await requireRole("SUPER_ADMIN", "ADMIN")
    // ✅ TASK 2: حارس الميزة (§20)
    await assertClinicFeature(clinicId, "PATIENTS")

    const existing = await prisma.patient.findFirst({ where: { id: patientId, clinicId } })
    if (!existing) return { success: false, error: "Patient not found" }

    if (existing.archivedAt) {
      return { success: false, error: "Patient is already archived." }
    }

    const updated = await prisma.patient.update({
      where: { id: patientId },
      data: { archivedAt: new Date() },
    })

    await auditLog({
      clinicId,
      userId,
      action: "ARCHIVE",
      entityType: "PATIENT",
      entityId: patientId,
      oldValues: { archivedAt: existing.archivedAt },
      newValues: { archivedAt: updated.archivedAt },
    })
  } catch (error: any) {
    if (error.name === "FeatureDisabledError") return { success: false, error: "This feature is not available for your clinic." }
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: "Failed to archive patient." }
  }

  revalidatePath("/patients")
  revalidatePath(`/patients/${patientId}`)
  return { success: true }
}

// ─── Restore Archived Patient ────────────────────────
export async function restorePatient(patientId: string): Promise<ActionResult> {
  try {
    const { clinicId, userId } = await requireRole("SUPER_ADMIN", "ADMIN")
    // ✅ TASK 2: حارس الميزة (§20)
    await assertClinicFeature(clinicId, "PATIENTS")

    const existing = await prisma.patient.findFirst({ where: { id: patientId, clinicId } })
    if (!existing) return { success: false, error: "Patient not found" }

    if (!existing.archivedAt) {
      return { success: false, error: "Patient is not archived." }
    }

    await prisma.patient.update({
      where: { id: patientId },
      data: { archivedAt: null },
    })

    await auditLog({
      clinicId,
      userId,
      action: "RESTORE",
      entityType: "PATIENT",
      entityId: patientId,
      oldValues: { archivedAt: existing.archivedAt },
      newValues: { archivedAt: null },
    })
  } catch (error: any) {
    if (error.name === "FeatureDisabledError") return { success: false, error: "This feature is not available for your clinic." }
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: "Failed to restore patient." }
  }

  revalidatePath("/patients")
  revalidatePath(`/patients/${patientId}`)
  return { success: true }
}

// ─── Add Allergy ──────────────────────────────────
export async function addAllergy(patientId: string, formData: FormData): Promise<ActionResult> {
  try {
    const { clinicId, userId } = await requireRole("ADMIN", "DOCTOR")
    // ✅ TASK 2: حارس الميزة (§20)
    await assertClinicFeature(clinicId, "PATIENTS")

    const patient = await prisma.patient.findFirst({ where: { id: patientId, clinicId } })
    if (!patient) return { success: false, error: "Patient not found" }

    const raw = {
      allergen: formData.get("allergen") as string,
      reaction: (formData.get("reaction") as string) || undefined,
      severity: (formData.get("severity") as string) || undefined,
      notes: (formData.get("notes") as string) || undefined,
    }

    const validated = allergySchema.safeParse(raw)
    if (!validated.success) return { success: false, error: "Validation failed", fieldErrors: validated.error.flatten().fieldErrors as any }
    // Prevent duplicate allergy for same patient
    const existingAllergy = await prisma.patientAllergy.findFirst({
      where: { patientId, allergen: validated.data.allergen }
    })
    if (existingAllergy) {
      return { success: false, error: "This allergy is already recorded for this patient." }
    }
    const allergy = await prisma.patientAllergy.create({ data: { ...validated.data, patientId } })
    await auditLog({ clinicId, userId, action: "CREATE", entityType: "ALLERGY", entityId: allergy.id, newValues: allergy })
  } catch (error: any) {
    if (error.name === "FeatureDisabledError") return { success: false, error: "This feature is not available for your clinic." }
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    return { success: false, error: "Failed to add allergy." }
  }
  revalidatePath(`/patients/${patientId}`)
  return { success: true }
}

// ─── Add Medical History ──────────────────────────
export async function addMedicalHistory(patientId: string, formData: FormData): Promise<ActionResult> {
  try {
    const { clinicId, userId } = await requireRole("ADMIN", "DOCTOR")
    // ✅ TASK 2: حارس الميزة (§20)
    await assertClinicFeature(clinicId, "PATIENTS")
    const patient = await prisma.patient.findFirst({ where: { id: patientId, clinicId } })
    if (!patient) return { success: false, error: "Patient not found" }

    const raw = {
      condition: formData.get("condition") as string,
      status: (formData.get("status") as string) || undefined,
      diagnosedAt: (formData.get("diagnosedAt") as string) || undefined,
      notes: (formData.get("notes") as string) || undefined,
    }

    const validated = medicalHistorySchema.safeParse(raw)
    if (!validated.success) return { success: false, error: "Validation failed", fieldErrors: validated.error.flatten().fieldErrors as any }
    const existingHistory = await prisma.patientMedicalHistory.findFirst({
      where: { patientId, condition: validated.data.condition }
    })
    if (existingHistory) {
      return { success: false, error: "This condition is already recorded for this patient." }
    }
    const history = await prisma.patientMedicalHistory.create({
      data: { ...validated.data, patientId, diagnosedAt: validated.data.diagnosedAt ? new Date(validated.data.diagnosedAt) : null }
    })

    await auditLog({ clinicId, userId, action: "CREATE", entityType: "MEDICAL_HISTORY", entityId: history.id, newValues: history })
  } catch (error: any) {
    if (error.name === "FeatureDisabledError") return { success: false, error: "This feature is not available for your clinic." }
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    return { success: false, error: "Failed to add medical history." }
  }
  revalidatePath(`/patients/${patientId}`)
  return { success: true }
}

// ─── Add Surgical History ──────────────────────────
export async function addSurgicalHistory(patientId: string, formData: FormData): Promise<ActionResult> {
  try {
    const { clinicId, userId } = await requireRole("ADMIN", "DOCTOR")
    // ✅ TASK 2: حارس الميزة (§20)
    await assertClinicFeature(clinicId, "PATIENTS")
    const patient = await prisma.patient.findFirst({ where: { id: patientId, clinicId } })
    if (!patient) return { success: false, error: "Patient not found" }

    const raw = {
      procedure: formData.get("procedure") as string,
      performedAt: (formData.get("performedAt") as string) || undefined,
      notes: (formData.get("notes") as string) || undefined,
    }

    const validated = surgicalHistorySchema.safeParse(raw)
    if (!validated.success) return { success: false, error: "Validation failed", fieldErrors: validated.error.flatten().fieldErrors as any }
    const existingSurgery = await prisma.patientSurgicalHistory.findFirst({
      where: { patientId, procedure: validated.data.procedure }
    })
    if (existingSurgery) {
      return { success: false, error: "This procedure is already recorded for this patient." }
    }
    const surgery = await prisma.patientSurgicalHistory.create({
      data: { ...validated.data, patientId, performedAt: validated.data.performedAt ? new Date(validated.data.performedAt) : null }
    })

    await auditLog({ clinicId, userId, action: "CREATE", entityType: "SURGICAL_HISTORY", entityId: surgery.id, newValues: surgery })
  } catch (error: any) {
    if (error.name === "FeatureDisabledError") return { success: false, error: "This feature is not available for your clinic." }
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    return { success: false, error: "Failed to add surgical history." }
  }
  revalidatePath(`/patients/${patientId}`)
  return { success: true }
}

// ─── Delete Allergy ────────────────────────────────
export async function deleteAllergy(allergyId: string, patientId: string): Promise<ActionResult> {
  try {
    const { clinicId, userId } = await requireRole("ADMIN", "DOCTOR")
    // ✅ TASK 2: حارس الميزة (§20)
    await assertClinicFeature(clinicId, "PATIENTS")

    const patient = await prisma.patient.findFirst({ where: { id: patientId, clinicId } })
    if (!patient) return { success: false, error: "Patient not found" }

    const allergy = await prisma.patientAllergy.findFirst({ where: { id: allergyId, patientId } })
    if (!allergy) return { success: false, error: "Allergy record not found" }

    await prisma.patientAllergy.delete({ where: { id: allergyId } })
    await auditLog({ clinicId, userId, action: "DELETE", entityType: "ALLERGY", entityId: allergyId, oldValues: allergy })
  } catch (error: any) {
    if (error.name === "FeatureDisabledError") return { success: false, error: "This feature is not available for your clinic." }
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    return { success: false, error: "Failed to remove allergy." }
  }
  revalidatePath(`/patients/${patientId}`)
  return { success: true }
}

// ─── Delete Medical History ────────────────────────
export async function deleteMedicalHistory(historyId: string, patientId: string): Promise<ActionResult> {
  try {
    const { clinicId, userId } = await requireRole("ADMIN", "DOCTOR")
    // ✅ TASK 2: حارس الميزة (§20)
    await assertClinicFeature(clinicId, "PATIENTS")

    const patient = await prisma.patient.findFirst({ where: { id: patientId, clinicId } })
    if (!patient) return { success: false, error: "Patient not found" }

    const history = await prisma.patientMedicalHistory.findFirst({ where: { id: historyId, patientId } })
    if (!history) return { success: false, error: "Medical history record not found" }

    await prisma.patientMedicalHistory.delete({ where: { id: historyId } })
    await auditLog({ clinicId, userId, action: "DELETE", entityType: "MEDICAL_HISTORY", entityId: historyId, oldValues: history })
  } catch (error: any) {
    if (error.name === "FeatureDisabledError") return { success: false, error: "This feature is not available for your clinic." }
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    return { success: false, error: "Failed to remove medical history." }
  }
  revalidatePath(`/patients/${patientId}`)
  return { success: true }
}

// ─── Delete Surgical History ───────────────────────
export async function deleteSurgicalHistory(surgeryId: string, patientId: string): Promise<ActionResult> {
  try {
    const { clinicId, userId } = await requireRole("ADMIN", "DOCTOR")
    // ✅ TASK 2: حارس الميزة (§20)
    await assertClinicFeature(clinicId, "PATIENTS")

    const patient = await prisma.patient.findFirst({ where: { id: patientId, clinicId } })
    if (!patient) return { success: false, error: "Patient not found" }

    const surgery = await prisma.patientSurgicalHistory.findFirst({ where: { id: surgeryId, patientId } })
    if (!surgery) return { success: false, error: "Surgical history record not found" }

    await prisma.patientSurgicalHistory.delete({ where: { id: surgeryId } })
    await auditLog({ clinicId, userId, action: "DELETE", entityType: "SURGICAL_HISTORY", entityId: surgeryId, oldValues: surgery })
  } catch (error: any) {
    if (error.name === "FeatureDisabledError") return { success: false, error: "This feature is not available for your clinic." }
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    return { success: false, error: "Failed to remove surgical history." }
  }
  revalidatePath(`/patients/${patientId}`)
  return { success: true }
}    