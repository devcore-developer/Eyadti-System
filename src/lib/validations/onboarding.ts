// src/lib/validations/onboarding.ts
//
// Doctor Onboarding Portal validations.
// CRITICAL RULE (from the product spec): every questionnaire field is OPTIONAL.
// The doctor must never be forced to share anything they don't want to.
// → Every field below is optional/nullable and accepts empty strings.
// → The server never invents values: what is not sent stays empty.

import { z } from "zod"
import { PaymentWorkflow } from "@prisma/client"

// ── Request creation (Super Admin side) ─────────────────────────

export const createOnboardingRequestSchema = z.object({
  doctorName: z
    .string()
    .trim()
    .min(2, "Doctor name must be at least 2 characters")
    .max(120, "Doctor name is too long"),
  contactEmail: z
    .string()
    .trim()
    .toLowerCase()
    .email("Invalid email address")
    .optional()
    .or(z.literal("")),
  contactPhone: z
    .string()
    .trim()
    .max(30, "Phone number is too long")
    .optional()
    .or(z.literal("")),
  specialty: z.string().trim().max(120).optional().or(z.literal("")),
  notes: z.string().trim().max(2000).optional().or(z.literal("")),
  linkValidDays: z.coerce
    .number()
    .int()
    .min(1, "Minimum is 1 day")
    .max(90, "Maximum is 90 days")
    .default(14),
})

export type CreateOnboardingRequestInput = z.infer<typeof createOnboardingRequestSchema>

// ── Public draft sections (all optional) ─────────────────────────

const optionalText = (max: number) =>
  z.string().trim().max(max).optional().nullable().or(z.literal(""))

const optionalUrl = z
  .string()
  .trim()
  .url("Invalid URL")
  .max(500)
  .optional()
  .nullable()
  .or(z.literal(""))

export const onboardingClinicInfoSchema = z.object({
  name: optionalText(200),
  specialty: optionalText(120),
  address: optionalText(300),
  city: optionalText(100),
  phone: optionalText(30),
  whatsapp: optionalText(30),
  email: optionalText(200),
  website: optionalUrl,
  locationUrl: optionalUrl,
  taxNumber: optionalText(100),
  additionalNotes: optionalText(2000),
})

export const onboardingDoctorProfileSchema = z.object({
  name: optionalText(120),
  specialty: optionalText(120),
  degree: optionalText(120),
  bio: optionalText(2000),
  phone: optionalText(30),
  email: optionalText(200),
  yearsOfExperience: optionalText(20),
})

export const onboardingBrandingSchema = z.object({
  logoUrl: optionalUrl,
  primaryColor: optionalText(20),
  secondaryColor: optionalText(20),
  stylePreference: optionalText(500),
})

export const onboardingWorkingDaySchema = z.object({
  dayOfWeek: z.coerce.number().int().min(0).max(6),
  startTime: optionalText(10),
  endTime: optionalText(10),
  isClosed: z.boolean().optional().nullable(),
})

export const onboardingWorkingHoursSchema = z.object({
  days: z.array(onboardingWorkingDaySchema).max(7).optional().nullable(),
  breakTime: optionalText(200),
  holidays: optionalText(500),
  notes: optionalText(1000),
})

export const onboardingServiceItemSchema = z.object({
  name: optionalText(200),
  category: optionalText(100),
  price: optionalText(50), // kept as text — may be "500" or "upon request"
  description: optionalText(500),
})

export const onboardingServicesSchema = z.object({
  items: z.array(onboardingServiceItemSchema).max(50).optional().nullable(),
  notes: optionalText(1000),
})

export const onboardingStaffMemberSchema = z.object({
  role: optionalText(100),
  count: optionalText(20),
  name: optionalText(120),
  notes: optionalText(500),
})

export const onboardingStaffSchema = z.object({
  expectedTeamSize: optionalText(20),
  members: z.array(onboardingStaffMemberSchema).max(30).optional().nullable(),
  notes: optionalText(1000),
})

export const onboardingPreferencesSchema = z.object({
  paymentWorkflow: z
    .nativeEnum(PaymentWorkflow)
    .optional()
    .nullable()
    .or(z.literal("")),
  enableOnlineBooking: z.boolean().optional().nullable(),
  defaultAppointmentDuration: optionalText(20),
  waitingRoomDisplay: z.boolean().optional().nullable(),
  queueManagement: z.boolean().optional().nullable(),
  patientRegistration: optionalText(500),
  otherPreferences: optionalText(2000),
})

export const onboardingDraftSchema = z.object({
  clinic: onboardingClinicInfoSchema.optional().nullable(),
  doctor: onboardingDoctorProfileSchema.optional().nullable(),
  branding: onboardingBrandingSchema.optional().nullable(),
  workingHours: onboardingWorkingHoursSchema.optional().nullable(),
  services: onboardingServicesSchema.optional().nullable(),
  staff: onboardingStaffSchema.optional().nullable(),
  preferences: onboardingPreferencesSchema.optional().nullable(),
})

export type OnboardingDraft = z.infer<typeof onboardingDraftSchema>
export type OnboardingClinicInfo = z.infer<typeof onboardingClinicInfoSchema>
export type OnboardingDoctorProfile = z.infer<typeof onboardingDoctorProfileSchema>
export type OnboardingBranding = z.infer<typeof onboardingBrandingSchema>
export type OnboardingWorkingHours = z.infer<typeof onboardingWorkingHoursSchema>
export type OnboardingServices = z.infer<typeof onboardingServicesSchema>
export type OnboardingStaff = z.infer<typeof onboardingStaffSchema>
export type OnboardingPreferences = z.infer<typeof onboardingPreferencesSchema>

// ── Draft save / submit payload (public side) ────────────────────

export const saveOnboardingDraftSchema = z.object({
  token: z.string().trim().min(20).max(200),
  draft: onboardingDraftSchema,
  currentStep: z.coerce.number().int().min(0).max(20).optional(),
})

export const submitOnboardingSchema = z.object({
  token: z.string().trim().min(20).max(200),
  draft: onboardingDraftSchema,
})

// ── Review (Super Admin side) ────────────────────────────────────

export const updateOnboardingReviewSchema = z.object({
  requestId: z.string().trim().min(1),
  action: z.enum(["START_REVIEW", "APPROVE", "REQUEST_CHANGES"]),
  reviewNotes: z.string().trim().max(2000).optional().or(z.literal("")),
})

// ── Manual account provisioning (TASK 1 — Super Admin side) ──────

export const provisionClinicAccountSchema = z.object({
  clinicName: z
    .string()
    .trim()
    .min(2, "Clinic name must be at least 2 characters")
    .max(200, "Clinic name must be at most 200 characters"),
  doctorName: z
    .string()
    .trim()
    .min(2, "Doctor name must be at least 2 characters")
    .max(120, "Doctor name must be at most 120 characters"),
  doctorEmail: z
    .string()
    .trim()
    .toLowerCase()
    .email("Invalid email address")
    .max(200, "Email is too long"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be at most 128 characters"),
  specialty: z.string().trim().max(120).optional().or(z.literal("")),
  clinicPhone: z.string().trim().max(30).optional().or(z.literal("")),
  clinicAddress: z.string().trim().max(300).optional().or(z.literal("")),
  clinicCity: z.string().trim().max(100).optional().or(z.literal("")),
  planId: z.string().trim().optional().or(z.literal("")),
  subscriptionDays: z.coerce
    .number()
    .int()
    .min(1, "Minimum is 1 day")
    .max(3650, "Maximum is 10 years")
    .optional(),
  onboardingRequestId: z.string().trim().optional().or(z.literal("")),
})

export type ProvisionClinicAccountInput = z.infer<typeof provisionClinicAccountSchema>