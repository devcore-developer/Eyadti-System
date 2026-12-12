import { auth } from "@/lib/auth"
import { requireFinancialAccess } from "@/lib/permissions"
import { requireReceptionistPagePermission } from "@/lib/permissions/user-permissions" // ── TASK 3 ──
import { prisma } from "@/lib/db"
import { redirect } from "next/navigation"
import Link from "next/link"
import { Suspense } from "react"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { InvoiceTable } from "@/components/invoices/invoice-table"
import { InvoiceFilters } from "@/components/invoices/invoice-filters"
import { InvoiceHeader } from "@/components/invoices/invoice-header"
import { InvoiceKPIs } from "@/components/invoices/invoice-kpis"
import { InvoiceAnalytics } from "@/components/invoices/invoice-analytics"
import { QuickInvoiceActions } from "@/components/invoices/quick-invoice-actions"
import { ReportsSnapshot } from "@/components/invoices/reports-snapshot"
import { hasFeature } from "@/lib/services/feature-gate"
import { getSubscription } from "@/lib/services/subscription"

const PAGE_SIZE = 20
type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>

function processMonthlyData(
  invoices: { amount: any; status: string; createdAt: Date }[]
) {
  const now = new Date()
  const months: Record<
    string,
    { revenue: number; outstanding: number; collected: number; invoiceCount: number }
  > = {}

  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
    months[key] = { revenue: 0, outstanding: 0, collected: 0, invoiceCount: 0 }
  }

  for (const inv of invoices) {
    const d = new Date(inv.createdAt)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
    if (!months[key]) continue

    const amount = Number(inv.amount)
    months[key].invoiceCount++

    if (inv.status === "PAID") {
      months[key].revenue += amount
      months[key].collected += amount
    } else if (inv.status === "OVERDUE") {
      months[key].outstanding += amount
      months[key].revenue += amount
    } else {
      months[key].outstanding += amount
    }
  }

  const monthLabels = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ]

  return Object.entries(months).map(([key, data]) => {
    const monthIndex = parseInt(key.split("-")[1]) - 1
    return {
      name: monthLabels[monthIndex],
      revenue: data.revenue,
      collections: data.collected,
      outstanding: data.outstanding,
      invoices: data.invoiceCount,
    }
  })
}

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  // ── TASK 3 (spec §13.D/§21): front-desk financial access is permission-driven.
  // requireFinancialAccess() hard-blocked EVERY Receptionist; now a Clinic ADMIN
  // can grant invoices.view. SUPER_ADMIN/ADMIN unchanged; DOCTOR still blocked
  // exactly as before (financial analytics routes keep requireFinancialAccess).
  const __session = await auth()
  if (!__session?.user) redirect("/login")
  const __role = __session.user.role
  if (!["SUPER_ADMIN", "ADMIN"].includes(__role)) {
    if (__role !== "RECEPTIONIST") redirect("/dashboard")
    await requireReceptionistPagePermission("invoices.view")
  }
  const clinicId = __session.user.clinicId
  const role = __role

  // ── Plan-based feature gating for financial analytics ──
  const subscription = await getSubscription(clinicId)
  const isTrial = subscription?.status === "TRIAL"
  const showFinancialAnalytics = isTrial || await hasFeature(clinicId, "ADVANCED_ANALYTICS")

  const params = await searchParams
  const page = Math.max(1, Number(params.page) || 1)
  const filterStatus = typeof params.status === "string" ? params.status : ""
  const searchQuery = typeof params.search === "string" ? params.search : ""

  const baseWhere = { clinicId }
  const where: any = { ...baseWhere }
  if (filterStatus) where.status = filterStatus

  const now = new Date()
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59)
  const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const prevMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59)
  const twelveMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1)

  const [
    rawInvoices,
    total,
    monthlyPaidAgg,
    prevMonthlyPaidAgg,
    totalPaidAgg,
    monthlyInvoiceCount,
    totalInvoiceCount,
    chartRawData,
    branchRevenueRaw,
    allOutstandingWithPayments,
    doctorRevenueRaw,
    recentPaidWithItems,
  ] = await Promise.all([
    prisma.invoice.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
      include: {
        patient: { select: { id: true, fullName: true, phone: true } },
        payments: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { id: true, amount: true, method: true, createdAt: true },
        },
      } as any,
    }),
    prisma.invoice.count({ where }),
    prisma.invoice.aggregate({
      where: { ...baseWhere, status: "PAID", createdAt: { gte: monthStart, lte: monthEnd } },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.invoice.aggregate({
      where: { ...baseWhere, status: "PAID", createdAt: { gte: prevMonthStart, lte: prevMonthEnd } },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.invoice.aggregate({
      where: { ...baseWhere, status: "PAID" },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.invoice.count({
      where: { ...baseWhere, createdAt: { gte: monthStart, lte: monthEnd } },
    }),
    prisma.invoice.count({ where: baseWhere }),
    prisma.invoice.findMany({
      where: { ...baseWhere, createdAt: { gte: twelveMonthsAgo } },
      select: { amount: true, status: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.invoice.groupBy({
      by: ["branchId"],
      where: { ...baseWhere, status: "PAID" },
      _sum: { amount: true },
      _count: true,
    }),
    // ── FIXED: Fetch all outstanding invoices WITH payments for accurate calculation ──
    prisma.invoice.findMany({
      where: { ...baseWhere, status: { in: ["UNPAID", "PARTIAL", "OVERDUE"] } as any },
      select: {
        id: true,
        amount: true,
        status: true,
        dueDate: true,
        createdAt: true,
        patient: { select: { id: true, fullName: true, phone: true } },
        payments: {
          where: { method: { not: "REFUND" } },
          select: { amount: true, createdAt: true },
        },
      },
      orderBy: { amount: "desc" },
    }),
    // ── NEW: Revenue by doctor through appointments ──
    prisma.invoice.groupBy({
      by: ["appointmentId"],
      where: { ...baseWhere, status: "PAID", appointmentId: { not: null } },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.invoice.findMany({
      where: { ...baseWhere, status: "PAID" },
      select: {
        items: {
          select: { description: true, unitPrice: true, quantity: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 150,
    }),
  ])

  // ── Branch name resolution ──
  const branchIds = branchRevenueRaw.map((r) => r.branchId).filter(Boolean) as string[]
  const branches = branchIds.length > 0
    ? await prisma.branch.findMany({
        where: { id: { in: branchIds }, clinicId },
        select: { id: true, name: true },
      })
    : []
  const branchMap = Object.fromEntries(branches.map((b) => [b.id, b.name]))

  // ── Doctor name resolution for revenue ──
  const aptIds = doctorRevenueRaw.map((r) => r.appointmentId).filter(Boolean) as string[]
  const appointments = aptIds.length > 0
    ? await prisma.appointment.findMany({
        where: { id: { in: aptIds }, clinicId },
        select: { id: true, doctor: { select: { id: true, name: true } } },
      })
    : []
  const aptDoctorMap = new Map<string, { id: string; name: string }>()
  for (const apt of appointments) {
    if (apt.doctor) aptDoctorMap.set(apt.id, { id: apt.doctor.id, name: apt.doctor.name })
  }

  // ── Invoice list processing ──
  const invoices = (rawInvoices as any[]).map((inv: any) => ({
    ...inv,
    amount: Number(inv.amount),
    tax: Number(inv.tax || 0),
    discount: Number(inv.discount || 0),
    dueDate: inv.dueDate ? new Date(inv.dueDate).toISOString() : null,
    payments: inv.payments?.map((p: any) => ({
      ...p,
      amount: Number(p.amount),
      createdAt: new Date(p.createdAt).toISOString(),
    })) || [],
  }))

  // ── FIXED: Accurate outstanding = invoice amount MINUS actual payments received ──
  let accurateOutstanding = 0
  let outstandingInvoiceCount = 0
  const patientOutstandingMap = new Map<
    string,
    {
      patientId: string
      patientName: string
      patientPhone: string
      totalDue: number
      invoiceCount: number
      lastPaymentDate: string | null
    }
  >()

  for (const inv of allOutstandingWithPayments as any[]) {
    const invAmount = Number(inv.amount)
    const totalPaid = inv.payments.reduce((sum: number, p: any) => sum + Number(p.amount), 0)
    const remaining = Math.max(0, invAmount - totalPaid)

    if (remaining > 0) {
      accurateOutstanding += remaining
      outstandingInvoiceCount++
    }

    const patientId = inv.patient?.id
    if (!patientId) continue

    const existing = patientOutstandingMap.get(patientId) || {
      patientId,
      patientName: inv.patient?.fullName || "Unknown",
      patientPhone: inv.patient?.phone || "",
      totalDue: 0,
      invoiceCount: 0,
      lastPaymentDate: null as string | null,
    }
    existing.totalDue += remaining
    if (remaining > 0) existing.invoiceCount++
    if (inv.payments?.[0]?.createdAt) {
      const payDate = new Date(inv.payments[0].createdAt).toISOString()
      if (!existing.lastPaymentDate || payDate > existing.lastPaymentDate) {
        existing.lastPaymentDate = payDate
      }
    }
    patientOutstandingMap.set(patientId, existing)
  }

  const outstandingPatientsData = Array.from(patientOutstandingMap.values())
    .sort((a, b) => b.totalDue - a.totalDue)
    .slice(0, 10)

  // ── KPI calculations ──
  const monthlyRevenue = Number(monthlyPaidAgg._sum?.amount || 0)
  const prevMonthRevenue = Number(prevMonthlyPaidAgg._sum?.amount || 0)
  const totalRevenue = Number(totalPaidAgg._sum?.amount || 0)
  const totalExpected = totalRevenue + accurateOutstanding
  const collectionRate = totalExpected > 0
    ? Math.round((totalRevenue / totalExpected) * 100)
    : 0

  const revenueTrend = prevMonthRevenue > 0
    ? Math.round(((monthlyRevenue - prevMonthRevenue) / prevMonthRevenue) * 100)
    : monthlyRevenue > 0 ? 100 : 0

  const monthlyChartData = processMonthlyData(chartRawData)

  // ── Top services ──
  const serviceMap = new Map<string, { revenue: number; count: number }>()
  for (const inv of recentPaidWithItems) {
    for (const item of inv.items) {
      const existing = serviceMap.get(item.description) || { revenue: 0, count: 0 }
      existing.revenue += Number(item.unitPrice) * item.quantity
      existing.count += 1
      serviceMap.set(item.description, existing)
    }
  }
  const topServicesData = Array.from(serviceMap.entries())
    .map(([name, data]) => ({ name, ...data }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5)

  // ── Revenue by branch (real data, tenant-scoped) ──
  const revenueByBranchData = branchRevenueRaw.map((r) => ({
    branchId: r.branchId || null,
    branchName: r.branchId ? branchMap[r.branchId] || "Unknown Branch" : "Unassigned",
    revenue: Number(r._sum.amount || 0),
    invoiceCount: r._count,
  }))

  // ── Revenue by doctor (real data, tenant-scoped) ──
  const doctorRevenueMap = new Map<string, { name: string; revenue: number; invoiceCount: number }>()
  for (const r of doctorRevenueRaw) {
    const doc = r.appointmentId ? aptDoctorMap.get(r.appointmentId) : null
    if (!doc) continue
    const existing = doctorRevenueMap.get(doc.id) || { name: doc.name, revenue: 0, invoiceCount: 0 }
    existing.revenue += Number(r._sum.amount || 0)
    existing.invoiceCount += r._count
    doctorRevenueMap.set(doc.id, existing)
  }
  const revenueByDoctorData = Array.from(doctorRevenueMap.values())
    .sort((a, b) => b.revenue - a.revenue)

  const totalPages = Math.ceil(total / PAGE_SIZE)
  const canCreate = role === "SUPER_ADMIN" || role === "ADMIN" || role === "RECEPTIONIST"

  const serializableParams: Record<string, string> = {}
  if (filterStatus) serializableParams.status = filterStatus
  if (searchQuery) serializableParams.search = searchQuery

  return (
    <div className="space-y-8 animate-fade pb-20">
      <InvoiceHeader
        monthlyRevenue={monthlyRevenue}
        collectionRate={collectionRate}
        outstandingBalance={accurateOutstanding}
      />

      <InvoiceKPIs
        monthlyRevenue={monthlyRevenue}
        totalRevenue={totalRevenue}
        outstandingBalance={accurateOutstanding}
        collectionRate={collectionRate}
        outstandingInvoiceCount={outstandingInvoiceCount}
        outstandingPatients={outstandingPatientsData}
      />

      {/* ── Plan-gated financial analytics ── */}
      {showFinancialAnalytics && (
        <>
          <InvoiceAnalytics data={monthlyChartData} />
          <ReportsSnapshot
            revenueByDoctor={revenueByDoctorData}
            revenueByBranch={revenueByBranchData}
          />
        </>
      )}

      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <Suspense
          fallback={
            <div className="h-12 w-full max-w-xl bg-muted/50 rounded-2xl animate-pulse" />
          }
        >
          <InvoiceFilters />
        </Suspense>

        {canCreate && (
          <Link href="/invoices/new" className="w-full md:w-auto">
            <Button className="w-full md:w-auto gap-2 bg-gradient-to-r from-[#5BC0BE] to-[#6B9CFF] text-white shadow-[0_8px_20px_rgba(107,156,255,0.20)] hover:-translate-y-0.5 hover:shadow-xl transition-all duration-200 rounded-xl px-5 py-3 text-sm font-semibold">
              <Plus className="h-4 w-4" /> Create Invoice
            </Button>
          </Link>
        )}
      </div>

      <div className="overflow-hidden rounded-[24px] border border-[rgba(148,163,184,0.1)] dark:border-[rgba(255,255,255,0.06)] bg-gradient-to-br from-white/95 to-[#F0F8FF]/95 dark:from-[#223247] dark:to-[#1D2A3B] shadow-[0_15px_35px_rgba(100,116,139,0.10)] p-6">
        <InvoiceTable
          invoices={invoices}
          currentPage={page}
          totalPages={totalPages}
          searchParams={serializableParams}
        />
      </div>

      <QuickInvoiceActions />
    </div>
  )
}