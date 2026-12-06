// app/(dashboard)/super-admin/clinics/new/page.tsx
// ✨ NEW (Task 2): صفحة معالج إنشاء عيادة كاملة من السوبر أدمن.
// بتجهّز الخطط المفعّلة الحقيقية من الداتابيز وتمررها للمعالج —
// من غير أي خطة hard-coded.

import { getAllPlans } from "@/lib/actions/super-admin"
import { auth } from "@/lib/auth"
import { redirect } from "next/navigation"
import Link from "next/link"
import { ClinicWizard } from "@/components/super-admin/clinic-wizard"
import { ArrowLeft } from "lucide-react"

export default async function NewClinicPage() {
  const session = await auth()
  if (!session?.user || session.user.role !== "SUPER_ADMIN") redirect("/dashboard")

  // الخطط المفعّلة من نفس نظام الاشتراكات الموجود (getAllPlans الحالية)
  const plans = await getAllPlans()

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-[1100px] mx-auto">
      <div className="flex items-center gap-3">
        <Link
          href="/super-admin/clinics"
          className="p-2 rounded-md hover:bg-muted transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Create New Clinic</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            Provision a complete clinic: information, plan, staff accounts and basic settings.
          </p>
        </div>
      </div>

      <ClinicWizard
        plans={plans.map((p: { id: string; name: string; slug: string; monthlyPrice: number }) => ({
          id: p.id,
          name: p.name,
          slug: p.slug,
          monthlyPrice: p.monthlyPrice,
        }))}
      />
    </div>
  )
}