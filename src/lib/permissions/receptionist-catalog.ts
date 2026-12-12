// src/lib/permissions/receptionist-catalog.ts
//
// Task 3 Part 3 — Granular Receptionist Permissions: single source of truth.
//
// Built from the REAL Nexora action inventory (every key maps to actual server
// actions / pages verified in the codebase — nothing invented). The catalog is
// client-safe (pure data + pure helpers) so both the permission editor UI and
// the server-side helpers consume the same definitions.
//
// Layers of authorization (spec §20):
//   1. authenticated session            (requireRole / auth())
//   2. same-clinic tenant isolation     (every action's clinic scoping — unchanged)
//   3. clinic feature entitlement       (Task 2 assertClinicFeature / features map)
//   4. role allows the operation        (existing requireRole(...) lists)
//   5. individual user permission       (THIS catalog + user-permissions.ts)
//
// `legacy: true` marks capabilities the RECEPTIONIST role ALREADY has today.
// Those keys form the backward-compatible default set: an existing receptionist
// account with no custom profile keeps exactly its current effective access
// (spec §18 — no silent permission loss).

export type ReceptionistModuleKey =
  | "patients"
  | "appointments"
  | "waiting_room"
  | "invoices_payments"
  | "online_booking"
  | "laboratory"

export interface ReceptionistPermissionAction {
  /** stable permission key, e.g. "patients.create" */
  key: string
  /** short UI label (clear description, not a technical identifier — spec §28) */
  label: string
  /** one-line explanation shown in the editor */
  description: string
  /** true → part of the current RECEPTIONIST role behavior (legacy default) */
  legacy: boolean
  /** server actions / pages this key protects (documentation + tests) */
  protects: string[]
}

export interface ReceptionistPermissionModule {
  key: ReceptionistModuleKey
  label: string
  description: string
  /**
   * FeatureKey from src/lib/constants/features.ts that must be enabled for the
   * clinic before the ADMIN can grant this module (spec §12/§23 — a Clinic
   * ADMIN cannot grant what the Super Admin disabled). null → always available.
   */
  featureKey: "ONLINE_BOOKING" | "LABORATORY_MODULE" | null
  actions: ReceptionistPermissionAction[]
}

export const RECEPTIONIST_PERMISSION_MODULES: ReceptionistPermissionModule[] = [
  {
    key: "patients",
    label: "Patient Management",
    description: "Patient records: list, search, create, edit, delete.",
    featureKey: null,
    actions: [
      { key: "patients.view", label: "View patients", description: "View patient lists and patient details.", legacy: true, protects: ["searchPatients", "getPatientById", "/patients page"] },
      { key: "patients.create", label: "Create new patients", description: "Register new patient records.", legacy: true, protects: ["createPatient", "/patients/new page"] },
      { key: "patients.edit", label: "Edit patient information", description: "Update existing patient records.", legacy: false, protects: ["updatePatient", "/patients/edit page"] },
      { key: "patients.delete", label: "Delete patients", description: "Permanently delete patient records (sensitive).", legacy: false, protects: ["deletePatient"] },
    ],
  },
  {
    key: "appointments",
    label: "Appointments",
    description: "Booking schedule: view, create, edit, cancel, delete.",
    featureKey: null,
    actions: [
      { key: "appointments.view", label: "View appointments", description: "See the appointments schedule.", legacy: true, protects: ["/appointments page"] },
      { key: "appointments.create", label: "Create appointments", description: "Book new appointments.", legacy: true, protects: ["createAppointment"] },
      { key: "appointments.edit", label: "Edit appointments", description: "Reschedule or modify existing appointments.", legacy: false, protects: ["updateAppointment"] },
      { key: "appointments.cancel", label: "Cancel appointments", description: "Cancel booked appointments.", legacy: false, protects: ["changeAppointmentStatus"] },
      { key: "appointments.delete", label: "Delete appointments", description: "Remove appointment records (sensitive).", legacy: false, protects: ["deleteAppointment"] },
    ],
  },
  {
    key: "waiting_room",
    label: "Waiting Room & Visits",
    description: "Patient flow: visits, check-in, queue status.",
    featureKey: null,
    actions: [
      { key: "waiting_room.view", label: "View waiting room", description: "See the waiting room and visit records.", legacy: true, protects: ["getVisitsByPatientId", "getVisitById", "/waiting-room page"] },
      { key: "waiting_room.manage", label: "Manage visits & check-in", description: "Add patients to the waiting room, check patients in, update queue status.", legacy: true, protects: ["createPatientVisit", "completePreVisitCheckIn", "/reception/new page"] },
    ],
  },
  {
    key: "invoices_payments",
    label: "Invoices & Payments",
    description: "Financial front-desk operations. Analytics stay excluded.",
    featureKey: null,
    actions: [
      { key: "invoices.view", label: "View invoices", description: "See invoices and payment status.", legacy: true, protects: ["getSplitCheckInPaymentData", "getAppointmentPaymentStatus", "/invoices page"] },
      { key: "invoices.create", label: "Create invoices", description: "Issue new invoices.", legacy: true, protects: ["createInvoice"] },
      { key: "invoices.update", label: "Update invoice status", description: "Change an invoice status (e.g. mark as paid).", legacy: true, protects: ["updateInvoiceStatus"] },
      { key: "payments.record", label: "Record payments", description: "Collect and record patient payments at the front desk. Does not include financial analytics or revenue reports.", legacy: true, protects: ["addPaymentToExistingInvoice", "createPreVisitPayment", "finalizeWaitingRoomEntry", "completePostVisitPayment", "completeSplitVisitWithServices"] },
    ],
  },
  {
    key: "online_booking",
    label: "Online Booking",
    description: "Public booking requests management.",
    featureKey: "ONLINE_BOOKING",
    actions: [
      { key: "online_booking.view", label: "View online bookings", description: "See booking requests submitted through the public booking page.", legacy: true, protects: ["getActiveOnlineBookings", "/appointments/online page"] },
      { key: "online_booking.manage", label: "Manage booking requests", description: "Confirm, cancel and check in online bookings.", legacy: true, protects: ["confirmBooking", "cancelBooking", "checkInBooking", "updateBookingNotes"] },
    ],
  },
  {
    key: "laboratory",
    label: "Laboratory",
    description: "Lab orders front-desk operations. Result entry, verification and release are NEVER grantable here.",
    featureKey: "LABORATORY_MODULE",
    actions: [
      { key: "laboratory.view", label: "View lab orders & sample status", description: "See lab orders and sample status. Does not include entering, verifying or releasing results.", legacy: true, protects: ["getLabOrders", "getLabOrderById", "/laboratory page"] },
      { key: "laboratory.orders_create", label: "Create lab orders", description: "Register lab patients and create new lab orders.", legacy: true, protects: ["createLabOrder", "createLabWalkInPatient", "searchPatientsForLab"] },
    ],
  },
  // Deliberately NOT in this catalog (never grantable to a Receptionist):
  //  - prescriptions / clinical records content   (doctor-only, spec §13.F)
  //  - lab result entry / verification / release  (spec §13.G)
  //  - users management, clinic settings, branches, audit logs,
  //    subscription, financial analytics          (spec §13.H)
]

// ── Derived lookups (pure) ───────────────────────────────────────────────────

const ALL_ACTIONS: ReceptionistPermissionAction[] = RECEPTIONIST_PERMISSION_MODULES.flatMap(m => m.actions)

/** Every stable permission key in the catalog. */
export const RECEPTIONIST_PERMISSION_KEYS: string[] = ALL_ACTIONS.map(a => a.key)

/** The backward-compatible default set = what RECEPTIONIST can do today. */
export const RECEPTIONIST_LEGACY_PERMISSION_KEYS: string[] =
  ALL_ACTIONS.filter(a => a.legacy).map(a => a.key)

/** Minimal preset: view-only access across all modules. */
export const RECEPTIONIST_BASIC_PRESET_KEYS: string[] =
  ALL_ACTIONS.filter(a => a.key.endsWith(".view")).map(a => a.key)

export function isValidReceptionistPermissionKey(key: string): boolean {
  return RECEPTIONIST_PERMISSION_KEYS.includes(key)
}

export function getReceptionistModuleForPermission(permissionKey: string): ReceptionistPermissionModule | null {
  return RECEPTIONIST_PERMISSION_MODULES.find(m => m.actions.some(a => a.key === permissionKey)) ?? null
}

export function getReceptionistModuleByKey(moduleKey: string): ReceptionistPermissionModule | null {
  return RECEPTIONIST_PERMISSION_MODULES.find(m => m.key === moduleKey) ?? null
}