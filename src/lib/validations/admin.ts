// src/lib/validations/admin.ts
import { z } from "zod"
import { Role } from "@prisma/client"

// ─── Task 3: Receptionist permissions payload ─────────────────────────────
// Mode LEGACY → keep the role's existing behavior (no stored rows needed).
// Mode CUSTOM → the granted keys list decides everything (fail-closed).
// Key values are validated against the shared catalog on both ends.
export const receptionistPermissionsSchema = z.object({
  mode: z.enum(["LEGACY", "CUSTOM"]),
  grantedKeys: z.array(z.string()).max(64).optional().default([]),
})

export type ReceptionistPermissionsInput = z.infer<typeof receptionistPermissionsSchema>

// ─── User Schemas ────────────────────────────────────────────────────
export const createUserSchema = z.object({
  name: z.string().min(2, "Name is required").max(100),
  email: z.string().email("Invalid email address").trim().toLowerCase(),
  password: z.string().min(8, "Password must be at least 8 characters"),
  role: z.nativeEnum(Role, {
    message: "Please select a valid role",
  }),
  // ✅ الحقول الجديدة المضافة
  image: z.string().url("Invalid image URL").optional().or(z.literal("")),
  specialty: z.string().optional(),
  degree: z.string().optional(),
  branchIds: z.array(z.string()).optional(),
  // ── Task 3 Part 2: role-specific fields ──
  // ADMIN may optionally also be a doctor (drives doctor fields in the form;
  // stored as the existing isDoctor capability flag — never for other roles).
  isDoctor: z.boolean().optional().default(false),
  // RECEPTIONIST only: granular permissions chosen in the creation form.
  permissions: receptionistPermissionsSchema.optional(),
})

// Role-conditional rules shared by create/update (spec §8 — conditional
// validation; the server action additionally strips doctor fields for
// RECEPTIONIST before parsing, so these errors only fire on tampered payloads).
const roleAwareRefinement = (data: {
  role: Role
  isDoctor?: boolean
  image?: string
  specialty?: string
  degree?: string
}, ctx: z.RefinementCtx) => {
  if (data.role === Role.RECEPTIONIST) {
    if (data.image && data.image !== "") {
      ctx.addIssue({
        code: "custom",
        path: ["image"],
        message: "Receptionist accounts do not use a profile image.",
      })
    }
    if (data.specialty && data.specialty.trim() !== "") {
      ctx.addIssue({
        code: "custom",
        path: ["specialty"],
        message: "Receptionist accounts do not have a medical specialty.",
      })
    }
    if (data.degree && data.degree.trim() !== "") {
      ctx.addIssue({
        code: "custom",
        path: ["degree"],
        message: "Receptionist accounts do not use academic doctor degrees.",
      })
    }
  }
  // isDoctor is only meaningful for ADMIN (ADMIN + DOCTOR capability, Task 2).
  if (data.role !== Role.ADMIN && data.isDoctor) {
    ctx.addIssue({
      code: "custom",
      path: ["isDoctor"],
      message: "Only administrator accounts can have the doctor capability.",
    })
  }
}

export const createUserSchemaWithRoleRules = createUserSchema.superRefine(roleAwareRefinement)

export const updateUserSchema = z.object({
  name: z.string().min(2, "Name is required").max(100),
  email: z.string().email("Invalid email address").trim().toLowerCase(),
  role: z.nativeEnum(Role, {
    message: "Please select a valid role",
  }),
  password: z.string().min(8, "Password must be at least 8 characters").optional().or(z.literal("")),
  // ✅ الحقول الجديدة المضافة
  image: z.string().url("Invalid image URL").optional().or(z.literal("")),
  specialty: z.string().optional(),
  degree: z.string().optional(),
  branchIds: z.array(z.string()).optional(),
  // ── Task 3 Part 2 ──
  isDoctor: z.boolean().optional().default(false),
})

export const updateUserSchemaWithRoleRules = updateUserSchema.superRefine(roleAwareRefinement)

// ─── Clinic Schema ──────────────────────────────────────────────────
export const updateClinicSchema = z.object({
  name: z.string().min(2, "Clinic name is required").max(200),
  phone: z.string().max(20, "Phone is too long").optional().default(""),
  address: z.string().max(500, "Address is too long").optional().default(""),
})

export type CreateUserInput = z.infer<typeof createUserSchema>
export type UpdateUserInput = z.infer<typeof updateUserSchema>
export type UpdateClinicInput = z.infer<typeof updateClinicSchema>