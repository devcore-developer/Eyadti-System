// src/app/(dashboard)/super-admin/clinics/[id]/features/page.tsx
// ✨ NEW (Task 2 Part 4): صفحة إدارة ميزات عيادة واحدة (§12).
// Server component: auth (SUPER_ADMIN) + تحميل الـ matrix من محرك الاستحقاق
// نفسه + قائمة حسابات الأدمن (لقسم قدرة الطبيب) وتمريرها للـ client.
// المصدر الوحيد للحقيقة: getClinicFeatureMatrix — نفس الدالة اللي بيستخدمها
// الحراس في السيرفر، فالواجهة بتعرض القرار الفعلي النهائي مش تقدير.

import { auth } from "@/lib/auth"
import { redirect, notFound } from "next/navigation"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { prisma } from "@/lib/db"
import { getClinicFeatureMatrix } from "@/lib/features/entitlements"
import { ClinicFeaturesClient } from "@/components/super-admin/clinic-features-client"

export default async function ClinicFeaturesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const session = await auth()
  if (!session?.user || session.user.role !== "SUPER_ADMIN") redirect("/dashboard")

  const [clinic, matrix, adminDoctors] = await Promise.all([
    prisma.clinic.findUnique({
      where: { id },
      select: { id: true, name: true, nameAr: true },
    }),
    getClinicFeatureMatrix(id),
    // قسم «أدمن بقدرة طبيب»: حسابات ADMIN بتاعة العيادة دي بس (tenant isolation)
    prisma.user.findMany({
      where: { clinicId: id, role: "ADMIN" },
      select: { id: true, name: true, email: true, status: true, isDoctor: true },
      orderBy: { name: "asc" },
    }),
  ])

  if (!clinic) return notFound()

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-[1200px] mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Link
          href={`/super-admin/clinics/${id}`}
          className="p-2 rounded-md hover:bg-muted transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h2 className="text-3xl font-bold tracking-tight">
            {clinic.name}
            {clinic.nameAr ? <span className="text-xl font-semibold text-muted-foreground" dir="rtl"> — {clinic.nameAr}</span> : null}
          </h2>
          <p className="text-muted-foreground mt-1 text-sm">
            Feature management — plan defaults, explicit overrides and the final effective decision in one matrix.
          </p>
        </div>
      </div>

      <ClinicFeaturesClient
        clinicId={id}
        clinicName={clinic.name}
        matrix={matrix}
        adminDoctors={adminDoctors}
      />
    </div>
  )
}