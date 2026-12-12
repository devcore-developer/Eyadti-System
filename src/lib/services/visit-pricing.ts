// src/lib/services/visit-pricing.ts
// ✨ TASK 4 (spec §14-§18): المصدر الوحيد لحساب سعر الزيارته سيرفر سايد.
//
// القواعد الصارمة:
//   1. مفيش ثقة بأسعار من العميل — السعر الافتراضي بيتقرأ من الداتابيز دايمًا.
//   2. الـ visitTypeId لازم يكون تابع لنفس العيادة (tenant isolation §30).
//   3. لازم يكون نشط (INACTIVE مرفوض للحجوزات الجديدة — §22).
//   4. التعديل على السعر (override) مسموح للمايسترة العادية بس بيتسجل بالكامل:
//      السعر الأصلي + النهائي + المستخدم + الوقت + السبب الاختياري (§17).
//   5. مفيش أسعار سالبة (§18).
//
// الـ snapshot بيتخزن على الموعد (Appointment) وبيتسحب على الزيارة (Visit)
// لضمان إن الفاتورة تستخدم السعر النهائي الفعلي مهما تغير بعدها (§19/§32).

// ملاحظة: الـ db handle ده بيستقبل prisma أو tx جوه transaction — نفس النمط
// المعتمد في createPaymentRecord(tx: any) في payment-workflow.ts.

export type VisitPriceSnapshotInput = {
  visitTypeId: string
  /** السعر اللي المستخدم عدّله (اختياري — لو مبعتش يبقى الافتراضي من الكتالوج) */
  priceOverride?: number | string | null
  priceOverrideReason?: string | null
  overriddenById?: string | null
  overriddenByName?: string | null
}

export type VisitPriceSnapshot = {
  visitTypeId: string
  visitTypeName: string
  basePrice: number
  finalPrice: number
  priceOverridden: boolean
  priceOverrideReason: string | null
  priceOverriddenById: string | null
  priceOverriddenByName: string | null
  priceOverriddenAt: Date | null
}

export type VisitPriceResolution = {
  ok: boolean
  /** رسالة الخطأ عند الفشل — مستخدمة بعد فحص ok فقط */
  error?: string
  /** الـ snapshot عند النجاح — مستخدم بعد فحص ok && snapshot فقط */
  snapshot?: VisitPriceSnapshot
}

function toNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null
  const n = typeof value === "number" ? value : Number(String(value).trim())
  return Number.isFinite(n) ? n : null
}

/**
 * يحل سعر الزيارة من كتالوج العيادة (سيرفر سايد) — مع أو بدون override.
 * يستخدم مع prisma العادي أو جوه prisma.$transaction عبر tx.
 */
export async function resolveVisitPrice(
  db: any,
  clinicId: string,
  input: VisitPriceSnapshotInput
): Promise<VisitPriceResolution> {
  const visitTypeId = String(input.visitTypeId || "").trim()
  if (!visitTypeId) return { ok: false, error: "Visit type is required." }

  // 1) نوع الزيارة لازم يكون من نفس العيادة + نشط (§18/§22/§30)
  const visitType = await db.clinicVisitType.findFirst({
    where: { id: visitTypeId, clinicId },
    select: { id: true, name: true, nameAr: true, defaultPrice: true, isActive: true },
  })

  if (!visitType) {
    return { ok: false, error: "Visit type not found for this clinic." }
  }
  if (!visitType.isActive) {
    return { ok: false, error: "This visit type is inactive and cannot be selected for new visits." }
  }

  const basePrice = Number(visitType.defaultPrice)
  if (!Number.isFinite(basePrice) || basePrice < 0) {
    return { ok: false, error: "Configured visit type price is invalid." }
  }

  // 2) السعر النهائي: الافتراضي أو override متحقق من سيرفر (§16/§18)
  const overrideNum = toNumber(input.priceOverride)
  if (overrideNum !== null && overrideNum < 0) {
    return { ok: false, error: "Visit price cannot be negative." }
  }

  const finalPrice = overrideNum !== null ? overrideNum : basePrice
  const priceOverridden = overrideNum !== null && overrideNum !== basePrice

  return {
    ok: true,
    snapshot: {
      visitTypeId: visitType.id,
      visitTypeName: visitType.name,
      basePrice,
      finalPrice,
      priceOverridden,
      priceOverrideReason: priceOverridden ? (input.priceOverrideReason || null) : null,
      priceOverriddenById: priceOverridden ? (input.overriddenById || null) : null,
      priceOverriddenByName: priceOverridden ? (input.overriddenByName || null) : null,
      priceOverriddenAt: priceOverridden ? new Date() : null,
    },
  }
}

/** حقول الـ snapshot الجاهزة للـ prisma create/update على Appointment أو Visit. */
export function priceSnapshotFields(snapshot: VisitPriceSnapshot) {
  return {
    visitTypeId: snapshot.visitTypeId,
    visitTypeName: snapshot.visitTypeName,
    basePrice: snapshot.basePrice,
    finalPrice: snapshot.finalPrice,
    priceOverridden: snapshot.priceOverridden,
    priceOverrideReason: snapshot.priceOverrideReason,
    priceOverriddenById: snapshot.priceOverriddenById,
    priceOverriddenByName: snapshot.priceOverriddenByName,
    priceOverriddenAt: snapshot.priceOverriddenAt,
  }
}