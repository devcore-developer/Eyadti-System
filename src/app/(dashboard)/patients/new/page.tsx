// app/(dashboard)/patients/new/page.tsx
// ✨ TASK 2 (§25): صفحة إنشاء مريض — gating الميزة أولًا، وبعدين الفورم
// المحدّث (بالطبيب المسؤول الإجباري §7). الدكاترة بيتجابوا server-side
// من getEligibleDoctors (نفس قايمة §5) وبيتبعتوا للفورم جاهزين.

import { auth } from "@/lib/auth"
import { redirect } from "next/navigation"
import Link from "next/link"
import { PageWrapper } from "@/components/ui/page-wrapper"
import { Button } from "@/components/ui/button"
import { clinicHasFeature } from "@/lib/features/entitlements" // ← TASK 2
import { FeatureUnavailable } from "@/components/feature-unavailable" // ← TASK 2
import { PatientForm } from "@/components/patients/patient-form"
import { getEligibleDoctors } from "@/lib/features/doctor-eligibility" // ← TASK 2
import { ArrowLeft } from "lucide-react"

export default async function NewPatientPage() {
  const session = await auth()
  if (!session?.user) redirect("/login")
  // نفس قاعدة زرار Add Patient في صفحة القايمة (Task 1) — الدكتور بينشئ من تدفقات الزيارات
  if (!["SUPER_ADMIN", "ADMIN", "RECEPTIONIST"].includes(session.user.role)) redirect("/dashboard")

  const clinicId = session.user.clinicId
  if (!clinicId) redirect("/dashboard")

  // ✨ TASK 2 (§25): gating — fail-closed (أي فشل = مقفول)
  let patientsEnabled = false
  try {
    patientsEnabled = await clinicHasFeature(clinicId, "PATIENTS")
  } catch {
    patientsEnabled = false
  }
  if (!patientsEnabled) {
    return (
      <PageWrapper>
        <FeatureUnavailable featureKey="PATIENTS" />
      </PageWrapper>
    )
  }

  const doctors = await getEligibleDoctors(clinicId)

  return (
    <PageWrapper>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Add Patient</h1>
          <p className="text-sm text-muted-foreground mt-1">
            A responsible doctor is required — it drives follow-ups and eligibility lists.
          </p>
        </div>
        <Link href="/patients">
          <Button variant="outline" className="rounded-xl gap-2">
            <ArrowLeft className="h-4 w-4" /> Back
          </Button>
        </Link>
      </div>

      <div className="mt-6">
        <PatientForm mode="create" doctors={doctors} />
      </div>
    </PageWrapper>
  )
}