// components/feature-gate.tsx
// ✨ TASK 2 (§25): حارس الصفحات الموحّد — **سطرين في أي صفحة عيادة** بدل
// نسخ كتلة gating يدوية في كل ملف. Server component (بيستدعي auth و
// clinicHasFeature) — متستخدمش منه داخل client components.
//
// الاستخدام في أول أي صفحة عيادة (بعد فحص auth والدور بتاع الصفحة):
//
//   import { clinicFeatureGate } from "@/components/feature-gate"
//
//   export default async function AnyClinicPage() {
//     const session = await auth()
//     if (!session?.user) redirect("/login")
//     // ... فحص الدور الحالي زي ما هو ...
//
//     const gate = await clinicFeatureGate("PATIENTS") // ✨ سطرين بس
//     if (gate) return gate
//
//     // ... باقي الصفحة زي ما هي ...
//   }
//
// السلوك:
//   - مفيش سياق عيادة (سوبر أدمن) → redirect("/dashboard") — صفحات العيادة مش له.
//   - الميزة فعالة → بيرجّع null والصفحة تكمل عادي.
//   - الميزة مطفية أو حصل أي فشل في حساب الحالة → بيرجّع <FeatureUnavailable/>
//     (fail-closed: الأمان الافتراضي مقفول).

import { redirect } from "next/navigation"
import type { ReactNode } from "react"
import { auth } from "@/lib/auth"
import { clinicHasFeature } from "@/lib/features/entitlements"
import { FeatureUnavailable } from "@/components/feature-unavailable"

export async function clinicFeatureGate(featureKey: string): Promise<ReactNode | null> {
  const session = await auth()
  const clinicId = session?.user?.clinicId
  if (!clinicId) redirect("/dashboard")

  let enabled = false
  try {
    enabled = await clinicHasFeature(clinicId, featureKey)
  } catch {
    enabled = false
  }

  if (enabled) return null
  return <FeatureUnavailable featureKey={featureKey} />
}