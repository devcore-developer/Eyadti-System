import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { getAllPlans } from "@/lib/actions/super-admin"
import { getOnboardingImportData } from "@/lib/actions/onboarding"
import { ClinicWizard, type ClinicWizardOnboardingImport } from "@/components/super-admin/clinic-wizard"

// src/app/(dashboard)/super-admin/clinics/new/page.tsx
//
// ✨ Smart Clinic Setup: same Create Clinic page, now able to open PRE-FILLED
// from a doctor's onboarding submission via /super-admin/clinics/new?onboarding=<requestId>.
// The import payload is loaded server-side by a read-only SUPER_ADMIN action
// (getOnboardingImportData) — it never trusts the URL beyond the request id, and
// the actual mapping is re-derived server-side at creation time.

export const dynamic = "force-dynamic"

export default async function NewClinicPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const session = await auth()
  if (!session?.user || session.user.role !== "SUPER_ADMIN") redirect("/dashboard")

  const search = await searchParams
  const onboardingParam = typeof search?.onboarding === "string" ? search.onboarding : ""

  const [plans, importData] = await Promise.all([
    getAllPlans(),
    onboardingParam ? getOnboardingImportData(onboardingParam) : Promise.resolve(null),
  ])

  const onboardingImport: ClinicWizardOnboardingImport | null =
    importData && importData.success && importData.data
      ? {
          requestId: importData.data.request.id,
          doctorName: importData.data.request.doctorName,
          preview: importData.data.preview,
        }
      : null

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-[1600px] mx-auto">
      <div className="space-y-1">
        <h2 className="text-2xl font-bold tracking-tight">
          {onboardingImport ? `Setup Clinic — Dr. ${onboardingImport.doctorName}` : "Create New Clinic"}
        </h2>
        <p className="text-sm text-muted-foreground">
          {onboardingImport
            ? "The onboarding submission is pre-filled below — review, complete the missing mandatory fields and confirm. Nothing is created until the final step."
            : "Nine guided steps — every account is created with an initial password you set, in one safe transaction."}
        </p>
      </div>
      <ClinicWizard plans={plans} onboardingImport={onboardingImport} />
    </div>
  )
}