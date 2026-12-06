import { getClinicsOverview } from "@/lib/actions/clinic-provisioning"
import { auth } from "@/lib/auth"
import { redirect } from "next/navigation"
import { ClinicsManagementClient } from "./clinics-client"
import { DownloadPdfButton } from "@/components/super-admin/download-pdf-button"

export default async function ClinicsManagementPage() {
  const session = await auth()
  
  if (!session?.user || session.user.role !== "SUPER_ADMIN") redirect("/dashboard")

  // ✨ TASK 2: overview موحّد (إحصائيات + عيادات بأعداد الدكاترة والريسبشن)
  const overview = await getClinicsOverview()

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-[1600px] mx-auto">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Clinics Management</h2>
          <p className="text-muted-foreground mt-1">Monitor and manage all registered clinics.</p>
        </div>
        
        {/* ✅ زرار التصدير وعدد العيادات في نفس السطر */}
        <div className="flex items-center gap-3">
          <div className="text-sm text-muted-foreground bg-muted/50 px-4 py-2 rounded-lg border">
            Total: <span className="font-semibold text-foreground">{overview?.stats.total ?? 0}</span> Clinics
          </div>
          
          {/* ✅ زرار الـ PDF الجديد */}
          <DownloadPdfButton />
        </div>
      </div>

      {overview ? (
        <ClinicsManagementClient
          stats={overview.stats}
          clinics={overview.clinics}
        />
      ) : (
        <p className="text-sm text-muted-foreground">Failed to load clinics. Please try again.</p>
      )}
    </div>
  )
}