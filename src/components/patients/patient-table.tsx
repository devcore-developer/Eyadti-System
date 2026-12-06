// components/patients/patient-table.tsx
"use client"

import Link from "next/link"
import { PatientDeleteButton, PatientRestoreButton } from "./patient-delete-button"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { EmptyState } from "@/components/shared/empty-state"
import { MobileCard, MobileCardItem } from "@/components/ui/mobile-card"
import { useMediaQuery } from "@/hooks/use-media-query"
import { Users, Phone, Mail, Calendar, ArrowRight, Archive } from "lucide-react"
import { Button } from "@/components/ui/button"

type PatientRow = {
  id: string
  fullName: string
  email: string | null
  phone: string | null
  dateOfBirth: Date | string | null
  gender: string | null
  createdAt: Date | string
  archivedAt?: Date | string | null
}

type Props = {
  patients: PatientRow[]
  role: string
  status?: string
  currentPage: number
  totalPages: number
  searchParams: Record<string, string>
}

function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "—"
  try {
    const d = new Date(date)
    if (isNaN(d.getTime())) return "—"
    return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(d)
  } catch { return "—" }
}

function genderLabel(g: string | null): string {
  if (!g) return "—"
  return g === "MALE" ? "Male" : g === "FEMALE" ? "Female" : "Other"
}

function buildPageUrl(page: number, searchParams: Record<string, string>): string {
  const params = new URLSearchParams(searchParams)
  params.set("page", String(page))
  return `/patients?${params.toString()}`
}

export function PatientTable({ patients, role, status = "active", currentPage, totalPages, searchParams }: Props) {
  const isDesktop = useMediaQuery("(min-width: 768px)")
  const isArchivedView = status === "archived"
  const canManage = role === "SUPER_ADMIN" || role === "ADMIN"

  if (patients.length === 0) {
    return (
      <EmptyState 
        icon={isArchivedView ? Archive : Users} 
        title={isArchivedView ? "No archived patients" : "No patients found"} 
        description={isArchivedView 
          ? "Archived patients will appear here. Their medical and financial history stays fully intact." 
          : "Try adjusting your search or add a new patient to get started."} 
        actionLabel={isArchivedView ? undefined : "Add Patient"}
        onAction={isArchivedView ? undefined : () => window.location.href = "/patients/new"}
      />
    )
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // ✨ MOBILE VIEW: Stacked Cards
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  if (!isDesktop) {
    return (
      <div className="space-y-3 animate-fade">
        {patients.map((patient) => (
          <MobileCard key={patient.id}>
            <div className="flex items-center gap-3 mb-3">
              <Avatar className="h-10 w-10 border border-[#5BC0BE]/20 shadow-sm">
                <AvatarFallback className="bg-[#5BC0BE]/10 text-[#5BC0BE] text-xs font-semibold">
                  {patient.fullName.split(' ').map(n => n[0]).join('')}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-foreground truncate">
                  {patient.fullName}
                  {isArchivedView && (
                    <span className="ml-2 inline-flex items-center rounded-full border border-gray-400/30 bg-gray-500/10 px-2 py-0.5 text-[10px] font-semibold text-gray-500 align-middle">
                      Archived
                    </span>
                  )}
                </p>
                <p className="text-xs text-muted-foreground">{genderLabel(patient.gender)} • {formatDate(patient.dateOfBirth)}</p>
              </div>
            </div>

            <div className="border-t border-border pt-2 space-y-1">
              <MobileCardItem label={<><Phone className="h-3 w-3 mr-1.5 inline" /> Phone</>} value={patient.phone || "—"} />
              <MobileCardItem label={<><Mail className="h-3 w-3 mr-1.5 inline" /> Email</>} value={patient.email || "—"} />
            </div>

            <div className="mt-3 flex items-center gap-2 border-t border-border pt-3">
              <Link href={`/patients/${patient.id}`} className="flex-1">
                <Button variant="outline" size="sm" className="w-full rounded-xl h-9 text-xs font-semibold">
                  View Profile
                </Button>
              </Link>
              {!isArchivedView && (role === "SUPER_ADMIN" || role === "ADMIN" || role === "DOCTOR") && (
                <Link href={`/patients/edit/${patient.id}`} className="flex-1">
                  <Button variant="ghost" size="sm" className="w-full rounded-xl h-9 text-xs font-semibold">
                    Edit
                  </Button>
                </Link>
              )}
              {canManage && (
                isArchivedView ? (
                  <PatientRestoreButton patientId={patient.id} />
                ) : (
                  <PatientDeleteButton patientId={patient.id} />
                )
              )}
            </div>
          </MobileCard>
        ))}

        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-4">
            <p className="text-sm text-muted-foreground">Page <span className="font-semibold text-foreground">{currentPage}</span> of {totalPages}</p>
            <div className="flex gap-2">
              {currentPage > 1 && (
                <Link href={buildPageUrl(currentPage - 1, searchParams)}>
                  <Button variant="outline" size="sm" className="rounded-xl">Previous</Button>
                </Link>
              )}
              {currentPage < totalPages && (
                <Link href={buildPageUrl(currentPage + 1, searchParams)}>
                  <Button size="sm" className="rounded-xl">Next</Button>
                </Link>
              )}
            </div>
          </div>
        )}
      </div>
    )
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // ✨ DESKTOP VIEW: Premium Table
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  return (
    <div className="premium-card overflow-hidden animate-fade">
      <div className="overflow-x-auto">
        <table className="min-w-full">
          <thead className="premium-table-header">
            <tr className="border-b border-border">
              {["Patient", "Phone", "Email", "Date of Birth", "Gender"].map((h) => (
                <th key={h} className="px-6 py-4 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  {h}
                </th>
              ))}
              <th className="px-6 py-4 text-right text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {patients.map((patient) => (
              <tr key={patient.id} className="premium-table-row border-b border-border/50 last:border-0 cursor-pointer group">
                <td className="whitespace-nowrap px-6 py-4">
                  <div className="flex items-center gap-3">
                    <Avatar className="h-9 w-9 border border-[#5BC0BE]/20 shadow-sm">
                      <AvatarFallback className="bg-[#5BC0BE]/10 text-[#5BC0BE] text-xs font-semibold">
                        {patient.fullName.split(' ').map(n => n[0]).join('')}
                      </AvatarFallback>
                    </Avatar>
                    <Link href={`/patients/${patient.id}`} className="text-sm font-semibold text-foreground hover:text-[#6B9CFF] transition-colors">
                      {patient.fullName}
                    </Link>
                    {isArchivedView && (
                      <span className="inline-flex items-center rounded-full border border-gray-400/30 bg-gray-500/10 px-2 py-0.5 text-[10px] font-semibold text-gray-500">
                        Archived
                      </span>
                    )}
                  </div>
                </td>
                <td className="whitespace-nowrap px-6 py-4 text-sm text-muted-foreground">{patient.phone || "—"}</td>
                <td className="whitespace-nowrap px-6 py-4 text-sm text-muted-foreground">{patient.email || "—"}</td>
                <td className="whitespace-nowrap px-6 py-4 text-sm text-muted-foreground">{formatDate(patient.dateOfBirth)}</td>
                <td className="whitespace-nowrap px-6 py-4 text-sm text-muted-foreground">{genderLabel(patient.gender)}</td>
                <td className="whitespace-nowrap px-6 py-4 text-right text-sm">
                  <div className="flex items-center justify-end gap-3 opacity-70 group-hover:opacity-100 transition-opacity">
                    <Link href={`/patients/${patient.id}`} className="text-xs font-semibold text-[#6B9CFF] hover:underline">View</Link>
                    {!isArchivedView && (role === "SUPER_ADMIN" || role === "ADMIN" || role === "DOCTOR") && (
                      <Link href={`/patients/edit/${patient.id}`} className="text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors">Edit</Link>
                    )}
                    {canManage && (
                      isArchivedView ? (
                        <PatientRestoreButton patientId={patient.id} />
                      ) : (
                        <PatientDeleteButton patientId={patient.id} />
                      )
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-border px-6 py-4 bg-muted/20">
          <p className="text-sm text-muted-foreground">Page <span className="font-semibold text-foreground">{currentPage}</span> of {totalPages}</p>
          <div className="flex gap-2">
            {currentPage > 1 && (
              <Link href={buildPageUrl(currentPage - 1, searchParams)}>
                <Button variant="outline" size="sm" className="rounded-xl">Previous</Button>
              </Link>
            )}
            {currentPage < totalPages && (
              <Link href={buildPageUrl(currentPage + 1, searchParams)}>
                <Button size="sm" className="rounded-xl">Next</Button>
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  )
}