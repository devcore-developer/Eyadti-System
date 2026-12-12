// app/(dashboard)/patients/page.tsx
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/db"
import { redirect } from "next/navigation"
import { requireReceptionistPagePermission } from "@/lib/permissions/user-permissions" // ── TASK 3 ──
import Link from "next/link"
import { PatientTable } from "@/components/patients/patient-table"
import { PatientSearch } from "@/components/patients/patient-search"
import { PatientHeader } from "@/components/patients/patient-header"
import { PatientKPIs } from "@/components/patients/patient-kpi"
import { PatientFilters } from "@/components/patients/patient-filters"
import { UserPlus } from "lucide-react"
import { Suspense } from "react"
import { PageWrapper } from "@/components/ui/page-wrapper"
import { TableSkeleton } from "@/components/ui/premium-skeletons"
import { Button } from "@/components/ui/button"

const PAGE_SIZE = 20

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>

export default async function PatientsPage({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  const session = await auth()
  if (!session?.user) redirect("/login")
  if (!["SUPER_ADMIN", "ADMIN", "DOCTOR", "RECEPTIONIST"].includes(session.user.role)) redirect("/dashboard")
  await requireReceptionistPagePermission("patients.view") // ── TASK 3 (spec §21) ──

  const params = await searchParams
  const page = Math.max(1, Number(params.page) || 1)
  const search = typeof params.search === "string" ? params.search.trim() : ""
  const gender = typeof params.gender === "string" ? params.gender.trim() : ""
  const sort = typeof params.sort === "string" ? params.sort.trim() : "desc"

  // ── Base WHERE clause ──────────────────────────────
  const baseWhere: any = {
    clinicId: session.user.clinicId,
    ...(search && {
      OR: [
        { fullName: { contains: search, mode: "insensitive" as const } },
        { email: { contains: search, mode: "insensitive" as const } },
        { phone: { contains: search, mode: "insensitive" as const } },
      ],
    }),
    ...(gender && { gender: gender as "MALE" | "FEMALE" | "OTHER" }),
  }

  // ── DOCTOR: Only see patients they have interacted with ──
  let where = baseWhere
  if (session.user.role === "DOCTOR") {
    // Get patient IDs that have visits OR appointments with this doctor
    const doctorPatients = await prisma.patient.findMany({
      where: {
        clinicId: session.user.clinicId,
        OR: [
          {
            visits: {
              some: {
                doctorId: session.user.id,
              },
            },
          },
          {
            appointments: {
              some: {
                doctorId: session.user.id,
              },
            },
          },
        ],
        // Also apply search filter at this level
        ...(search && {
          OR: [
            { fullName: { contains: search, mode: "insensitive" as const } },
            { email: { contains: search, mode: "insensitive" as const } },
            { phone: { contains: search, mode: "insensitive" as const } },
          ],
        }),
        ...(gender && { gender: gender as "MALE" | "FEMALE" | "OTHER" }),
      },
      select: { id: true },
    })

    const patientIds = doctorPatients.map((p) => p.id)
    where = {
      id: { in: patientIds },
      clinicId: session.user.clinicId,
    }
  }

  const orderBy = sort === "asc" ? { createdAt: "asc" as const } : { createdAt: "desc" as const }

  const [patients, total] = await Promise.all([
    prisma.patient.findMany({
      where,
      orderBy,
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        dateOfBirth: true,
        gender: true,
        createdAt: true,
      },
    }),
    prisma.patient.count({ where }),
  ])

  const totalPages = Math.ceil(total / PAGE_SIZE)
  
  // ── Create button: Not for DOCTOR ──
  const showCreate = session.user.role === "SUPER_ADMIN" || session.user.role === "ADMIN" || session.user.role === "RECEPTIONIST"
  
  const serializableParams: Record<string, string> = {}
  if (search) serializableParams.search = search
  if (gender) serializableParams.gender = gender
  if (sort && sort !== "desc") serializableParams.sort = sort
  if (page > 1) serializableParams.page = String(page)

  return (
    <PageWrapper>
      <PatientHeader totalPatients={total} />
      <PatientKPIs totalPatients={total} />

      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Suspense fallback={<div className="h-10 w-full bg-muted/50 rounded-xl animate-pulse" />}>
            <PatientSearch />
          </Suspense>
          {showCreate && (
            <Link href="/patients/new" className="shrink-0">
              <Button className="gap-2 rounded-xl h-10 shadow-[0_4px_12px_rgba(107,156,255,0.20)] hover:-translate-y-0.5 hover:shadow-xl transition-all duration-200">
                <UserPlus className="h-4 w-4" /> 
                <span className="hidden md:inline">Add Patient</span>
              </Button>
            </Link>
          )}
        </div>
        <div className="flex items-center">
          <PatientFilters />
        </div>
      </div>

      <Suspense fallback={<TableSkeleton rows={5} />}>
        <PatientTable
          patients={patients}
          role={session.user.role}
          currentPage={page}
          totalPages={totalPages}
          searchParams={serializableParams}
        />
      </Suspense>
    </PageWrapper>
  )
}