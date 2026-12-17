import { z } from "zod"

// ═══════════════════════════════════════════════════════════════
// ✨ MODIFIED (Manual Account Credentials fix — TASK 1):
// Every account created by the Super Admin clinic wizard now REQUIRES an
// initial password (the Super Admin hands the credentials over manually).
// The password rule mirrors signupSchema (min 8 / max 128) from
// src/lib/validations/auth.ts — no new password policy is introduced.
// All checks still run server-side before any database write.
//
// ✨ MODIFIED (Smart Clinic Setup): additive, fully backward-compatible
// extensions so the wizard can consume the doctor's onboarding submission:
//   - clinic.website / locationUrl / taxNumber → ClinicSettings columns
//   - admin.specialty / degree                → User columns on the owner
//   - settings.enableOnlineBooking (optional) → ClinicSettings column
//   - onboardingRequestId / importServices    → smart setup linkage
// Everything optional or defaulted — plain "Create Clinic" payloads are
// unchanged and keep working exactly as before.
// ═══════════════════════════════════════════════════════════════

// نفس أنماط التليفون المستخدمة في المشروع (اختياري لكن لو موجود يكون سليم)
const phoneSchema = z
  .string()
  .regex(/^[+\d][\d\s\-()]{5,19}$/, "Invalid phone number")
  .optional()
  .or(z.literal(""))

const optionalEmail = z
  .string()
  .email("Invalid email")
  .optional()
  .or(z.literal(""))

// ✨ NEW: نفس قاعدة الباسورد الموجودة في signupSchema (8–128 حرف)
const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters")

export const clinicInfoSchema = z.object({
  name: z.string().min(2, "Clinic name is required").max(120),
  nameAr: z.string().max(120).optional().or(z.literal("")),
  slug: z
    .string()
    .max(60)
    .regex(/^[a-z0-9-]*$/, "Slug can only contain lowercase letters, numbers and dashes")
    .optional()
    .or(z.literal("")),
  phone: phoneSchema,
  email: optionalEmail,
  address: z.string().max(300).optional().or(z.literal("")),
  // ييجي من /api/upload (Cloudinary secure URL) — بنمتأكد إنه URL صالح
  logoUrl: z.string().url("Invalid logo URL").optional().or(z.literal("")),
  // ✨ Smart Setup: تفاصيل إضافية من استبيان الـ onboarding → ClinicSettings
  website: z.string().url("Invalid website URL").optional().or(z.literal("")),
  locationUrl: z.string().url("Invalid map location URL").optional().or(z.literal("")),
  taxNumber: z.string().max(100).optional().or(z.literal("")),
})

export const clinicAdminSchema = z.object({
  fullName: z.string().min(2, "Administrator name is required").max(120),
  email: z.string().email("A valid email is required for the administrator"),
  phone: phoneSchema,
  // ✨ TASK 1: السوبر أدمن بيحدد الباسورد المبدئي بنفسه — الحساب يقدر يسجل دخول فورًا
  password: passwordSchema,
  // ✨ Smart Setup: التخصص والدرجة العلمية بتاعتي الدكتور صاحب العيادة (اختياري —
  // بيتملوا تلقائيًا من ملف الطبيب في استبيان الـ onboarding)
  specialty: z.string().max(120).optional().or(z.literal("")),
  degree: z.string().max(120).optional().or(z.literal("")),
})

export const doctorInputSchema = z.object({
  fullName: z.string().min(2, "Doctor name is required").max(120),
  email: z.string().email("A valid email is required for each doctor"),
  phone: phoneSchema,
  specialty: z.string().max(120).optional().or(z.literal("")),
  degree: z.string().max(120).optional().or(z.literal("")),
  // ✨ TASK 1: الباسورد مطلوب لكل حساب — الدكتور يسجل دخول فورًا بدون أي إيميل
  password: passwordSchema,
})

export const receptionistInputSchema = z.object({
  fullName: z.string().min(2, "Receptionist name is required").max(120),
  email: z.string().email("A valid email is required for each receptionist"),
  phone: phoneSchema,
  // ✨ TASK 1: الباسورد مطلوب لكل حساب
  password: passwordSchema,
})

export const branchInputSchema = z.object({
  name: z.string().min(2, "Branch name is required").max(120),
  code: z
    .string()
    .min(1, "Branch code is required")
    .max(10)
    .regex(/^[A-Za-z0-9_-]+$/, "Branch code can only contain letters, numbers, dashes and underscores"),
  address: z.string().max(300).optional().or(z.literal("")),
  city: z.string().max(120).optional().or(z.literal("")),
  phone: phoneSchema,
})

// نفس قيم enum PaymentWorkflow الموجودة في السكيمة — من غير أي تغيير
export const paymentWorkflowValues = ["PAY_BEFORE_VISIT", "PAY_AFTER_VISIT", "SPLIT_PAYMENT"] as const

export const clinicSettingsInputSchema = z.object({
  currency: z.string().min(2).max(8).default("EGP"),
  timezone: z.string().min(3).max(60).default("Africa/Cairo"),
  defaultAppointmentDuration: z.coerce.number().int().min(5).max(240).default(30),
  paymentWorkflow: z.enum(paymentWorkflowValues).default("PAY_AFTER_VISIT"),
  enableNotifications: z.boolean().default(true),
  // ✨ Smart Setup: تفضيل الحجز الإلكتروني من الاستبيان (اختياري — افتراضي false
  // زي ما هو؛ تفعيل الميزة نفسها بيفضل محكوم بالخطة/الـ Feature Management)
  enableOnlineBooking: z.boolean().optional(),
})

export const workingHourInputSchema = z.object({
  dayOfWeek: z.coerce.number().int().min(0).max(6),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Invalid start time"),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Invalid end time"),
  isClosed: z.boolean().default(false),
})

export const clinicProvisioningSchema = z.object({
  clinic: clinicInfoSchema,
  planId: z.string().min(1, "Please select a subscription plan"),
  billingCycle: z.enum(["MONTHLY", "YEARLY"]).default("MONTHLY"),
  // استرشادًا بسلوك التسجيل الحالي (DEFAULT_TRIAL_DAYS = 7 في signup)
  startWithTrial: z.boolean().default(false),
  admin: clinicAdminSchema,
  doctors: z.array(doctorInputSchema).max(20, "You can add up to 20 doctors").default([]),
  receptionists: z.array(receptionistInputSchema).max(20, "You can add up to 20 receptionists").default([]),
  branch: branchInputSchema,
  settings: clinicSettingsInputSchema,
  workingHours: z.array(workingHourInputSchema).max(7).optional(),
  // تعيينات الفرع الأساسي (اختياري — لو فاضية بنعيّن الكل على الفرع الأساسي)
  assignAllStaffToPrimaryBranch: z.boolean().default(true),
  // ✨ TASK 2 (Part 4): اختيار الميزات الابتدائي (اختياري — featureKey → enabled).
  // مفيش ميزات core هنا (بتترفض على السيرفر)، ولو مش مبعوت خالص العيادة بتشتغل
  // بافتراضي الخطة بالكامل بدون أي override.
  features: z.record(z.string(), z.boolean()).optional(),
  // ✨ Smart Clinic Setup: ربط الإنشاء بطلب onboarding محدد. لما يتبعت:
  //    - السيرفر بيرجع لطلب الـ onboarding من الداتابيز نفسه (مش بيثق في الـ client)
  //    - بيرفض أي طلب اتربط بعيادة قبل كده (حماية من التكرار)
  //    - بيربط العيادة والحساب بالطلب جوّه الـ transaction (status → ACTIVATED)
  onboardingRequestId: z.string().trim().optional().or(z.literal("")),
  // ✨ Smart Clinic Setup: استيراد الخدمات والأسعار من الاستبيان إلى
  //    ClinicVisitType + ClinicService (فقط العناصر اللي ليها سعر رقمي)
  importServices: z.boolean().default(false),
})

export type ClinicProvisioningInput = z.infer<typeof clinicProvisioningSchema>

// Schema منفصل لتعديل بيانات العيادة (Edit Clinic من صفحة All Clinics)
export const clinicUpdateSchema = z.object({
  name: z.string().min(2, "Clinic name is required").max(120),
  nameAr: z.string().max(120).optional().or(z.literal("")),
  phone: phoneSchema,
  address: z.string().max(300).optional().or(z.literal("")),
})