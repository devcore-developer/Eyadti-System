// src/lib/features/feature-check.ts
// TASK 3 hotfix — واجهة ثابتة (façade) فوق محرك استحقاق الميزات.
//
// سبب وجودها: ملف entitlements في المشروع يتغير بين الإصدارات — بعض النسخ
// تصدّر assertClinicFeature(clinicId, featureKey) (بترمي بنفسها)، وبعضها
// يصدّر clinicHasFeature(clinicId, featureKey) أو hasClinicFeature(featureKey)
// (session-scoped). الواجهة دي بتترجم مع أي شكل من الأشكال التلاتة،
// وبتفشل مقفولة (fail-closed) لو مفيش أداة فحص متاحة — الأمن الافتراضي مقفول.
//
// الاستخدام في الأكشنز (زي ما كان بالظبط):
//   await assertClinicFeature(clinicId, "PATIENTS")

import * as entitlements from "@/lib/features/entitlements"
import { AuthorizationError } from "@/lib/permissions"

type FeatureCheckers = {
  assertClinicFeature?: (clinicId: string, featureKey: string) => Promise<void>
  clinicHasFeature?: (clinicId: string, featureKey: string) => Promise<boolean>
  hasClinicFeature?: (featureKey: string) => Promise<boolean>
}

// الـ cast عبر unknown عشان التعريف يتجمّع مع أي إصدار من entitlements
// (بدل خطأ TS2724 "has no exported member" وقت الترجمة)
const api = entitlements as unknown as FeatureCheckers

const FEATURE_DENIED = "This feature is not enabled for your clinic. Contact your clinic administrator."

/**
 * حارس الميزة (spec §20 الطبقة 3): بيرمي AuthorizationError لو ميزة العيادة مقفولة.
 * التوقيع ثابت (clinicId, featureKey) بغض النظر عن شكل المحرك الحقيقي.
 */
export async function assertClinicFeature(clinicId: string, featureKey: string): Promise<void> {
  // 1) نسخة بترمي بنفسها
  if (typeof api.assertClinicFeature === "function") {
    return api.assertClinicFeature(clinicId, featureKey)
  }
  // 2) فحص على مستوى العيادة بيرجّع boolean
  if (typeof api.clinicHasFeature === "function") {
    if (!(await api.clinicHasFeature(clinicId, featureKey))) {
      throw new AuthorizationError(FEATURE_DENIED)
    }
    return
  }
  // 3) فحص session-scoped (بيستخدم جلسة المستخدم الحالي)
  if (typeof api.hasClinicFeature === "function") {
    if (!(await api.hasClinicFeature(featureKey))) {
      throw new AuthorizationError(FEATURE_DENIED)
    }
    return
  }
  // 4) مفيش أداة فحص → fail-closed
  throw new AuthorizationError("Feature entitlement engine unavailable — action blocked (fail-closed).")
}