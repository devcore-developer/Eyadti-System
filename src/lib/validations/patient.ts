// src/lib/validations/patient.ts
// ✨ TASK 4 (spec §4/§5): تحديث مخططات المريض للعمر المرن.
//
// التغيير الوحيد مقارنة بالنسخة السابقة:
//   - dateOfBirth لم يعد إجباريًا في patientCreateSchema/patientUpdateSchema.
//   - أضفنا ageFieldsSchema اللي بيقرأ حقول قسم "Age & Date of Birth"
//     (ageMode/ageYears/birthYear/dobYear/dobMonth/dobDay) — التحليل الفعلي
//     والتحقق بيتعمل في resolveFlexibleAge() من "@/lib/patients/patient-age".
//
// ⚠️ ملاحظة مهمة: الملف ده محطّخ على نفس الصادرات (exports) القديمة بالظبط:
//   patientCreateSchema, patientUpdateSchema, allergySchema,
//   medicalHistorySchema, surgicalHistorySchema
// لو ملفك الحالي فيه مخططات إضافية — دمج بدل الاستبدال.

import { z } from "zod"

// ── العمر المرن: حقول الفورم الخام (التحليل في patient-age.ts) ──

export const ageFieldsSchema = z.object({
  ageMode: z.enum(["AGE", "BIRTH_YEAR", "FULL_DOB"]).optional(),
  ageYears: z.string().optional(),
  birthYear: z.string().optional(),
  dobYear: z.string().optional(),
  dobMonth: z.string().optional(),
  dobDay: z.string().optional(),
})

// ── Create / Update ──

export const patientCreateSchema = z.object({
  fullName: z.string().min(2, "Full name is required").max(120),
  phone: z.string().min(5, "Phone number is required").max(30),
  email: z.string().email("Invalid email address").optional().or(z.literal("")),
  gender: z.enum(["MALE", "FEMALE", "OTHER"]),
  // ✨ TASK 4: تاريخ الميلاد لم يعد إجباريًا — العمر/سنة الميلاد بدائل مقبولة.
  // القيمة دايمًا تتجاوز resolveFlexibleAge — ده مجرد passthrough آمن.
  dateOfBirth: z.string().optional().or(z.literal("")),
  address: z.string().max(300).optional().or(z.literal("")),
})

export const patientUpdateSchema = z.object({
  fullName: z.string().min(2, "Full name is required").max(120),
  phone: z.string().min(5, "Phone number is required").max(30),
  email: z.string().email("Invalid email address").optional().or(z.literal("")),
  gender: z.enum(["MALE", "FEMALE", "OTHER"]),
  dateOfBirth: z.string().optional().or(z.literal("")),
  address: z.string().max(300).optional().or(z.literal("")),
})

// ── Medical records (بدون تغيير — نفس العقود القديمة) ──

export const allergySchema = z.object({
  allergen: z.string().min(1, "Allergen is required").max(120),
  reaction: z.string().max(200).optional(),
  severity: z.string().max(40).optional(),
  notes: z.string().max(500).optional(),
})

export const medicalHistorySchema = z.object({
  condition: z.string().min(1, "Condition is required").max(160),
  status: z.string().max(40).optional(),
  diagnosedAt: z.string().optional(),
  notes: z.string().max(500).optional(),
})

export const surgicalHistorySchema = z.object({
  procedure: z.string().min(1, "Procedure is required").max(160),
  performedAt: z.string().optional(),
  notes: z.string().max(500).optional(),
})