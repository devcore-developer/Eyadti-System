"use client"

import { ChangeEvent, useState, useMemo } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { 
  Search, ChevronLeft, ChevronRight, Eye, ShieldCheck, MoreHorizontal,
  Building2, Ban, CheckCircle2, Archive, UserPlus, Power, PowerOff,
  Pencil, Users, CreditCard, Loader2
} from "lucide-react"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { format, differenceInDays } from "date-fns"
import {
  impersonateClinic, suspendClinic, activateClinic, archiveClinic,
} from "@/lib/actions/super-admin"
import {
  setClinicOperationalStatus, updateClinicBasic,
  type ClinicsOverviewRow,
} from "@/lib/actions/clinic-provisioning"
import { showError, showSuccess } from "@/components/shared/feedback-toast"

type Stats = { total: number; active: number; inactive: number; trial: number }

const ITEMS_PER_PAGE = 10

export function ClinicsManagementClient({ stats, clinics }: { stats: Stats; clinics: ClinicsOverviewRow[] }) {
  const router = useRouter()
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<string>("ALL")
  const [currentPage, setCurrentPage] = useState(1)
  const [loadingAction, setLoadingAction] = useState<string | null>(null)

  // ✨ TASK 2: Edit Clinic dialog
  const [editClinic, setEditClinic] = useState<ClinicsOverviewRow | null>(null)
  const [editName, setEditName] = useState("")
  const [editNameAr, setEditNameAr] = useState("")
  const [editPhone, setEditPhone] = useState("")
  const [editAddress, setEditAddress] = useState("")
  const [editSaving, setEditSaving] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)

  const filteredClinics = useMemo(() => {
    return clinics.filter((clinic) => {
      const matchesSearch = clinic.name.toLowerCase().includes(search.toLowerCase()) || 
                            clinic.owner?.name?.toLowerCase().includes(search.toLowerCase()) ||
                            clinic.slug.toLowerCase().includes(search.toLowerCase())
      const matchesStatus = statusFilter === "ALL" || clinic.subscription?.status === statusFilter
      return matchesSearch && matchesStatus
    })
  }, [clinics, search, statusFilter])

  const totalPages = Math.ceil(filteredClinics.length / ITEMS_PER_PAGE)
  const paginatedClinics = filteredClinics.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE)

  const handleAction = async (action: () => Promise<any>, clinicId: string) => {
    setLoadingAction(clinicId)
    const result = await action()
    setLoadingAction(null)
    // لو هي impersonate، يروح للداشبورد عشان يشوف واجهة العيادة
    if (result?.success && action.name === "impersonateClinic") {
      router.push("/dashboard") // <--- غيرها من '/super-admin' لـ '/dashboard'
    } else if (result?.success) {
      router.refresh()
    } else {
      showError("Action Failed", result?.error || "Action failed")
    }
  }

  const handleOperationalToggle = async (clinic: ClinicsOverviewRow) => {
    const next = clinic.operationalStatus === "ACTIVE" ? "SUSPENDED" : "ACTIVE"
    setLoadingAction(clinic.id)
    const result = await setClinicOperationalStatus(clinic.id, next)
    setLoadingAction(null)
    if (result?.success) {
      showSuccess(
        next === "ACTIVE" ? "Clinic Activated" : "Clinic Deactivated",
        next === "ACTIVE"
          ? "Staff can access the clinic again."
          : "Access is blocked for this clinic. All records are preserved."
      )
      router.refresh()
    } else {
      showError("Action Failed", result?.error || "Action failed")
    }
  }

  function openEditDialog(clinic: ClinicsOverviewRow) {
    setEditClinic(clinic)
    setEditName(clinic.name)
    setEditNameAr(clinic.nameAr || "")
    setEditPhone("")
    setEditAddress("")
    setEditError(null)
  }

  async function saveEdit() {
    if (!editClinic) return
    setEditSaving(true)
    setEditError(null)
    const formData = new FormData()
    formData.set("name", editName)
    formData.set("nameAr", editNameAr)
    formData.set("phone", editPhone)
    formData.set("address", editAddress)
    const result = await updateClinicBasic(editClinic.id, formData)
    setEditSaving(false)
    if (result?.success) {
      showSuccess("Clinic Updated", "Clinic information was saved.")
      setEditClinic(null)
      router.refresh()
    } else {
      setEditError(result?.error || "Failed to update clinic.")
    }
  }

  const getDaysRemaining = (endDate: Date | null | undefined) => {
    if (!endDate) return null
    return differenceInDays(new Date(endDate), new Date())
  }

  const statCards = [
    { label: "Total Clinics", value: stats.total, tone: "text-foreground" },
    { label: "Active", value: stats.active, tone: "text-[#6BCB77]" },
    { label: "Inactive", value: stats.inactive, tone: "text-[#EF6B6B]" },
    { label: "Trial", value: stats.trial, tone: "text-[#6B9CFF]" },
  ]

  return (
    <div className="space-y-6">
      {/* ✨ TASK 2: Stats + Create New Clinic */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 flex-1">
          {statCards.map((card) => (
            <Card key={card.label} className="premium-card border-none">
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">{card.label}</p>
                <p className={cn("text-2xl font-extrabold mt-1", card.tone)}>{card.value}</p>
              </CardContent>
            </Card>
          ))}
        </div>
        <Link href="/super-admin/clinics/new" className="shrink-0">
          <Button className="gap-2 rounded-xl h-10 shadow-[0_4px_12px_rgba(107,156,255,0.20)] hover:-translate-y-0.5 hover:shadow-xl transition-all duration-200">
            <UserPlus className="h-4 w-4" />
            Create New Clinic
          </Button>
        </Link>
      </div>

      <Card className="premium-card border-none">
        <CardContent className="p-6">
          {/* Toolbar */}
          <div className="flex flex-col xl:flex-row gap-4 mb-6">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search clinics, owners or slugs..."
                className="pl-10 bg-background h-10"
                value={search}
                onChange={(e: ChangeEvent<HTMLInputElement>) => { setSearch(e.target.value); setCurrentPage(1) }}
              />
            </div>
            
            <div className="flex flex-wrap gap-2">
              <div className="flex bg-muted/50 p-1 rounded-lg border">
                {["ALL", "ACTIVE", "TRIAL", "EXPIRED", "SUSPENDED", "CANCELLED"].map((status) => (
                  <Button
                    key={status}
                    variant={statusFilter === status ? "default" : "ghost"}
                    size="sm"
                    onClick={() => { setStatusFilter(status); setCurrentPage(1) }}
                    className="text-xs h-8 rounded-md"
                  >
                    {status === "ALL" ? "All Status" : status.charAt(0) + status.slice(1).toLowerCase()}
                  </Button>
                ))}
              </div>
            </div>
          </div>

          {/* Table */}
          <div className="relative w-full overflow-auto rounded-xl border border-border/50">
            <table className="w-full caption-bottom text-sm">
              <thead className="[&_tr]:border-b bg-muted/30">
                <tr>
                  <th className="h-11 px-4 text-left align-middle font-medium text-muted-foreground text-xs uppercase tracking-wider">Clinic</th>
                  <th className="h-11 px-4 text-left align-middle font-medium text-muted-foreground text-xs uppercase tracking-wider hidden lg:table-cell">Clinic ID</th>
                  <th className="h-11 px-4 text-center align-middle font-medium text-muted-foreground text-xs uppercase tracking-wider">Doctors</th>
                  <th className="h-11 px-4 text-center align-middle font-medium text-muted-foreground text-xs uppercase tracking-wider">Receptionists</th>
                  <th className="h-11 px-4 text-center align-middle font-medium text-muted-foreground text-xs uppercase tracking-wider hidden md:table-cell">Branches</th>
                  <th className="h-11 px-4 text-left align-middle font-medium text-muted-foreground text-xs uppercase tracking-wider">Subscription</th>
                  <th className="h-11 px-4 text-center align-middle font-medium text-muted-foreground text-xs uppercase tracking-wider hidden md:table-cell">Created</th>
                  <th className="h-11 px-4 text-center align-middle font-medium text-muted-foreground text-xs uppercase tracking-wider">Clinic Status</th>
                  <th className="h-11 px-4 text-right align-middle font-medium text-muted-foreground text-xs uppercase tracking-wider w-[50px]"></th>
                </tr>
              </thead>
              <tbody>
                {paginatedClinics.length > 0 ? paginatedClinics.map((clinic) => {
                  const daysLeft = getDaysRemaining(clinic.subscription?.endDate)
                  const subStatus = clinic.subscription?.status || "INACTIVE"
                  const operational = clinic.operationalStatus || "ACTIVE"
                  return (
                    <tr key={clinic.id} className={cn(
                      "border-b transition-colors hover:bg-muted/20 group",
                      subStatus === "SUSPENDED" && "bg-red-500/5 opacity-75",
                      subStatus === "CANCELLED" && "bg-muted/40 opacity-60"
                    )}>
                      <td className="p-4 align-middle">
                        <div className="flex items-center gap-3">
                          <div className="p-2 bg-muted rounded-lg h-9 w-9 flex items-center justify-center border border-border/50">
                            <Building2 className="h-4 w-4 text-muted-foreground" />
                          </div>
                          <div>
                            <p className="font-medium text-foreground group-hover:text-[#6B9CFF] transition-colors">{clinic.name}</p>
                            <p className="text-xs text-muted-foreground">
                              {clinic.owner?.name || 'No Administrator'} • <span className="font-mono">{clinic.slug}</span>
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="p-4 align-middle hidden lg:table-cell">
                        <span className="text-xs font-mono text-muted-foreground">{clinic.id.slice(0, 10)}…</span>
                      </td>

                      <td className="p-4 align-middle text-center font-medium text-sm">
                        {clinic.counts.doctors}
                      </td>
                      <td className="p-4 align-middle text-center font-medium text-sm">
                        {clinic.counts.receptionists}
                      </td>
                      <td className="p-4 align-middle text-center font-medium text-sm hidden md:table-cell">
                        {clinic.counts.branches}
                      </td>

                      <td className="p-4 align-middle">
                        <div className="flex flex-col gap-1">
                          <span className="text-xs text-muted-foreground">{clinic.subscription?.plan?.name || 'No Plan'}</span>
                          <Badge variant="outline" className={cn(
                            "capitalize text-[10px] w-fit font-normal",
                            subStatus === 'ACTIVE' && "border-[#6BCB77]/30 text-[#6BCB77] bg-[#6BCB77]/10",
                            subStatus === 'TRIAL' && "border-[#6B9CFF]/30 text-[#6B9CFF] bg-[#6B9CFF]/10",
                            subStatus === 'EXPIRED' && "border-[#EF6B6B]/30 text-[#EF6B6B] bg-[#EF6B6B]/10",
                            subStatus === 'SUSPENDED' && "border-[#EF6B6B]/30 text-[#EF6B6B] bg-[#EF6B6B]/10",
                            subStatus === 'CANCELLED' && "border-gray-400/30 text-gray-500 bg-gray-500/10"
                          )}>
                            {subStatus}
                          </Badge>
                          {clinic.subscription?.endDate && (
                            <span className={cn(
                              "text-[10px] font-bold",
                              daysLeft !== null && daysLeft <= 5 && daysLeft > 0 ? "text-[#F4B860]" : "text-muted-foreground"
                            )}>
                              {daysLeft !== null && daysLeft > 0 ? `${daysLeft} days left` : "Expired"}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="p-4 align-middle text-center hidden md:table-cell">
                        <span className="text-xs text-muted-foreground">{format(new Date(clinic.createdAt), "MMM d, yyyy")}</span>
                      </td>

                      <td className="p-4 align-middle text-center">
                        <Badge variant="outline" className={cn(
                          "text-[10px] w-fit font-normal capitalize",
                          operational === "ACTIVE" && "border-[#6BCB77]/30 text-[#6BCB77] bg-[#6BCB77]/10",
                          operational === "SUSPENDED" && "border-[#EF6B6B]/30 text-[#EF6B6B] bg-[#EF6B6B]/10"
                        )}>
                          {operational === "ACTIVE" ? "Active" : "Deactivated"}
                        </Badge>
                      </td>

                      <td className="p-4 align-middle text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger className="h-8 w-8 p-0 flex items-center justify-center rounded-lg hover:bg-accent transition-colors">
                            {loadingAction === clinic.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreHorizontal className="h-4 w-4" />}
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-56">
                            <DropdownMenuItem onClick={() => router.push(`/super-admin/clinics/${clinic.id}`)} className="cursor-pointer">
                              <Eye className="mr-2 h-4 w-4" /> View Details
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => openEditDialog(clinic)} className="cursor-pointer">
                              <Pencil className="mr-2 h-4 w-4" /> Edit Clinic
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => router.push(`/super-admin/clinics/${clinic.id}#staff`)} className="cursor-pointer">
                              <Users className="mr-2 h-4 w-4" /> Manage Staff
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => router.push(`/super-admin/clinics/${clinic.id}#subscription`)} className="cursor-pointer">
                              <CreditCard className="mr-2 h-4 w-4" /> Manage Subscription
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />

                            {/* ✨ TASK 2: Activate / Deactivate العيادة نفسها (operationalStatus) */}
                            {operational === "ACTIVE" ? (
                              <DropdownMenuItem 
                                onClick={() => handleOperationalToggle(clinic)} 
                                className="text-[#EF6B6B] cursor-pointer focus:text-[#EF6B6B]"
                                disabled={loadingAction === clinic.id}
                              >
                                <PowerOff className="mr-2 h-4 w-4" /> Deactivate Clinic
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem 
                                onClick={() => handleOperationalToggle(clinic)} 
                                className="text-[#6BCB77] cursor-pointer focus:text-[#6BCB77]"
                                disabled={loadingAction === clinic.id}
                              >
                                <Power className="mr-2 h-4 w-4" /> Activate Clinic
                              </DropdownMenuItem>
                            )}

                            <DropdownMenuItem 
                              onClick={() => handleAction(() => impersonateClinic(clinic.id), clinic.id)} 
                              className="text-[#F4B860] cursor-pointer focus:text-[#F4B860]"
                              disabled={loadingAction === clinic.id}
                            >
                              <ShieldCheck className="mr-2 h-4 w-4" />
                              {loadingAction === clinic.id ? "Switching..." : "Support Mode"}
                            </DropdownMenuItem>
                            
                            <DropdownMenuSeparator />
                            
                            {subStatus === "ACTIVE" || subStatus === "TRIAL" || subStatus === "EXPIRED" ? (
                              <DropdownMenuItem 
                                onClick={() => handleAction(() => suspendClinic(clinic.id, "Manual suspension"), clinic.id)} 
                                className="text-[#EF6B6B] cursor-pointer focus:text-[#EF6B6B]"
                                disabled={loadingAction === clinic.id}
                              >
                                <Ban className="mr-2 h-4 w-4" /> Suspend Subscription
                              </DropdownMenuItem>
                            ) : subStatus === "SUSPENDED" ? (
                              <DropdownMenuItem 
                                onClick={() => handleAction(() => activateClinic(clinic.id), clinic.id)} 
                                className="text-[#6BCB77] cursor-pointer focus:text-[#6BCB77]"
                                disabled={loadingAction === clinic.id}
                              >
                                <CheckCircle2 className="mr-2 h-4 w-4" /> Reactivate Subscription
                              </DropdownMenuItem>
                            ) : null}
                            
                            {subStatus !== "CANCELLED" && (
                              <DropdownMenuItem 
                                onClick={() => handleAction(() => archiveClinic(clinic.id), clinic.id)} 
                                className="cursor-pointer"
                                disabled={loadingAction === clinic.id}
                              >
                                <Archive className="mr-2 h-4 w-4" /> Archive Clinic
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    </tr>
                  )
                }) : (
                  <tr>
                    <td colSpan={9} className="h-32 text-center text-muted-foreground">
                      No clinics found matching filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between mt-4 pt-4 border-t border-border/50">
              <p className="text-sm text-muted-foreground">
                Showing {(currentPage - 1) * ITEMS_PER_PAGE + 1} to {Math.min(currentPage * ITEMS_PER_PAGE, filteredClinics.length)} of {filteredClinics.length}
              </p>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={() => setCurrentPage(p => p - 1)} disabled={currentPage === 1}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                  <Button key={page} variant={currentPage === page ? "default" : "ghost"} size="sm" className="h-8 w-8 p-0" onClick={() => setCurrentPage(page)}>
                    {page}
                  </Button>
                ))}
                <Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={() => setCurrentPage(p => p + 1)} disabled={currentPage === totalPages}>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ✨ TASK 2: Edit Clinic dialog */}
      <Dialog open={!!editClinic} onOpenChange={(open: boolean) => !open && setEditClinic(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Clinic</DialogTitle>
            <DialogDescription>
              Update basic information for {editClinic?.name}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label htmlFor="edit-name">Clinic Name *</Label>
              <Input id="edit-name" className="mt-2" value={editName} onChange={(e: ChangeEvent<HTMLInputElement>) => setEditName(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="edit-name-ar">Arabic Name</Label>
              <Input id="edit-name-ar" className="mt-2" dir="rtl" value={editNameAr} onChange={(e: ChangeEvent<HTMLInputElement>) => setEditNameAr(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="edit-phone">Phone</Label>
              <Input id="edit-phone" className="mt-2" value={editPhone} onChange={(e: ChangeEvent<HTMLInputElement>) => setEditPhone(e.target.value)} placeholder="Leave empty to keep current" />
            </div>
            <div>
              <Label htmlFor="edit-address">Address</Label>
              <Input id="edit-address" className="mt-2" value={editAddress} onChange={(e: ChangeEvent<HTMLInputElement>) => setEditAddress(e.target.value)} placeholder="Leave empty to keep current" />
            </div>
            {editError && <p className="text-sm text-red-600">{editError}</p>}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditClinic(null)} disabled={editSaving}>Cancel</Button>
            <Button onClick={saveEdit} disabled={editSaving || editName.trim().length < 2}>
              {editSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}