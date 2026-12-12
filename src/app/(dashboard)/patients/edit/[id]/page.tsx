// app/(dashboard)/patients/edit/[id]/page.tsx
// ✨ TASK 2 (§8): صفحة تعديل مريض — gating الميزة + تحميل بيانات المريض
// (scoped بعيادة الجلسة) + القايمة الجاهزة للدكاترة. الطبيب المسؤول هنا
// اختياري: الفاضي = يفضل القديم زي ما هو (نفس سلوك updatePatient).

import { auth } from "@/lib/auth"
import { prisma } from "@/lib/db"
import { redirect, notFound } from "next/navigation"
import Link from "next/link"
import { PageWrapper } from "@/components/ui/page-wrapper"
import { Button } from "@/components/ui/button"
import { clinicHasFeature } from "@/lib/features/entitlements" // ← TASK 2
import { FeatureUnavailable } from "@/components/feature-unavailable" // ← TASK 2
import { PatientForm, type PatientFormDefaults } from "@/components/patients/patient-form"
import type { AgeDobDefaults } from "@/components/patients/age-dob-input" // ✨ TASK 4
import { getEligibleDoctors } from "@/lib/features/doctor-eligibility" // ← TASK 2
import { ArrowLeft } from "lucide-react"

type PageProps = { params: Promise<{ id: string }> }

export default async function EditPatientPage({ params }: PageProps) {
  const session = await auth()
  if (!session?.user) redirect("/login")
  // نفس الأدوار اللي ليها زرار Edit في الجدول (Task 1)
  if (!["SUPER_ADMIN", "ADMIN", "DOCTOR"].includes(session.user.role)) redirect("/dashboard")

  const clinicId = session.user.clinicId
  if (!clinicId) redirect("/dashboard")

  // ✨ TASK 2 (§25): gating — fail-closed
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

  const { id } = await params
  const patient = await prisma.patient.findFirst({
    where: { id, clinicId }, // عزل tenant — مفيش مريض من عيادة تانية
    select: {
      id: true,
      fullName: true,
      phone: true,
      email: true,
      gender: true,
      dateOfBirth: true,
      // ✨ TASK 4 (§7): حقول العمر المرن للتعديل والترقية لدقة أعلى
      birthYear: true,
      ageAtRegistration: true,
      ageRecordedAt: true,
      ageSource: true,
      address: true,
      primaryDoctorId: true, // ← TASK 2
    },
  })
  if (!patient) notFound()

  const doctors = await getEligibleDoctors(clinicId)

  const defaults: PatientFormDefaults = {
    fullName: patient.fullName,
    phone: patient.phone ?? "",
    email: patient.email ?? "",
    gender: patient.gender ?? "",
    dateOfBirth: patient.dateOfBirth ? new Date(patient.dateOfBirth).toISOString().slice(0, 10) : "",
    address: patient.address ?? "",
    primaryDoctorId: patient.primaryDoctorId ?? "",
  }

  // ✨ TASK 4 (§7): قسم العمر المرن يرجع بنفس دقة التخزين — العمر المسجل
  // يظهر في وضع Age، سنة الميلاد في وضع Birth Year، والتاريخ الكامل في وضع DOB.
  const ageDefaults: AgeDobDefaults = {
    mode:
      patient.ageSource === "EXACT_DOB" ? "FULL_DOB"
      : patient.ageSource === "BIRTH_YEAR" ? "BIRTH_YEAR"
      : patient.ageSource === "AGE_ONLY" ? "AGE"
      : patient.dateOfBirth ? "FULL_DOB"
      : undefined,
    ageYears: patient.ageAtRegistration ?? undefined,
    birthYear: patient.birthYear ?? undefined,
    dobYear: patient.dateOfBirth ? patient.dateOfBirth.getFullYear() : undefined,
    dobMonth: patient.dateOfBirth ? patient.dateOfBirth.getMonth() + 1 : undefined,
    dobDay: patient.dateOfBirth ? patient.dateOfBirth.getDate() : undefined,
  }

  return (
    <PageWrapper>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Edit Patient</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Leaving the responsible doctor empty keeps the current one unchanged.
          </p>
        </div>
        <Link href={`/patients/${patient.id}`}>
          <Button variant="outline" className="rounded-xl gap-2">
            <ArrowLeft className="h-4 w-4" /> Back to Profile
          </Button>
        </Link>
      </div>

      <div className="mt-6">
        <PatientForm mode="edit" patientId={patient.id} doctors={doctors} defaults={defaults} ageDefaults={ageDefaults} />
      </div>
    </PageWrapper>
  )
}