// src/app/(dashboard)/settings/clinic-branding/page.tsx
// ✨ TASK 4 (spec §24/§28): قسم "Clinic Branding" جوه Clinic Settings.
//
// مسار: /settings/clinic-branding
// - Clinic Administrator فقط (SUPER_ADMIN/ADMIN — §29).
// - رفع/استبدال/حذف اللوجو + معاينة حية + شكل الهيدر كما سيظهر على الوصفة.
// - استخدام أعمدة ClinicSettings الموجودة أصلًا (logoUrl, address, phone…)
//   — مفيش نموذج جديد ولا بنية رفع جديدة (§24).

import { auth } from "@/lib/auth"
import { redirect } from "next/navigation"
import { prisma } from "@/lib/db"
import { PageWrapper } from "@/components/ui/page-wrapper"
import { ClinicLogoUpload } from "@/components/settings/clinic-logo-upload"
import { ClinicRxHeader } from "@/components/prescriptions/clinic-rx-header"

export const dynamic = "force-dynamic"

export default async function ClinicBrandingSettingsPage() {
  const session = await auth()
  if (!session?.user) redirect("/login")
  if (!["SUPER_ADMIN", "ADMIN"].includes(session.user.role)) redirect("/dashboard")

  const clinicId = session.user.clinicId
  if (!clinicId) redirect("/dashboard")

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
    },
  })

  const clinicName = settings?.clinicName || "Clinic"

  return (
    <PageWrapper>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Clinic Branding</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Your logo and identity details — used across the dashboard and printed prescriptions.
          </p>
        </div>

        <ClinicLogoUpload clinicName={clinicName} initialLogoUrl={settings?.logoUrl || null} />

        {/* معاينة حية لشكل هيدر الوصفة الطبية */}
        <div className="rounded-xl border border-gray-200/70 dark:border-white/[0.06] p-6 space-y-4">
          <h2 className="text-lg font-bold text-foreground">Prescription Header Preview</h2>
          <p className="text-sm text-muted-foreground">
            This is how the prescription header will look with your current branding (address and phone come from Clinic Settings).
          </p>
          <div className="rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-white p-5">
            <ClinicRxHeader
              clinicName={clinicName}
              logoUrl={settings?.logoUrl || null}
              address={settings?.address || null}
              phone={settings?.phone || null}
              email={settings?.email || null}
              website={settings?.website || null}
              taxNumber={settings?.taxNumber || null}
            />
            <p className="text-xs text-gray-400">— prescription content follows the existing layout —</p>
          </div>
        </div>
      </div>
    </PageWrapper>
  )
}