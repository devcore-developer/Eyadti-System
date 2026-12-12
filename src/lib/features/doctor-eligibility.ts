// ── Doctor Eligibility (Task 2 Part 1 — ADMIN + DOCTOR dual capability) ──
//
// In Nexora a doctor is a User row. Eligible doctors = normal DOCTOR accounts
// (any status=ACTIVE) PLUS ADMIN accounts with the isDoctor capability enabled.
// ADMIN accounts WITHOUT the capability are NEVER returned (spec §5 Option A).
// Receptionists and inactive users are never returned. Tenant-scoped by clinicId.

import { prisma } from "@/lib/db"
import { AuthorizationError } from "@/lib/permissions"

export interface EligibleDoctor {
  id: string
  displayName: string
  nameAr: string | null
  nameEn: string | null
  specialty: string | null
  degree: string | null
  role: string
  /** true when the doctor is an ADMIN account with doctor capability enabled. */
  isAdminDoctor: boolean
  branches: { id: string; name: string }[]
}

/** Pure rule used by creation/update flows: is this user doctor-capable? */
export function isDoctorCapableUser(user: { role: string; isDoctor?: boolean | null }): boolean {
  if (user.role === "DOCTOR") return true
  return user.role === "ADMIN" && user.isDoctor === true
}

/**
 * The ONE list used by every doctor-selection UI (patient form, filters, etc.).
 * Returns active doctors of the clinic: DOCTOR accounts + ADMIN accounts with
 * doctor capability enabled (Task 2 §5/§6).
 */
export async function getEligibleDoctors(clinicId: string): Promise<EligibleDoctor[]> {
  const users = await prisma.user.findMany({
    where: {
      clinicId,
      status: "ACTIVE",
      OR: [{ role: "DOCTOR" }, { role: "ADMIN", isDoctor: true }],
    },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      nameAr: true,
      nameEn: true,
      specialty: true,
      degree: true,
      role: true,
      doctorBranches: {
        select: { branch: { select: { id: true, name: true } } },
      },
    },
  })

  return users.map((u) => ({
    id: u.id,
    displayName: u.name,
    nameAr: u.nameAr,
    nameEn: u.nameEn,
    specialty: u.specialty,
    degree: u.degree,
    role: u.role,
    isAdminDoctor: u.role === "ADMIN",
    branches: u.doctorBranches.map((db) => ({ id: db.branch.id, name: db.branch.name })),
  }))
}

/**
 * Server-side validator for patient create/edit (§7/§8):
 * the doctor must exist, belong to the SAME clinic (tenant isolation), be ACTIVE,
 * and be doctor-capable (DOCTOR or ADMIN+isDoctor). Throws AuthorizationError so the
 * existing patients.ts error handling returns it as a normal failure.
 */
export async function requireEligibleDoctor(clinicId: string, doctorId: string): Promise<void> {
  if (!doctorId) throw new AuthorizationError("A responsible doctor is required.")
  const doctor = await prisma.user.findUnique({
    where: { id: doctorId },
    select: { id: true, clinicId: true, status: true, role: true, isDoctor: true },
  })
  if (!doctor || doctor.clinicId !== clinicId) {
    throw new AuthorizationError("Selected doctor does not belong to your clinic.")
  }
  if (doctor.status !== "ACTIVE") {
    throw new AuthorizationError("Selected doctor is not active.")
  }
  if (!isDoctorCapableUser(doctor)) {
    throw new AuthorizationError("Selected user is not an eligible doctor.")
  }
}