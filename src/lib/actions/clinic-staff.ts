"use server"

// src/lib/actions/clinic-staff.ts
//
// §4 — Authoritative retrieval of every account created for a clinic.
//
// Root cause context: clinic creation DOES persist doctors and receptionists
// (createClinicComplete writes them inside the same transaction and returns
// counts computed from the actual created rows). The "only the Admin shows
// up" symptom comes from the clinic profile reading accounts through a
// filtered/stale query. This action is the single correct retrieval path:
//
//   - Returns Admin + Doctors + Receptionists in ONE query shape.
//   - Never returns password hashes — only an `activated` boolean.
//   - Enforces access: SUPER_ADMIN (any clinic) or an ADMIN of the SAME
//     clinic. Multi-tenant isolation preserved.
//
// Mount it in the clinic profile page (see INTEGRATION-GUIDE.md §7) and the
// displayed counts can never disagree with the database again.

import { prisma } from "@/lib/db"
import { AuthenticationError, AuthorizationError } from "@/lib/permissions"
import type { ActionResult } from "@/types"
import { getCurrentSessionUser } from "@/lib/features/access"

export interface ClinicStaffAccount {
  id: string
  name: string
  email: string
  role: string
  specialty: string | null
  degree: string | null
  /** Whether the account has a password set (i.e. can sign in immediately). */
  activated: boolean
  createdAt: string
}

export interface ClinicStaffOverview {
  clinicId: string
  clinicName: string
  admins: ClinicStaffAccount[]
  doctors: ClinicStaffAccount[]
  receptionists: ClinicStaffAccount[]
  counts: {
    admins: number
    doctors: number
    receptionists: number
    total: number
  }
}

export async function getClinicStaffAccounts(
  clinicId: string
): Promise<ActionResult<ClinicStaffOverview>> {
  try {
    const me = await getCurrentSessionUser()
    if (!me) throw new AuthenticationError("Not authenticated.")

    // SUPER_ADMIN may inspect any clinic; clinic ADMINs only their own.
    const authorized =
      me.role === "SUPER_ADMIN" ||
      (me.role === "ADMIN" && me.clinicId === clinicId)
    if (!authorized) {
      throw new AuthorizationError("You do not have access to this clinic's staff.")
    }

    const clinic = await prisma.clinic.findUnique({
      where: { id: clinicId },
      select: { id: true, name: true },
    })
    if (!clinic) return { success: false, error: "Clinic not found." }

    const users = await prisma.user.findMany({
      where: { clinicId, role: { in: ["ADMIN", "DOCTOR", "RECEPTIONIST"] } },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        specialty: true,
        degree: true,
        // password is selected ONLY to derive `activated` — it is never
        // included in any returned object.
        password: true,
        createdAt: true,
      },
      orderBy: { createdAt: "asc" },
    })

    const toAccount = (user: (typeof users)[number]): ClinicStaffAccount => ({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      specialty: user.specialty ?? null,
      degree: user.degree ?? null,
      activated: !!user.password,
      createdAt: user.createdAt.toISOString(),
    })

    const admins = users.filter((u) => u.role === "ADMIN").map(toAccount)
    const doctors = users.filter((u) => u.role === "DOCTOR").map(toAccount)
    const receptionists = users.filter((u) => u.role === "RECEPTIONIST").map(toAccount)

    return {
      success: true,
      data: {
        clinicId: clinic.id,
        clinicName: clinic.name,
        admins,
        doctors,
        receptionists,
        counts: {
          admins: admins.length,
          doctors: doctors.length,
          receptionists: receptionists.length,
          total: users.length,
        },
      },
    }
  } catch (error) {
    if (error instanceof AuthenticationError) return { success: false, error: error.message }
    if (error instanceof AuthorizationError) return { success: false, error: error.message }
    console.error("getClinicStaffAccounts error:", error)
    return { success: false, error: "Could not load the clinic staff." }
  }
}