"use server"

// src/lib/actions/clinic-branding.ts
// ✨ TASK 4 (spec §24/§28): رفع وإدارة لوجو العيادة من إعدادات البراندنج.
//
// - بنستخدم عمود ClinicSettings.logoUrl الموجود أصلًا في السكيمة — مفيش
//   بنية تخزين جديدة وولا مسارات ملفات غير موثوقة (§24).
// - الصورة بتتخزن data URL بعد تحقق صارم: PNG/JPEG/WEBP فقط (SVG مرفوض
//   لأسباب أمنية لأن معمارية الرفع الحالية مش بتدعم تعقيمه)، حجم ≤ 400KB.
// - عزل tenant: الإعدادات بتتقرأ/تتعدل بنطاق clinicId الجلسة فقط (§30).
// - الصلاحيات §29: Clinic Administrator فقط (SUPER_ADMIN/ADMIN).
// - التأثير: الهيدر/السايدبار بتاع العيادة + هيدر الوصفات الطبية (§25/§26).
//   السجلات الطبية القديمة محفوظة — تغيير اللوجو مبيعدلش مستندات صادرة (§32).

import { prisma } from "@/lib/db"
import { requireRole } from "@/lib/permissions"
import type { ActionResult } from "@/types"
import { revalidatePath } from "next/cache"
import { auditLog } from "@/lib/services/audit"

export type ClinicBranding = {
  clinicName: string
  logoUrl: string | null
  address: string | null
  phone: string | null
  email: string | null
  website: string | null
  taxNumber: string | null
  currency: string
}

const MAX_LOGO_BYTES = 400 * 1024 // 400KB
const ALLOWED_MIME = ["image/png", "image/jpeg", "image/webp"]

// ─── Read (dashboard sidebar / prescription header / settings page) ──

export async function getClinicBranding(): Promise<ActionResult<ClinicBranding>> {
  try {
    const { clinicId } = await requireRole("SUPER_ADMIN", "ADMIN", "DOCTOR", "RECEPTIONIST")

    const settings = await prisma.clinicSettings.findUnique({
      where: { clinicId },
      select: {
        clinicName: true,
        logoUrl: true,
        address: true,
        phone: true,
        email: true,
        website: true,
        taxNumber: true,
        currency: true,
      },
    })

    return {
      success: true,
      data: {
        clinicName: settings?.clinicName || "",
        logoUrl: settings?.logoUrl || null,
        address: settings?.address || null,
        phone: settings?.phone || null,
        email: settings?.email || null,
        website: settings?.website || null,
        taxNumber: settings?.taxNumber || null,
        currency: settings?.currency || "EGP",
      },
    }
  } catch (error: any) {
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: "Failed to load clinic branding." }
  }
}

// ─── Upload / Replace (§24) ──────────────────────────

export async function updateClinicLogo(dataUrl: string): Promise<ActionResult> {
  try {
    const { clinicId, userId } = await requireRole("SUPER_ADMIN", "ADMIN")

    // ── التحقق الصارم من محتوى الصورة ──
    const value = String(dataUrl || "").trim()
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(value)
    if (!match) {
      return { success: false, error: "Unsupported image format. Please upload a PNG, JPEG or WEBP image (SVG is not allowed)." }
    }
    const mime = match[1]
    if (!ALLOWED_MIME.includes(mime)) {
      return { success: false, error: "Unsupported image format." }
    }

    const base64 = match[2].replace(/\s+/g, "")
    const bytes = Buffer.from(base64, "base64")
    if (bytes.length === 0) {
      return { success: false, error: "The uploaded image is empty." }
    }
    if (bytes.length > MAX_LOGO_BYTES) {
      return { success: false, error: `Logo is too large (${Math.round(bytes.length / 1024)}KB). Maximum is 400KB.` }
    }

    const cleanDataUrl = `data:${mime};base64,${base64}`

    // ── حفظ الإعدادات (upsert على صف الإعدادات الخاص بالعيادة) ──
    const clinic = await prisma.clinic.findUnique({
      where: { id: clinicId },
      select: { name: true },
    })

    const settings = await prisma.clinicSettings.upsert({
      where: { clinicId },
      update: { logoUrl: cleanDataUrl },
      create: {
        clinicId,
        clinicName: clinic?.name || "Clinic",
        logoUrl: cleanDataUrl,
      },
    })

    await auditLog({
      clinicId,
      userId,
      action: "UPDATE" as any,
      entityType: "CLINIC_SETTINGS",
      entityId: settings.id,
      newValues: { logoUrl: `(uploaded ${mime}, ${Math.round(bytes.length / 1024)}KB)` },
    })
  } catch (error: any) {
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: error.message || "Failed to upload logo." }
  }

  revalidatePath("/settings/clinic-branding")
  revalidatePath("/dashboard")
  return { success: true }
}

// ─── Remove (§24) ────────────────────────────────────

export async function removeClinicLogo(): Promise<ActionResult> {
  try {
    const { clinicId, userId } = await requireRole("SUPER_ADMIN", "ADMIN")

    const settings = await prisma.clinicSettings.findUnique({
      where: { clinicId },
      select: { id: true, logoUrl: true },
    })
    if (!settings || !settings.logoUrl) {
      return { success: true } // مفيش لوجو أصلًا — سلوك idempotent
    }

    await prisma.clinicSettings.update({ where: { clinicId }, data: { logoUrl: null } })

    await auditLog({
      clinicId,
      userId,
      action: "UPDATE" as any,
      entityType: "CLINIC_SETTINGS",
      entityId: settings.id,
      oldValues: { logoUrl: "(previous logo removed)" },
      newValues: { logoUrl: null },
    })
  } catch (error: any) {
    if (error.name === "AuthorizationError") return { success: false, error: error.message }
    console.error(error)
    return { success: false, error: error.message || "Failed to remove logo." }
  }

  revalidatePath("/settings/clinic-branding")
  revalidatePath("/dashboard")
  return { success: true }
}