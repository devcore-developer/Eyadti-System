"use server"

// src/lib/actions/medical-report.ts
// ── TASK 5 · PART 1 — COMPREHENSIVE PATIENT MEDICAL REPORT (spec §1-§8) ──
//
// Dedicated medical-report data query: retrieves ONLY clinical information and
// structurally CANNOT leak financial data (spec §4):
//   - every select below is a whitelisted column list — no `include` that could
//     drag Invoice/Payment/relation money fields in accidentally;
//   - price columns on Appointment/Visit (basePrice/finalPrice/…) are NOT selected;
//   - laboratory data comes from released/amended LabReport.reportData snapshots
//     (results + reference ranges as they were when released — never re-priced,
//     never re-interpreted — spec §11).
//
// Security (spec §8): authenticated session + tenant isolation (clinicId from
// the SERVER session, never from the client) + role layer + individual
// Receptionist permission layer + audit trail (content is never logged).

import { prisma } from "@/lib/db"
import { requireRole } from "@/lib/permissions"
import { requireUserPermission } from "@/lib/permissions/user-permissions"
import { auditLog } from "@/lib/services/audit"
import { getPatientAgeDisplay, type PatientAgeDisplay } from "@/lib/patients/patient-age" // ✨ TASK 4 flexible-age engine (spec §SECTION 1)
import type { ActionResult } from "@/types"

const RELEASED_LAB_STATUSES = ["RELEASED", "AMENDED"] as const
type ReportVisit = {
  id: string
  visitDate: string
  status: string
  queueNumber: number | null
  priority: string
  checkedInAt: string | null
  doctorName: string
  appointmentDateTime: string | null
  appointmentType: string | null
  visitTypeName: string | null
  complaints: string[]
  diagnoses: { name: string; icd10Code: string | null; severity: string | null; notes: string | null }[]
  treatmentPlanTitles: string[]
  clinicalNotes: string | null
  prescription: {
    createdAt: string
    doctorName: string
    complaints: string | null
    diagnoses: string | null
    treatment: string | null
    items: { medicationName: string; dosage: string; frequency: string; duration: string; instructions: string | null }[]
  } | null
}

export type MedicalReportData = {
  generatedAt: string
  generatedByName: string
  generatedByRole: string
  clinic: {
    name: string
    logoUrl: string | null
    address: string | null
    phone: string | null
  }
  patient: {
    id: string
    medicalRecordNumber: string
    fullName: string
    gender: string
    phone: string | null
    email: string | null
    address: string | null
    dateOfBirth: string | null
    birthYear: number | null
    ageSource: string | null
    ageAtRegistration: number | null
    ageRecordedAt: string | null
    registeredAt: string
    primaryDoctorName: string | null
    /** ✨ TASK 4 flexible-age display — EXACT_DOB / BIRTH_YEAR / AGE_ONLY handled correctly (spec §SECTION 1) */
    ageDisplay: PatientAgeDisplay
  }
  allergies: {
    allergen: string
    reaction: string | null
    severity: string | null
    notes: string | null
  }[]
  medicalHistory: {
    condition: string
    status: string | null
    diagnosedAt: string | null
    notes: string | null
  }[]
  surgicalHistory: {
    procedure: string
    performedAt: string | null
    notes: string | null
  }[]
  diagnoses: {
    name: string
    icd10Code: string | null
    severity: string | null
    notes: string | null
    visitDate: string
    doctorName: string
  }[]
  prescriptions: {
    id: string
    createdAt: string
    doctorName: string
    isMostRecent: boolean
    complaints: string | null
    diagnoses: string | null
    treatment: string | null
    items: { medicationName: string; dosage: string; frequency: string; duration: string; instructions: string | null }[]
  }[]
  labReports: {
    reportNumber: string
    version: number
    status: string
    generatedAt: string
    releasedAt: string | null
    orderNumber: string | null
    orderedAt: string | null
    referringDoctor: string | null
    results: {
      testName: string | null
      parameterName: string | null
      value: string
      unit: string | null
      flag: string | null
      refRange: string | null
      comment: string | null
    }[]
  }[]
  attachments: {
    fileName: string
    fileType: string
    category: string
    createdAt: string
    uploadedByName: string | null
  }[]
  visits: ReportVisit[]
  summary: {
    visitCount: number
    allergyCount: number
    activeConditions: string[]
    latestDiagnoses: string[]
    currentMedications: { medicationName: string; dosage: string; frequency: string; duration: string }[]
    latestVisitDate: string | null
  }
}

function iso(d: Date | null | undefined): string | null {
  return d ? d.toISOString() : null
}

export async function getPatientMedicalReportData(patientId: string): Promise<ActionResult<MedicalReportData>> {
  try {
    // ── Authentication + role layer (existing architecture, unchanged) ──
    const session = await requireRole("SUPER_ADMIN", "ADMIN", "DOCTOR", "RECEPTIONIST")
    // ── Individual Receptionist permission layer (Task 3 catalog, legacy key) ──
    await requireUserPermission("patients.view")

    const clinicId = session.clinicId
    if (!clinicId) return { success: false, error: "No clinic context for this user." }
    const role = session.role

    // Prescriptions follow the exact same visibility rule as the Patient Details
    // page (they are fetched there for ADMIN/DOCTOR/SUPER_ADMIN only).
    const includePrescriptions = role === "SUPER_ADMIN" || role === "ADMIN" || role === "DOCTOR"

    // ── Tenant-scoped clinical fetch. Zero financial columns anywhere. ──
    const patient = await prisma.patient.findFirst({
      where: { id: patientId, clinicId },
      select: {
        id: true,
        fullName: true,
        gender: true,
        phone: true,
        email: true,
        address: true,
        dateOfBirth: true,
        birthYear: true,
        ageSource: true,
        ageAtRegistration: true,
        ageRecordedAt: true,
        createdAt: true,
        primaryDoctor: { select: { name: true } },
        allergies: {
          orderBy: { createdAt: "desc" },
          select: { allergen: true, reaction: true, severity: true, notes: true },
        },
        medicalHistory: {
          orderBy: { createdAt: "desc" },
          select: { condition: true, status: true, diagnosedAt: true, notes: true },
        },
        surgicalHistory: {
          orderBy: { createdAt: "desc" },
          select: { procedure: true, performedAt: true, notes: true },
        },
        visits: {
          orderBy: { visitDate: "asc" }, // spec §13: oldest → newest timeline
          select: {
            id: true,
            visitDate: true,
            status: true,
            queueNumber: true,
            priority: true,
            checkedInAt: true,
            notes: true,
            visitTypeName: true, // clinical context only — prices are NOT selected
            doctor: { select: { name: true } },
            appointment: { select: { dateTime: true, type: true } },
            complaints: { select: { complaint: { select: { name: true } } } },
            diagnoses: {
              select: {
                severity: true,
                notes: true,
                diagnosis: { select: { name: true, icd10Code: true } },
              },
            },
            treatmentPlans: { select: { treatmentId: true } },
            prescription: {
              select: {
                createdAt: true,
                complaints: true,
                diagnoses: true,
                treatment: true,
                doctor: { select: { name: true } },
                items: {
                  select: { medicationName: true, dosage: true, frequency: true, duration: true, instructions: true },
                },
              },
            },
          },
        },
        // ✨ FIX: الاشتراكات المستقلة بتيتي في استعلام منفصل تحت — الـ include
        // الشرطي (spread بشرط) كان بيكسر استنتاج أنواع Prisma فبيرجع
        // Prescription بدون علاقات (doctor/items) → أخطاء TS2551/TS2339/TS7006.
        attachments: {
          orderBy: { createdAt: "desc" },
          select: {
            fileName: true,
            fileType: true,
            category: true,
            createdAt: true,
            uploadedBy: { select: { name: true } },
          },
        },
        // Laboratory: verified/released snapshots only (spec §11) — the JSON
        // snapshot stores results & ranges exactly as released (no catalog
        // re-resolution, no prices). Unverified results are never exposed.
        labReports: {
          where: { status: { in: [...RELEASED_LAB_STATUSES] } },
          orderBy: { generatedAt: "desc" },
          select: {
            reportNumber: true,
            version: true,
            status: true,
            generatedAt: true,
            releasedAt: true,
            reportData: true,
          },
        },
      },
    })

    if (!patient) return { success: false, error: "Patient not found in your clinic." }

    // ── Clinic branding (header) — the user's own clinic only (spec §5) ──
    const [clinic, reporter] = await Promise.all([
      prisma.clinic.findUnique({
        where: { id: clinicId },
        select: {
          name: true,
          settings: { select: { clinicName: true, logoUrl: true, address: true, phone: true } },
        },
      }),
      // The user who generates the report is identified in the footer (spec §5) —
      // never a fabricated signature.
      prisma.user.findUnique({ where: { id: session.userId }, select: { name: true } }),
    ])

    // ── Treatment template titles for the recorded plan ids ──
    const treatmentIds = patient.visits.flatMap(v => v.treatmentPlans.map(tp => tp.treatmentId).filter((id): id is string => Boolean(id)))
    const templates = treatmentIds.length
      ? await prisma.treatmentTemplate.findMany({
          where: { id: { in: treatmentIds } },
          select: { id: true, title: true },
        })
      : []
    const templateTitleById = new Map(templates.map(t => [t.id, t.title]))

    // ── Visits (chronological, each visit keeps its own doctor/notes — no merging) ──
    const visits: ReportVisit[] = patient.visits.map(v => ({
      id: v.id,
      visitDate: v.visitDate.toISOString(),
      status: v.status,
      queueNumber: v.queueNumber,
      priority: v.priority,
      checkedInAt: iso(v.checkedInAt),
      doctorName: v.doctor?.name || "—",
      appointmentDateTime: iso(v.appointment?.dateTime ?? null),
      appointmentType: v.appointment?.type ?? null,
      visitTypeName: v.visitTypeName ?? null,
      complaints: v.complaints.map(c => c.complaint.name),
      diagnoses: v.diagnoses.map(d => ({
        name: d.diagnosis.name,
        icd10Code: d.diagnosis.icd10Code ?? null,
        severity: d.severity ?? null,
        notes: d.notes ?? null,
      })),
      treatmentPlanTitles: v.treatmentPlans
        .map(tp => (tp.treatmentId ? templateTitleById.get(tp.treatmentId) || null : null))
        .filter((t): t is string => Boolean(t)),
      clinicalNotes: v.notes ?? null,
      prescription: v.prescription
        ? {
            createdAt: v.prescription.createdAt.toISOString(),
            doctorName: v.prescription.doctor?.name || "—",
            complaints: v.prescription.complaints ?? null,
            diagnoses: v.prescription.diagnoses ?? null,
            treatment: v.prescription.treatment ?? null,
            items: v.prescription.items.map(i => ({ ...i })),
          }
        : null,
    }))

    // ── Medication history (all prescriptions; the most recent is flagged) ──
    // ✨ FIX: استعلام صريح منفصل — الأنواع بترجع كاملة (doctor + items) ومفيش
    // أي اعتماد على narrowing شرطي.
    const prescriptions = includePrescriptions
      ? (
          await prisma.prescription.findMany({
            where: { patientId, clinicId },
            orderBy: { createdAt: "desc" as const },
            select: {
              id: true,
              createdAt: true,
              complaints: true,
              diagnoses: true,
              treatment: true,
              doctor: { select: { name: true } },
              items: {
                select: { medicationName: true, dosage: true, frequency: true, duration: true, instructions: true },
              },
            },
          })
        ).map((p, idx) => ({
          id: p.id,
          createdAt: p.createdAt.toISOString(),
          doctorName: p.doctor?.name || "—",
          isMostRecent: idx === 0,
          complaints: p.complaints ?? null,
          diagnoses: p.diagnoses ?? null,
          treatment: p.treatment ?? null,
          items: p.items.map(i => ({ ...i })),
        }))
      : []

    // ── Diagnoses timeline (chronological, oldest → newest) ──
    const diagnoses = patient.visits
      .flatMap(v =>
        v.diagnoses.map(d => ({
          name: d.diagnosis.name,
          icd10Code: d.diagnosis.icd10Code ?? null,
          severity: d.severity ?? null,
          notes: d.notes ?? null,
          visitDate: v.visitDate.toISOString(),
          doctorName: v.doctor?.name || "—",
        }))
      )

    // ── Laboratory reports (released snapshots — whitelisted keys only) ──
    const labReports = patient.labReports.map(r => {
      const snap = (r.reportData ?? {}) as {
        order?: { orderNumber?: string; orderedAt?: string; referringDoctor?: string }
        results?: { testName?: string | null; parameterName?: string | null; value?: unknown; unit?: string | null; flag?: string | null; refRange?: string | null; comment?: string | null }[]
      }
      return {
        reportNumber: r.reportNumber,
        version: r.version,
        status: r.status,
        generatedAt: r.generatedAt.toISOString(),
        releasedAt: iso(r.releasedAt),
        orderNumber: snap.order?.orderNumber ?? null,
        orderedAt: snap.order?.orderedAt ?? null,
        referringDoctor: snap.order?.referringDoctor ?? null,
        results: (snap.results ?? []).map(res => ({
          testName: res.testName ?? null,
          parameterName: res.parameterName ?? null,
          value: res.value === null || res.value === undefined ? "" : String(res.value),
          unit: res.unit ?? null,
          flag: res.flag ?? null,
          refRange: res.refRange ?? null,
          comment: res.comment ?? null,
        })),
      }
    })

    // ── Main medical summary — derived ONLY from recorded data (no invented
    //    conclusions, no AI interpretation — spec §SECTION 2) ──
    const activeConditions = patient.medicalHistory
      .filter(m => !m.status || m.status.toUpperCase() !== "RESOLVED")
      .map(m => m.condition)
    const latestDiagnoses = [...diagnoses]
      .sort((a, b) => b.visitDate.localeCompare(a.visitDate))
      .slice(0, 5)
      .map(d => d.name)
    const currentMedications = (prescriptions[0]?.items ?? []).map(i => ({
      medicationName: i.medicationName,
      dosage: i.dosage,
      frequency: i.frequency,
      duration: i.duration,
    }))

    const data: MedicalReportData = {
      generatedAt: new Date().toISOString(),
      generatedByName: reporter?.name || "Nexora user",
      generatedByRole: role,
      clinic: {
        name: clinic?.settings?.clinicName || clinic?.name || "Clinic",
        logoUrl: clinic?.settings?.logoUrl ?? null,
        address: clinic?.settings?.address ?? null,
        phone: clinic?.settings?.phone ?? null,
      },
      patient: {
        id: patient.id,
        medicalRecordNumber: patient.id.substring(0, 8).toUpperCase(),
        fullName: patient.fullName,
        gender: patient.gender,
        phone: patient.phone ?? null,
        email: patient.email ?? null,
        address: patient.address ?? null,
        dateOfBirth: iso(patient.dateOfBirth),
        birthYear: patient.birthYear ?? null,
        ageSource: patient.ageSource ?? null,
        ageAtRegistration: patient.ageAtRegistration ?? null,
        ageRecordedAt: iso(patient.ageRecordedAt),
        registeredAt: patient.createdAt.toISOString(),
        primaryDoctorName: patient.primaryDoctor?.name ?? null,
        ageDisplay: getPatientAgeDisplay(patient),
      },
      allergies: patient.allergies.map(a => ({ ...a })),
      medicalHistory: patient.medicalHistory.map(m => ({ ...m, diagnosedAt: iso(m.diagnosedAt) })),
      surgicalHistory: patient.surgicalHistory.map(s => ({ ...s, performedAt: iso(s.performedAt) })),
      diagnoses,
      prescriptions,
      labReports,
      attachments: patient.attachments.map(a => ({
        fileName: a.fileName,
        fileType: a.fileType,
        category: a.category,
        createdAt: a.createdAt.toISOString(),
        uploadedByName: a.uploadedBy?.name ?? null,
      })),
      visits,
      summary: {
        visitCount: visits.length,
        allergyCount: patient.allergies.length,
        activeConditions,
        latestDiagnoses,
        currentMedications,
        latestVisitDate: visits.length ? visits[visits.length - 1].visitDate : null,
      },
    }

    // ── Audit trail: the export event only — never the report content (spec §8) ──
    await auditLog({
      clinicId,
      userId: session.userId,
      action: "EXPORT",
      entityType: "PATIENT",
      entityId: patient.id,
      newValues: { reportType: "MEDICAL_REPORT" },
    })

    return { success: true, data }
  } catch (error: any) {
    if (error?.name === "AuthenticationError") return { success: false, error: "You must be signed in." }
    if (error?.name === "AuthorizationError") return { success: false, error: error.message || "You do not have permission to export this report." }
    console.error("Failed to build medical report data:", error?.message)
    return { success: false, error: "Failed to prepare the medical report. Please try again." }
  }
}