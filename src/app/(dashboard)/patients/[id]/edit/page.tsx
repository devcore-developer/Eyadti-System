// app/(dashboard)/patients/[id]/edit/page.tsx
// ✨ FIX: المسار القديم /patients/[id]/edit كان بيتمرر كائن المريض كامل لـ
// PatientForm بواجهة قديمة (prop اسمه patient) مالهاش وجود في نسخة الفورم
// الحالية (mode/patientId/doctors/defaults/ageDefaults) — فكان بيكسر الكومبايل.
//
// الواجهة الرسمية لتعديل المريض دلوقتي هي /patients/edit/[id] (Task 2/4) اللي
// بتبني defaults و ageDefaults بنفس دقة التخزين. المسار القديم ده بيفضل شغال
// للينكات القديمة بس بينقل عليه فورًا — منطق واحد بيتصان مرة واحدة.

import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { hasPermission } from "@/lib/permissions/patients"

type PageProps = { params: Promise<{ patientId: string }> }

export default async function EditPatientPage({ params }: PageProps) {
  const session = await auth()
  if (!session?.user) redirect("/login")
  if (!hasPermission(session.user.role, "patient:edit")) redirect("/patients")

  const { patientId } = await params
  redirect(`/patients/edit/${patientId}`)
}