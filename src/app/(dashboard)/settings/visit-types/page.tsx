// src/app/(dashboard)/settings/visit-types/page.tsx
// ✨ TASK 4 (spec §10/§28): صفحة "Visit Types & Fees" جوه Clinic Settings.
//
// مسار: /settings/visit-types (بنفس اصطلاحات الراوتنج الحالية).
// - دور Clinic Administrator فقط (SUPER_ADMIN/ADMIN — §29).
// - العملة بتتقرأ من إعدادات العيادة (ClinicSettings.currency) — مفيش EGP
//   متصلّد في الكود (§11).
// - الجدول + عمليات الإنشاء/التعديل/الترتيب/التفعيل في مكوّن client واحد.

import { auth } from "@/lib/auth"
import { redirect } from "next/navigation"
import { prisma } from "@/lib/db"
import { PageWrapper } from "@/components/ui/page-wrapper"
import { VisitTypesManager } from "@/components/settings/visit-types-manager"
import { getClinicVisitTypes } from "@/lib/actions/visit-types"

export const dynamic = "force-dynamic"

export default async function VisitTypesSettingsPage() {
  const session = await auth()
  if (!session?.user) redirect("/login")
  // §29: إدارة الأسعار الدائمة للأدمن/السوبر أدمن فقط
  if (!["SUPER_ADMIN", "ADMIN"].includes(session.user.role)) redirect("/dashboard")

  const clinicId = session.user.clinicId
  if (!clinicId) redirect("/dashboard")

  const [result, settings] = await Promise.all([
    getClinicVisitTypes(),
    prisma.clinicSettings.findUnique({
      where: { clinicId },
      select: { currency: true },
    }),
  ])

  const currency = settings?.currency || "EGP"

  return (
    <PageWrapper>
      <VisitTypesManager
        initialTypes={result.success && result.data ? result.data : []}
        currency={currency}
      />
    </PageWrapper>
  )
}