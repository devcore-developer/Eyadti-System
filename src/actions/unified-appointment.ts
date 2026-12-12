"use server"

import { prisma } from "@/lib/db"
import { auth } from "@/lib/auth"
import { hasPermission } from "@/lib/permissions/patients"
import { requireUserPermission } from "@/lib/permissions/user-permissions" // ← TASK 3/5
import { resolveVisitPrice, priceSnapshotFields, type VisitPriceSnapshot } from "@/lib/services/visit-pricing" // ← TASK 5 (§17.4 — same engine as visits.ts)
import { AppointmentType, AppointmentStatus, VisitStatus, Priority } from "@prisma/client"
import type { ActionResult } from "@/types"
import { revalidatePath } from "next/cache"
import { auditLog } from "@/lib/services/audit"
import { notifyAppointmentCreated, notifyEmergencyWalkIn } from "@/lib/notifications/events"
import { getClinicPaymentPolicy, isPreVisitPaymentRequired, verifyPreVisitPayment } from "@/lib/actions/payment-workflow"

async function generateQueueNumber(clinicId: string, tx?: any): Promise<number> {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const tomorrow = new Date(today)
  tomorrow.setDate(tomorrow.getDate() + 1)
  const db = tx || prisma

  // ── TASK 5 (§26): serialize queue-token generation per clinic. ──
  // Two receptions checking patients in at the same millisecond could both read
  // the same MAX(queueNumber) inside READ COMMITTED transactions and mint two
  // "6"s. Inside a transaction we take a per-clinic advisory transaction lock,
  // so concurrent check-ins queue up for the token instead of colliding.
  // Outside a transaction (prisma client) the lock would be a session lock on a
  // pooled connection — so the old (existing) behavior is kept there untouched.
  if (tx) {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${clinicId + ":queue-number"}))`
  }

  const result = await db.visit.aggregate({
    where: { clinicId, createdAt: { gte: today, lt: tomorrow }, queueNumber: { not: null } },
    _max: { queueNumber: true }
  })
  return (result._max.queueNumber || 0) + 1
}

export async function createUnifiedAppointment(formData: FormData): Promise<ActionResult> {
  try {
    const session = await auth()
    if (!session?.user) return { success: false, error: "Unauthorized" }
    if (!hasPermission(session.user.role, "appointment:create")) {
      return { success: false, error: "Forbidden: You don't have permission to create appointments." }
    }
    // ── TASK 5 (§27): individual Receptionist permission (legacy key — existing
    // receptionist accounts keep exactly their current access; customized ones
    // follow what the Clinic ADMIN granted).
    await requireUserPermission("appointments.create")

    const clinicId = session.user.clinicId
    const userId = session.user.id
    const patientId = formData.get("patientId") as string
    const isNewPatient = formData.get("isNewPatient") === "true"
    const appointmentType = formData.get("appointmentType") as AppointmentType
    const doctorId = formData.get("doctorId") as string
    const dateTime = formData.get("dateTime") as string
    const notes = (formData.get("notes") as string) || ""

    // ── TASK 5 (§17/§23): Walk-ins & emergencies do NOT need a scheduled time. ──
    // Only SCHEDULED appointments require date & time. For walk-in/emergency the
    // authoritative arrival timestamp is recorded server-side (never the client clock).
    const isEmergency = appointmentType === AppointmentType.EMERGENCY
    const isWalkIn = appointmentType === AppointmentType.WALK_IN
    const isScheduled = appointmentType === AppointmentType.SCHEDULED
    const isImmediate = isEmergency || isWalkIn
    if (!doctorId || !appointmentType) return { success: false, error: "Missing required fields" }
    if (!isImmediate && !dateTime) return { success: false, error: "Appointment date and time are required for scheduled appointments." }
    if (isImmediate && dateTime && new Date(dateTime).getTime() > Date.now() + 60_000) {
      // A future slot was typed for a walk-in — the arrival time is now, per spec §17.
      // (Not an error: just ignore the future value; the server timestamp wins.)
    }

    // ── TASK 5 (§17.4): configured visit price, resolved server-side ──
    // Same engine as createPatientVisit (visits.ts) — optional: when the clinic
    // has no visit-type catalog configured, behavior stays exactly as before.
    const visitTypeIdInput = ((formData.get("visitTypeId") as string) || "").trim()
    const finalPriceInput = (formData.get("finalPrice") as string) || ""
    const priceOverrideReason = (formData.get("priceOverrideReason") as string) || ""

    const paymentPolicy = await getClinicPaymentPolicy(clinicId)
    const requiresPrePayment = await isPreVisitPaymentRequired(clinicId)
    const requiresPaymentAtBooking = requiresPrePayment && !isEmergency

    let priceSnapshot: VisitPriceSnapshot | null = null
    if (visitTypeIdInput) {
      const resolution = await resolveVisitPrice(prisma, clinicId, {
        visitTypeId: visitTypeIdInput,
        priceOverride: finalPriceInput || null,
        priceOverrideReason: priceOverrideReason || null,
        overriddenById: userId,
        overriddenByName: session.user.name || null,
      })
      if (!resolution.ok) return { success: false, error: resolution.error }
      priceSnapshot = resolution.snapshot ?? null
    }

    const result = await prisma.$transaction(async (tx) => {
      let currentPatientId = patientId

      if (isNewPatient) {
        const fullName = formData.get("fullName") as string
        const phone = formData.get("phone") as string
        const gender = formData.get("gender") as string
        const dob = formData.get("dateOfBirth") as string
        if (!fullName || !phone) throw new Error("Name and Phone are required for new patients")
        const newPatient = await tx.patient.create({ data: { fullName, phone, gender: (gender || "MALE") as any, dateOfBirth: dob ? new Date(dob) : new Date("1990-01-01"), clinicId } })
        currentPatientId = newPatient.id
      }

      if (!currentPatientId) throw new Error("Patient ID is missing")
      // TASK 5: for walk-in/emergency the dateTime the server generates below is
      // the ACTUAL arrival time; for scheduled appointments the chosen slot is kept.
      const arrivalAt = new Date()
      const effectiveDateTime = isImmediate ? arrivalAt : new Date(dateTime as string)
      const appointmentData: any = { patientId: currentPatientId, doctorId, clinicId, dateTime: effectiveDateTime, notes: notes || null, type: appointmentType }
      // TASK 5 (§17.4): attach the price snapshot to the appointment (if resolved)
      if (priceSnapshot) Object.assign(appointmentData, priceSnapshotFields(priceSnapshot))

      // ═══════════════════════════════════════════════════════════
      // FIX: Separate EMERGENCY from WALK_IN
      // EMERGENCY → always creates visit immediately (bypasses payment)
      // WALK_IN (non-emergency) → respects payment policy
      // ═══════════════════════════════════════════════════════════
      if (isEmergency) {
        // Emergency: create appointment + visit immediately, skip payment
        appointmentData.status = AppointmentStatus.CONFIRMED
        const queueNumber = await generateQueueNumber(clinicId, tx)
        const appointment = await tx.appointment.create({ data: appointmentData })
        const visit = await tx.visit.create({
          data: {
            clinicId, patientId: currentPatientId, doctorId,
            appointmentId: appointment.id, visitDate: arrivalAt,
            status: VisitStatus.WAITING, queueNumber,
            priority: Priority.URGENT, checkedInAt: arrivalAt,
            notes: notes || null
          }
        })
        return { appointment, visit, patientId: currentPatientId, visitCreated: true, arrivedAt: arrivalAt }
      }

      if (isWalkIn) {
        // Walk-in non-emergency: check payment policy
        if (requiresPrePayment) {
          // PAY_BEFORE or SPLIT: create appointment only, NO visit yet
          // Frontend will show payment dialog → then completePreVisitCheckIn
          appointmentData.status = AppointmentStatus.SCHEDULED
          // TASK 5 (§25): record the actual arrival on the appointment itself, so
          // the queue event exists even before the visit row is created.
          appointmentData.arrivedAt = arrivalAt
          const appointment = await tx.appointment.create({ data: appointmentData })
          return { appointment, patientId: currentPatientId, visitCreated: false, arrivedAt: arrivalAt }
        }
        // PAY_AFTER: create appointment + visit immediately
        appointmentData.status = AppointmentStatus.CONFIRMED
        const queueNumber = await generateQueueNumber(clinicId, tx)
        const appointment = await tx.appointment.create({ data: appointmentData })
        const visit = await tx.visit.create({
          data: {
            clinicId, patientId: currentPatientId, doctorId,
            appointmentId: appointment.id, visitDate: arrivalAt,
            status: VisitStatus.WAITING, queueNumber,
            priority: Priority.MEDIUM, checkedInAt: arrivalAt,
            notes: notes || null
          }
        })
        return { appointment, visit, patientId: currentPatientId, visitCreated: true, arrivedAt: arrivalAt }
      }

      // SCHEDULED: create appointment only — the patient enters the Waiting Room
      // only after actually arriving and being checked in (spec §18).
      {
        appointmentData.status = AppointmentStatus.SCHEDULED
        const appointment = await tx.appointment.create({ data: appointmentData })
        return { appointment, patientId: currentPatientId, visitCreated: false, arrivedAt: null as Date | null }
      }
    })

    try {
      const patient = await prisma.patient.findUnique({ where: { id: result.patientId }, select: { fullName: true, phone: true } })
      const doctor = await prisma.user.findUnique({ where: { id: doctorId }, select: { name: true } })
      const clinic = await prisma.clinic.findUnique({ where: { id: clinicId }, select: { name: true } })
      if (patient && doctor) {
        if (isEmergency) { await notifyEmergencyWalkIn(result.appointment.id, patient.fullName, `Dr. ${doctor.name}`, clinicId, userId) }
        else { await notifyAppointmentCreated(result.appointment.id, patient.fullName, patient.phone, `Dr. ${doctor.name}`, result.appointment.dateTime.toISOString(), clinic?.name || "The Clinic", clinicId, userId) }
      }
    } catch (notifError) { console.error("Failed to send notification:", notifError) }

    await auditLog({ clinicId, userId, action: "CREATE", entityType: "APPOINTMENT", entityId: result.appointment.id, newValues: { type: appointmentType, visitCreated: result.visitCreated } })
    revalidatePath("/appointments"); revalidatePath("/waiting-room")

    return { success: true, patientId: result.patientId, appointmentId: result.appointment.id, visitId: result.visit?.id, visitCreated: result.visitCreated, requiresPayment: requiresPaymentAtBooking && !result.visitCreated, paymentPolicy: requiresPaymentAtBooking ? (paymentPolicy as string) : undefined }
  } catch (error: any) {
    console.error(error)
    return { success: false, error: error.message || "Failed to create flow." }
  }
}

// ══════════════════════════════════════════════════════════════
// CHECK-IN APPOINTMENT
// ═══ FIXED: For SPLIT_PAYMENT, returns splitPaymentData
// ═══ instead of using verifyPreVisitPayment (which is for PAY_BEFORE)
// ═══ Frontend shows dialog → records payment → calls finalizeWaitingRoomEntry
// ══════════════════════════════════════════════════════════════

export async function checkInAppointment(appointmentId: string): Promise<ActionResult & {
  splitPaymentData?: {
    invoiceId: string
    invoiceTotal: number
    totalPaid: number
    remaining: number
  }
}> {
  try {
    const session = await auth()
    if (!session?.user) return { success: false, error: "Unauthorized" }
    if (!hasPermission(session.user.role, "appointment:check_in")) {
      return { success: false, error: "Forbidden: Only reception or admin can check-in patients." }
    }
    // ── TASK 5 (§22/§27): individual Receptionist check-in permission
    // (catalog key "waiting_room.manage" — legacy: true, protects check-in).
    await requireUserPermission("waiting_room.manage")

    const clinicId = session.user.clinicId
    const userId = session.user.id

    const appointment = await prisma.appointment.findFirst({ where: { id: appointmentId, clinicId } })
    if (!appointment) return { success: false, error: "Appointment not found" }
    if (appointment.status !== AppointmentStatus.SCHEDULED) {
      return { success: false, error: "Only scheduled appointments can be checked in" }
    }

    const existingVisit = await prisma.visit.findFirst({ where: { appointmentId } })
    if (existingVisit) {
      // ── TASK 5 (§22): clear duplicate check-in message ──
      return { success: false, error: existingVisit.status === VisitStatus.COMPLETED
        ? "This appointment was already checked in and completed."
        : "This patient is already checked in and is in the Waiting Room." }
    }

    // ═══════════════════════════════════════════════════════════
    // SPLIT_PAYMENT: Return payment data, do NOT create visit here
    // ═══════════════════════════════════════════════════════════
    const settings = await prisma.clinicSettings.findUnique({
      where: { clinicId },
      select: { paymentWorkflow: true }
    })
    const workflow = settings?.paymentWorkflow || "PAY_AFTER_VISIT"

    if (workflow === "SPLIT_PAYMENT") {
      const invoice = await prisma.invoice.findFirst({
        where: { appointmentId },
        include: { payments: { where: { method: { not: "REFUND" } } } }
      })

      const invoiceTotal = invoice ? Number(invoice.amount) : 0
      const totalPaid = invoice?.payments.reduce((sum: number, p: any) => sum + Number(p.amount), 0) || 0
      const remaining = Math.max(0, invoiceTotal - totalPaid)

      return {
        success: false,
        error: "SPLIT_PRE_VISIT_PAYMENT_REQUIRED",
        paymentRequired: true,
        splitPaymentData: {
          invoiceId: invoice?.id || "",
          invoiceTotal,
          totalPaid,
          remaining,
        }
      }
    }

    // ═══════════════════════════════════════════════════════════
    // PAY_BEFORE_VISIT: Original strict check — UNTOUCHED
    // ═══════════════════════════════════════════════════════════
    if (workflow === "PAY_BEFORE_VISIT") {
      const verification = await verifyPreVisitPayment(appointmentId)
      if (!verification.allowed) {
        return {
          success: false,
          error: "PAYMENT_REQUIRED",
          paymentRequired: true,
          paymentStatus: verification.paymentStatus,
        }
      }
    }

    // ═══════════════════════════════════════════════════════════
    // PAY_AFTER_VISIT: Create visit directly — UNTOUCHED
    // ── TASK 5 (§19/§22/§25): the ACTUAL arrival timestamp (server clock) is
    // recorded separately: Appointment.arrivedAt (arrival event) and
    // Visit.checkedInAt (queue event). The scheduled dateTime is never touched —
    // queue order comes from arrival, not from the appointment slot.
    // ═══════════════════════════════════════════════════════════
    const arrivalAt = new Date()
    await prisma.$transaction(async (tx) => {
      const queueNumber = await generateQueueNumber(clinicId, tx)
      await tx.appointment.update({ where: { id: appointmentId }, data: { status: AppointmentStatus.CONFIRMED, arrivedAt: arrivalAt } })
      await tx.visit.create({
        data: { clinicId, patientId: appointment.patientId, doctorId: appointment.doctorId, appointmentId: appointmentId, visitDate: arrivalAt, status: VisitStatus.WAITING, queueNumber, priority: Priority.MEDIUM, checkedInAt: arrivalAt, notes: appointment.notes }
      })
    })

    await auditLog({ clinicId, userId, action: "CHECK_IN", entityType: "APPOINTMENT", entityId: appointmentId })
  } catch (error: any) {
    return { success: false, error: error.message || "Check-in failed" }
  }
  revalidatePath("/appointments"); revalidatePath("/waiting-room")
  return { success: true }
}
// ══════════════════════════════════════════════════════════════
// UPDATE VISIT STATUS
// ══════════════════════════════════════════════════════════════

export async function updateVisitStatus(visitId: string, newStatus: VisitStatus): Promise<ActionResult> {
  try {
    const session = await auth()
    if (!session?.user) return { success: false, error: "Unauthorized" }
    if (!hasPermission(session.user.role, "visit:change_status")) {
      return { success: false, error: "Forbidden: You cannot change visit status." }
    }
    // ═══════════════════════════════════════════════════════════
    // TASK 5 (§11/§12) — CALL PATIENT FIX FOR RECEPTIONISTS:
    //
    // Root cause of "Receptionist presses Call Patient and nothing happens":
    // the role layer (visit:change_status) was doctor/admin-only and the UI
    // swallowed the Forbidden result silently. The role key is now granted to
    // RECEPTIONIST in src/lib/permissions/patients.ts, and the individual
    // Receptionist permission layer is enforced here with the catalog key that
    // documents exactly this capability ("waiting_room.manage" — Manage visits
    // & check-in / update queue status, legacy: true):
    //   - DOCTOR / ADMIN / SUPER_ADMIN pass through unchanged (their experience
    //     is governed by the role layer, exactly as before — spec §12).
    //   - LEGACY receptionists have the key by default (no silent permission loss).
    //   - CUSTOM receptionists follow what the Clinic ADMIN granted; explicitly
    //     revoked queue access stays revoked (no bypass — spec §27).
    // The action records the ACTUAL performing user in the audit log (no
    // impersonation of the responsible doctor).
    // ═══════════════════════════════════════════════════════════
    await requireUserPermission("waiting_room.manage")

    const clinicId = session.user.clinicId
    const userId = session.user.id

    const visit = await prisma.visit.findFirst({ where: { id: visitId, clinicId }, include: { appointment: true } })
    if (!visit) return { success: false, error: "Visit not found" }

    // ── TASK 5 (§13/§26): safe CALL transition. ──
    // "Call Patient" = WAITING → WITH_DOCTOR. If the patient is no longer
    // waiting (another user already called them, or the visit moved on), reject
    // with a clear message instead of applying a stale transition twice.
    if (newStatus === VisitStatus.WITH_DOCTOR && visit.status !== VisitStatus.WAITING) {
      return {
        success: false,
        error: visit.status === VisitStatus.WITH_DOCTOR
          ? "This patient was already called and is with the doctor."
          : "This patient is no longer waiting — the queue moved on.",
      }
    }

    await prisma.visit.update({ where: { id: visitId }, data: { status: newStatus } })

    if (newStatus === VisitStatus.COMPLETED && visit.appointmentId) {
      await prisma.appointment.update({ where: { id: visit.appointmentId }, data: { status: AppointmentStatus.COMPLETED } })
    }

    await auditLog({ clinicId, userId, action: "STATUS_CHANGE", entityType: "VISIT", entityId: visitId, newValues: { status: newStatus, previousStatus: visit.status } })
  } catch (error: any) {
    // ── TASK 5 (§14): the individual-permission guard throws AuthorizationError
    // with a clear message; surface it instead of swallowing it.
    return { success: false, error: error.message || "Failed to update status" }
  }
  revalidatePath("/waiting-room"); revalidatePath("/appointments")
  return { success: true }
}