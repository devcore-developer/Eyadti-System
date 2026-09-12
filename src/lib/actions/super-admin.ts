"use server"

import { prisma } from "@/lib/db"
import { requireRole, AuthenticationError, AuthorizationError } from "@/lib/permissions"
import { auth } from "@/lib/auth"
import { cookies, headers } from "next/headers"
import { revalidatePath } from "next/cache"
import { notifySuperAdmin } from "@/lib/notifications/super-admin-notifier"
import { randomBytes } from "crypto"
import { ActionResult } from "@/types"

function handleAuthError(error: unknown) {
  if (error instanceof AuthenticationError) return { success: false, error: error.message }
  if (error instanceof AuthorizationError) return { success: false, error: error.message }
  return { success: false, error: "An unexpected error occurred" }
}

// استبدل getPlatformStats بالكامل في src/lib/actions/super-admin.ts

export async function getPlatformStats() {
  try {
    await requireRole("SUPER_ADMIN")
    
    const oneMonthAgo = new Date()
    oneMonthAgo.setMonth(oneMonthAgo.getMonth() - 1)
    const thisMonthStart = new Date()
    thisMonthStart.setDate(1)
    thisMonthStart.setHours(0,0,0,0)
    const lastMonthStart = new Date(thisMonthStart)
    lastMonthStart.setMonth(lastMonthStart.getMonth() - 1)

    const [
      totalClinics, activeClinics, totalUsers, totalDoctors, totalPatients,
      activeTrials, expiringSubs,
      prevTotalClinics, prevTotalPatients, prevTotalDoctors,
      newSubsThisMonth, newSubsLastMonth,
      // Plan counts
      standardCount, professionalCount, enterpriseCount
    ] = await Promise.all([
      prisma.clinic.count(),
      prisma.clinic.count({ where: { subscription: { status: "ACTIVE" } } }),
      prisma.user.count(),
      prisma.user.count({ where: { role: "DOCTOR" } }),
      prisma.patient.count(),
      prisma.clinic.count({ where: { subscription: { status: "TRIAL" } } }),
      prisma.clinic.count({ 
        where: { 
          subscription: { 
            status: "ACTIVE",
            endDate: { lte: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) } 
          } 
        } 
      }),
      prisma.clinic.count({ where: { createdAt: { lt: oneMonthAgo } } }),
      prisma.patient.count({ where: { createdAt: { lt: oneMonthAgo } } }),
      prisma.user.count({ where: { role: "DOCTOR", createdAt: { lt: oneMonthAgo } } }),
      prisma.subscription.count({ where: { status: "ACTIVE", startDate: { gte: thisMonthStart } } }),
      prisma.subscription.count({ where: { status: "ACTIVE", startDate: { gte: lastMonthStart, lt: thisMonthStart } } }),
      // Count by plan slug
      prisma.subscription.count({ 
        where: { status: "ACTIVE", plan: { slug: "standard" } } 
      }),
      prisma.subscription.count({ 
        where: { status: "ACTIVE", plan: { slug: "professional" } } 
      }),
      prisma.subscription.count({ 
        where: { status: "ACTIVE", plan: { slug: "enterprise" } } 
      }),
    ])

    // ✅ FIX: MRR from amountPaid, not current plan price
    const activeSubs = await prisma.subscription.findMany({
      where: { status: "ACTIVE" },
      include: { plan: { select: { monthlyPrice: true } } }
    })
    
    const mrr = activeSubs.reduce((acc, sub) => {
      if (sub.amountPaid && sub.billingCycle === "YEARLY") {
        return acc + (sub.amountPaid / 12);
      }
      return acc + (sub.amountPaid || sub.plan?.monthlyPrice || 0);
    }, 0)

    const calcGrowth = (current: number, previous: number) => {
      if (previous === 0) return current > 0 ? 100 : 0
      return parseFloat(((current - previous) / previous * 100).toFixed(1))
    }

    return {
      totalClinics,
      activeClinics,
      totalUsers,
      totalDoctors,
      totalPatients,
      appointmentsToday: 0, 
      mrr,
      activeTrials,
      expiringSubs,
      // Failed payments removed - not relevant for SaaS
      failedPayments: 0,
      clinicsGrowth: calcGrowth(totalClinics, prevTotalClinics),
      patientsGrowth: calcGrowth(totalPatients, prevTotalPatients),
      doctorsGrowth: calcGrowth(totalDoctors, prevTotalDoctors),
      mrrGrowth: newSubsLastMonth === 0 ? 0 : calcGrowth(newSubsThisMonth, newSubsLastMonth),
      // Plan breakdown
      standardCount,
      professionalCount,
      enterpriseCount,
    }
  } catch (error) {
    console.error("Error fetching platform stats:", error)
    return null
  }
}

export async function getDashboardSparklines() {
  try {
    await requireRole("SUPER_ADMIN")
    const days = Array.from({ length: 7 }, (_, i) => {
      const date = new Date(); date.setDate(date.getDate() - (6 - i)); date.setHours(0,0,0,0); return date
    })

    const data = await Promise.all(days.map(async (day) => {
      const nextDay = new Date(day); nextDay.setDate(nextDay.getDate() + 1)
      const [clinics, patients] = await Promise.all([
        prisma.clinic.count({ where: { createdAt: { gte: day, lt: nextDay } } }),
        prisma.patient.count({ where: { createdAt: { gte: day, lt: nextDay } } }),
      ])
      return { clinics, patients }
    }))

    return data
  } catch (error) { return [] }
}

// ✅ قياس صحة النظام الحقيقي (بنقيس سرعة الداتابيز الفعلية)
export async function getRealSystemHealth() {
  try {
    await requireRole("SUPER_ADMIN")

    const results: Record<string, { 
      status: "operational" | "degraded" | "down" | "not_configured"; 
      load: number; 
      label: string 
    }> = {}

    // ✅ تشغيل كل الفحوصات بالتوازي بدل الترتيب
    const [apiLatency, pendingTasks, attachmentCount, failedReminders, overdueReminders, todayUploads, authSecret] = await Promise.all([
      // 1. API + DB في فحص واحد
      (async () => {
        const start = Date.now()
        await prisma.$queryRaw`SELECT 1`
        return Date.now() - start
      })(),

      // 2. Pending tasks
      prisma.appointment.count({ where: { status: "SCHEDULED" } }),
      
      // 3. Attachments
      prisma.attachment.count(),
      
      // 4. Failed reminders
      prisma.reminder.count({ where: { status: "FAILED" } }),
      
      // 5. Overdue reminders
      prisma.reminder.count({ where: { status: "PENDING", scheduledFor: { lte: new Date() } } }),
      
      // 6. Today uploads
      prisma.attachment.count({ where: { createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } } }),
      
      // 7. Auth secret check (sync, no await needed)
      Promise.resolve(process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET),
    ])

    // 1. API Gateway
    results.api = {
      status: apiLatency < 300 ? "operational" : apiLatency < 1000 ? "degraded" : "down",
      load: apiLatency,
      label: `${apiLatency}ms response time`
    }

    // 2. Database (نفس الفحص لكن نعرضه مختلف)
    results.db = {
      status: apiLatency < 100 ? "operational" : apiLatency < 500 ? "degraded" : "down",
      load: apiLatency,
      label: `${apiLatency}ms · ${pendingTasks} pending`
    }

    // 3. Object Storage
    results.storage = {
      status: "operational",
      load: attachmentCount,
      label: `${attachmentCount} files stored`
    }

    // 4. Background Jobs
    results.jobs = {
      status: (failedReminders > 5 || overdueReminders > 20) ? "degraded" : "operational",
      load: failedReminders,
      label: `${failedReminders} failed · ${overdueReminders} overdue`
    }

    // 5-7. External services — NEVER down, only not_configured or warning
    results.email = { status: "not_configured", load: 0, label: "SMTP not configured" }
    results.sms = { status: "not_configured", load: 0, label: "SMS provider not configured" }
    results.whatsapp = { status: "not_configured", load: 0, label: "UltraMsg API deferred" }

    // 8. Authentication
    results.auth = {
      status: authSecret ? "operational" : "down",
      load: 0,
      label: authSecret ? "NextAuth configured" : "AUTH_SECRET / NEXTAUTH_SECRET missing"
    }

    // 9. Image Processing
    results.upload = {
      status: "operational",
      load: todayUploads,
      label: `${todayUploads} uploads today`
    }

    // ✅ إرسال إشعارات — فقط للخدمات الأساسية
    const { notifySystemWarning, notifySystemCritical } = await import("@/lib/notifications/super-admin-notifier")
    
    // خدمات أساسية — Critical
    if (results.db?.status === "down") {
      await notifySystemCritical("Database", results.db.label)
    } else if (results.db?.status === "degraded") {
      await notifySystemWarning("Database", "degraded", results.db.label)
    }

    if (results.api?.status === "down") {
      await notifySystemCritical("API Gateway", results.api.label)
    } else if (results.api?.status === "degraded") {
      await notifySystemWarning("API Gateway", "degraded", results.api.label)
    }

    if (results.auth?.status === "down") {
      await notifySystemCritical("Authentication", "AUTH_SECRET is missing!")
    }

    // خدمات ثانوية — Warning فقط (مو Critical)
    if (results.jobs?.status === "degraded") {
      await notifySystemWarning("Background Jobs", "degraded", results.jobs.label)
    }

    // ✅ External services — لا ترسل إشعارات أبداً لأنها not_configured مش down

    return results
  } catch (error) {
    console.error("Health check failed:", error)
    return null
  }
}

export async function getAllClinics() {
  try {
    await requireRole("SUPER_ADMIN")
    return await prisma.clinic.findMany({
      include: {
        subscription: {
          include: { plan: { select: { name: true, slug: true } } }
        },
        _count: {
          select: { users: true, branches: true, patients: true, appointments: true } 
        }
      },
      orderBy: { createdAt: 'desc' },
      take: 10
    })
  } catch (error) {
    return []
  }
}

// ─── GENERATE CODES ─────────────────────────────────────────────────
export async function superAdminGenerateCodes({
  planId,
  type,
  durationDays,
  quantity,
  expiresAt,
}: {
  planId: string;
  type: "SIGNUP" | "SUBSCRIPTION";
  durationDays: number;
  quantity: number;
  expiresAt?: string | null;
}): Promise<ActionResult> {
  try {
    await requireRole("SUPER_ADMIN")

    if (!planId) {
      return { success: false, error: "Plan is required." }
    }

    const plan = await prisma.plan.findUnique({ where: { id: planId } })
    if (!plan) {
      return { success: false, error: "Plan not found." }
    }

    const session = await auth()
    if (!session?.user?.id) {
      return { success: false, error: "Unauthorized" }
    }
    const parsedExpiresAt = expiresAt ? new Date(expiresAt) : null

    const codesToCreate = Array.from({ length: quantity }).map(() => ({
      code: randomBytes(Math.ceil(8 / 2))
        .toString("hex")
        .slice(0, 8)
        .toUpperCase(),
      planId: planId,
      type: type,
      durationDays: durationDays,
      expiresAt: parsedExpiresAt,
      createdByUserId: session.user.id,
    }))

    await prisma.activationCode.createMany({
      data: codesToCreate,
    })

    const generatedCodes = codesToCreate.map(c => c.code)

    return {
      success: true,
      codes: generatedCodes,
      message: `${quantity} ${type} code(s) generated for ${plan.name}`,
    }
  } catch (error: any) {
    console.error("Error generating codes:", error)
    return { success: false, error: "Failed to generate codes." }
  }
}


export async function getAllPlans() {
  try {
    await requireRole("SUPER_ADMIN")
    return await prisma.plan.findMany({
      where: { active: true },
      select: { id: true, name: true, slug: true, monthlyPrice: true },
      orderBy: { name: "asc" }
    })
  } catch (error) {
    return []
  }
}

export async function impersonateClinic(clinicId: string) {
  try {
    const session = await auth()
    if (!session || session.user.role !== "SUPER_ADMIN") {
      throw new Error("Unauthorized")
    }

    await prisma.auditLog.create({
      data: {
        action: "SUPPORT_MODE_LOGIN",
        userId: session.user.id,
        clinicId: clinicId,
        entityType: "CLINIC",
        entityId: clinicId
      }
    })

    const cookieStore = await cookies()
    cookieStore.set('support_clinic_id', clinicId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60,
      sameSite: 'lax'
    })

    return { success: true }
  } catch (error) {
    return { success: false, error: "Failed to enter support mode" }
  }
}

export async function exitSupportMode() {
  try {
    const cookieStore = await cookies()
    cookieStore.delete('support_clinic_id')
    return { success: true }
  } catch (error) {
    return { success: false, error: "Failed to exit support mode" }
  }
}

export async function getAllClinicsForTable() {
  try {
    await requireRole("SUPER_ADMIN")
    return await prisma.clinic.findMany({
      include: {
        subscription: {
          include: { plan: { select: { name: true } } }
        },
        owner: { select: { name: true, email: true } },
        _count: {
          select: { users: true, branches: true, patients: true, appointments: true } 
        }
      },
      orderBy: { createdAt: 'desc' }
    })
  } catch (error) {
    return []
  }
}

export async function getClinicDetails(clinicId: string) {
  try {
    await requireRole("SUPER_ADMIN")

    const clinic = await prisma.clinic.findUnique({
      where: { id: clinicId },
      include: {
        subscription: { include: { plan: true } }, 
        owner: { select: { id: true, name: true, email: true } },
        branches: { select: { id: true, name: true, city: true, isActive: true } },
        users: { 
          select: { id: true, name: true, email: true, role: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 10
        },
        laboratoryConfig: true, // <--- تم إضافة هذا السطر فقط لجلب حالة المختبر
        _count: { select: { patients: true, appointments: true, invoices: true, users: true } }
      }
    })

    if (!clinic) return null

    const recentInvoices = await prisma.invoice.findMany({
      where: { clinicId },
      orderBy: { createdAt: 'desc' },
      take: 5
    })

    return { ...clinic, recentInvoices }
  } catch (error) {
    console.error("Error fetching clinic details:", error)
    return null
  }
}

// استبدل getPlatformBillingData بالكامل في src/lib/actions/super-admin.ts

export async function getPlatformBillingData() {
  try {
    await requireRole("SUPER_ADMIN")

    // ✅ FIX: Only ACTIVE subscriptions (exclude TRIAL, EXPIRED, CANCELLED)
    const activeSubs = await prisma.subscription.findMany({
      where: { status: "ACTIVE" },
      include: { 
        plan: { select: { name: true, slug: true, monthlyPrice: true } }
      }
    })
    
    // ✅ FIX: Use amountPaid from subscription, fallback to plan price for backward compatibility
    const mrr = activeSubs.reduce((acc, sub) => {
      // Use stored amount if available (monthly equivalent)
      if (sub.amountPaid && sub.billingCycle === "YEARLY") {
        return acc + (sub.amountPaid / 12);
      }
      return acc + (sub.amountPaid || sub.plan?.monthlyPrice || 0);
    }, 0)
    
    const arr = mrr * 12
    const activeSubsCount = activeSubs.length

    // ✅ FIX: Revenue by plan breakdown
    const revenueByPlan: Record<string, number> = {}
    const countByPlan: Record<string, number> = {}
    
    activeSubs.forEach(sub => {
      const planName = sub.plan?.name || "Unknown"
      const monthlyAmount = sub.amountPaid 
        ? (sub.billingCycle === "YEARLY" ? sub.amountPaid / 12 : sub.amountPaid)
        : (sub.plan?.monthlyPrice || 0)
      
      revenueByPlan[planName] = (revenueByPlan[planName] || 0) + monthlyAmount
      countByPlan[planName] = (countByPlan[planName] || 0) + 1
    })

    // ✅ Chart data - last 6 months from SUBSCRIPTIONS, not invoices
    const sixMonthsAgo = new Date()
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6)

    const monthlyRevenue: Record<string, number> = {}
    const monthlyByPlan: Record<string, Record<string, number>> = {}
    
    const now = new Date()
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      const key = d.toLocaleString('default', { month: 'short' })
      monthlyRevenue[key] = 0
      monthlyByPlan[key] = {}
    }

    // Get all active subscriptions that were active during the last 6 months
    const recentSubs = await prisma.subscription.findMany({
      where: {
        status: { in: ["ACTIVE"] },
        startDate: { lte: now },
      },
      include: {
        plan: { select: { name: true, monthlyPrice: true } }
      }
    })

    recentSubs.forEach(sub => {
      const subStart = new Date(sub.startDate)
      const subEnd = sub.endDate ? new Date(sub.endDate) : now
      
      for (let i = 5; i >= 0; i--) {
        const monthStart = new Date(now.getFullYear(), now.getMonth() - i, 1)
        const monthEnd = new Date(now.getFullYear(), now.getMonth() - i + 1, 0, 23, 59, 59, 999)
        
        // Was subscription active during this month?
        if (subStart <= monthEnd && subEnd >= monthStart) {
          const key = monthStart.toLocaleString('default', { month: 'short' })
          const planName = sub.plan?.name || "Unknown"
          const monthlyAmount = sub.amountPaid 
            ? (sub.billingCycle === "YEARLY" ? sub.amountPaid / 12 : sub.amountPaid)
            : (sub.plan?.monthlyPrice || 0)
          
          monthlyRevenue[key] += monthlyAmount
          if (!monthlyByPlan[key][planName]) monthlyByPlan[key][planName] = 0
          monthlyByPlan[key][planName] += monthlyAmount
        }
      }
    })

    const chartData = Object.entries(monthlyRevenue).map(([month, revenue]) => ({
      month,
      revenue,
      ...(monthlyByPlan[month] || {})
    }))

    // No "failed payments" for SaaS - remove that section
    // Instead, show expiring subscriptions
    const expiringSubs = await prisma.subscription.findMany({
      where: {
        status: "ACTIVE",
        endDate: {
          gte: new Date(),
          lte: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        }
      },
      include: {
        clinic: { select: { name: true } },
        plan: { select: { name: true } }
      },
      orderBy: { endDate: 'asc' },
      take: 10
    })

    const serializedExpiring = expiringSubs.map(sub => ({
      id: sub.id,
      clinicName: sub.clinic?.name || "Unknown",
      planName: sub.plan?.name || "Unknown",
      endDate: sub.endDate,
    }))

    return { 
      mrr, 
      arr, 
      activeSubsCount, 
      revenueByPlan,
      countByPlan,
      expiringSubscriptions: serializedExpiring,
      chartData 
    }
  } catch (error) {
    console.error("Error fetching billing data:", error)
    return null
  }
}

export async function getAllClinicsWithFlags() {
  try {
    await requireRole("SUPER_ADMIN")
    const clinics = await prisma.clinic.findMany({
      select: { id: true, name: true, subscription: { select: { status: true, plan: { select: { name: true } } } } },
      orderBy: { name: 'asc' }
    })
    
    return clinics.map(c => ({
      ...c,
      features: {
        whatsappEnabled: false, // ✅ تم تعديله ليعكس الواقع لأن Ultramsg مؤجل
        onlineBookingEnabled: c.subscription?.status === 'ACTIVE',
        smsNotifications: false,
        analyticsEnabled: c.subscription?.status === 'ACTIVE',
      }
    }))
  } catch (error) {
    return []
  }
}

export async function toggleFeatureFlag(clinicId: string, feature: string, value: boolean) {
  try {
    const session = await auth()
    if (!session?.user || session.user.role !== "SUPER_ADMIN") throw new Error("Unauthorized")
    
    // ✅ FIX: هذا كان صحيح أصلاً، لكن أضفنا التحقق من الـ session
    await prisma.auditLog.create({
      data: {
        clinicId,  // ✅ صحيح
        action: `TOGGLE_FEATURE_${value ? 'ON' : 'OFF'}`,
        userId: session.user.id,  // ✅ FIX: كان session.userId (غلط)
        entityType: "FEATURE_FLAG",
        entityId: feature,
      }
    })

    return { success: true }
  } catch (error) {
    return { success: false, error: "Failed to update feature flag" }
  }
}

export async function globalSearch(query: string) {
  try {
    const session = await auth()
    if (!session?.user || !query.trim()) return { results: [] }

    const isSuperAdmin = session.user.role === "SUPER_ADMIN"
    
    if (isSuperAdmin) {
      const [clinics, users] = await Promise.all([
        prisma.clinic.findMany({
          where: { name: { contains: query, mode: 'insensitive' } },
          take: 5,
          select: { id: true, name: true, subscription: { select: { status: true } } }
        }),
        prisma.user.findMany({
          where: { name: { contains: query, mode: 'insensitive' } },
          take: 5,
          select: { id: true, name: true, email: true, role: true }
        })
      ])

      return {
        results: [
          ...clinics.map(c => ({ id: c.id, type: 'clinic' as const, title: c.name, subtitle: `Status: ${c.subscription?.status || 'N/A'}`, href: `/super-admin/clinics/${c.id}` })),
          ...users.map(u => ({ id: u.id, type: 'user' as const, title: u.name, subtitle: `${u.email} (${u.role})`, href: `/admin/users` }))
        ]
      }
    } else {
      const patients = await prisma.patient.findMany({
        where: { 
          clinicId: session.user.clinicId,
          OR: [
            { fullName: { contains: query, mode: 'insensitive' } },
            { phone: { contains: query } }
          ]
        },
        take: 5,
        select: { id: true, fullName: true, phone: true }
      })

      return {
        results: patients.map(p => ({ id: p.id, type: 'patient' as const, title: p.fullName, subtitle: p.phone, href: `/patients/${p.id}` }))
      }
    }
  } catch (error) {
    return { results: [] }
  }
}

export async function getPlatformAuditLogs() {
  try {
    await requireRole("SUPER_ADMIN")
    return await prisma.auditLog.findMany({
      include: {
        user: { select: { id: true, name: true, email: true } },
        clinic: { select: { id: true, name: true } }
      },
      orderBy: { createdAt: 'desc' },
      take: 100
    })
  } catch (error) {
    return []
  }
}

// ✅ تقرير الأرباح حسب الفترة الزمنية
// استبدل getRevenueReportData بالكامل في src/lib/actions/super-admin.ts

export async function getRevenueReportData(from: string, to: string) {
  try {
    await requireRole("SUPER_ADMIN")
    
    const startDate = new Date(from)
    startDate.setHours(0, 0, 0, 0)
    const endDate = new Date(to)
    endDate.setHours(23, 59, 59, 999)

    // ✅ FIX: Only ACTIVE subscriptions (EXCLUDE TRIALS from revenue!)
    const subscriptions = await prisma.subscription.findMany({
      where: {
        status: "ACTIVE", // Only paid subscriptions
        OR: [
          { startDate: { lte: endDate }, endDate: { gte: startDate } },
          { startDate: { lte: endDate }, endDate: null } 
        ]
      },
      include: {
        clinic: { select: { id: true, name: true, owner: { select: { name: true } } } },
        plan: { select: { name: true, slug: true, monthlyPrice: true } }
      }
    })

    let totalRevenue = 0
    let standardRevenue = 0
    let professionalRevenue = 0
    let enterpriseRevenue = 0
    let standardCount = 0
    let professionalCount = 0
    let enterpriseCount = 0

    const reportData = subscriptions.map(sub => {
      const subStart = new Date(sub.startDate)
      const subEnd = sub.endDate ? new Date(sub.endDate) : new Date()

      let activeMonthsCount = 0

      let cursor = new Date(startDate.getFullYear(), startDate.getMonth(), 1)
      const endCursor = new Date(endDate.getFullYear(), endDate.getMonth(), 1)

      while (cursor <= endCursor) {
        const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0, 23, 59, 59, 999)

        if (subStart <= monthEnd && subEnd >= cursor) {
          activeMonthsCount++
        }

        cursor.setMonth(cursor.getMonth() + 1)
      }

      // ✅ Use amountPaid if available, otherwise fall back to plan price
      const monthlyAmount = sub.amountPaid 
        ? (sub.billingCycle === "YEARLY" ? sub.amountPaid / 12 : sub.amountPaid)
        : (sub.plan?.monthlyPrice || 0)
      
      const revenue = activeMonthsCount * monthlyAmount
      totalRevenue += revenue

      // Categorize by plan
      const planSlug = sub.plan?.slug || ""
      if (planSlug === "standard") {
        standardRevenue += revenue
        standardCount++
      } else if (planSlug === "professional") {
        professionalRevenue += revenue
        professionalCount++
      } else if (planSlug === "enterprise") {
        enterpriseRevenue += revenue
        enterpriseCount++
      }

      return {
        clinicName: sub.clinic.name,
        ownerName: sub.clinic.owner?.name || "N/A",
        planName: sub.plan?.name || "Free",
        planSlug: sub.plan?.slug || "",
        status: sub.status,
        activeMonths: activeMonthsCount,
        monthlyRate: monthlyAmount,
        revenue
      }
    })

    // Also get trial count for info (but NOT in revenue)
    const trialCount = await prisma.subscription.count({
      where: {
        status: "TRIAL",
        startDate: { lte: endDate },
        OR: [
          { trialEndsAt: { gte: startDate } },
          { trialEndsAt: null }
        ]
      }
    })

    return { 
      data: reportData, 
      totalRevenue,
      planBreakdown: {
        standard: { revenue: standardRevenue, count: standardCount },
        professional: { revenue: professionalRevenue, count: professionalCount },
        enterprise: { revenue: enterpriseRevenue, count: enterpriseCount },
      },
      trialCount,
      startDate: from, 
      endDate: to 
    }
  } catch (error) {
    console.error("Error fetching revenue data:", error)
    return null
  }
}

// ─── SUBSCRIPTION OVERVIEW ───────────────────────────────────────
export async function getSubscriptionOverview() {
  try {
    await requireRole("SUPER_ADMIN")

    const [active, expiringSoon, expired, suspended, cancelled, trial] = await Promise.all([
      prisma.subscription.count({ where: { status: "ACTIVE" } }),
      prisma.subscription.count({
        where: {
          status: "ACTIVE",
          endDate: { lte: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) }
        }
      }),
      prisma.subscription.count({ where: { status: "EXPIRED" } }),
      prisma.subscription.count({ where: { status: "SUSPENDED" } }),
      prisma.subscription.count({ where: { status: "CANCELLED" } }),
      prisma.subscription.count({ where: { status: "TRIAL" } }),
    ])

    // Subscriptions by plan
    const subsByPlan = await prisma.subscription.groupBy({
      by: ['planId'],
      where: { status: { in: ["ACTIVE", "TRIAL"] } },
      _count: { id: true }
    })

    const plans = await prisma.plan.findMany({ select: { id: true, name: true } })
    const planChart = subsByPlan.map(sp => ({
      name: plans.find(p => p.id === sp.planId)?.name || 'Unknown',
      value: sp._count.id,
      fill: ['#6B9CFF', '#5BC0BE', '#6BCB77', '#F4B860', '#EF6B6B', '#A78BFA'][subsByPlan.findIndex(s => s.planId === sp.planId) % 6]
    }))

    // Monthly trend - last 6 months
    const monthlyData: Record<string, number> = {}
    for (let i = 5; i >= 0; i--) {
      const d = new Date(); d.setMonth(d.getMonth() - i)
      monthlyData[d.toLocaleString('default', { month: 'short' })] = 0
    }

    const sixMonthsAgo = new Date(); sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6)
    const monthlyTrend = await prisma.subscription.findMany({
      where: { startDate: { gte: sixMonthsAgo } },
      select: { startDate: true }
    })

    monthlyTrend.forEach(t => {
      const key = new Date(t.startDate).toLocaleString('default', { month: 'short' })
      if (monthlyData[key] !== undefined) monthlyData[key]++
    })

    const trendChart = Object.entries(monthlyData).map(([month, count]) => ({ month, count }))

    return { active, expiringSoon, expired, suspended, cancelled, trial, planChart, trendChart }
  } catch (error) {
    console.error("Error fetching subscription overview:", error)
    return null
  }
}

// ─── CLINIC OVERVIEW ─────────────────────────────────────────────
export async function getClinicOverview() {
  try {
    await requireRole("SUPER_ADMIN")

    const thisMonthStart = new Date(); thisMonthStart.setDate(1); thisMonthStart.setHours(0, 0, 0, 0)

    const [total, active, inactive, newThisMonth] = await Promise.all([
      prisma.clinic.count(),
      prisma.clinic.count({ where: { subscription: { status: { in: ["ACTIVE", "TRIAL"] } } } }),
      prisma.clinic.count({ where: { OR: [{ subscription: { status: { in: ["EXPIRED", "SUSPENDED", "CANCELLED"] } } }, { subscription: null }] } }),
      prisma.clinic.count({ where: { createdAt: { gte: thisMonthStart } } }),
    ])

    const clinicsWithCounts = await prisma.clinic.findMany({
      select: { _count: { select: { users: true, branches: true, patients: true, appointments: true } } }
    })

    const tc = clinicsWithCounts.length || 1
    return {
      total, active, inactive, newThisMonth,
      avgDoctors: Math.round(clinicsWithCounts.reduce((s, c) => s + c._count.users, 0) / tc),
      avgBranches: Math.round(clinicsWithCounts.reduce((s, c) => s + c._count.branches, 0) / tc),
      avgPatients: Math.round(clinicsWithCounts.reduce((s, c) => s + c._count.patients, 0) / tc),
      avgAppointments: Math.round(clinicsWithCounts.reduce((s, c) => s + c._count.appointments, 0) / tc),
    }
  } catch (error) {
    console.error("Error fetching clinic overview:", error)
    return null
  }
}

// ─── PRIORITY ALERTS ─────────────────────────────────────────────
export async function getPriorityAlerts() {
  try {
    await requireRole("SUPER_ADMIN")

    const alerts: { id: string; priority: "critical" | "warning" | "info"; title: string; description: string; action: string; actionLabel: string }[] = []

    const expiredSubs = await prisma.clinic.count({ where: { subscription: { status: "EXPIRED" } } })
    if (expiredSubs > 0) alerts.push({ id: 'expired-subs', priority: 'critical', title: `${expiredSubs} Expired Subscriptions`, description: 'Clinics with expired subscriptions need immediate renewal or suspension.', action: '/super-admin/billing', actionLabel: 'Review' })

    const failedPayments = await prisma.invoice.count({ where: { status: { not: "PAID" } } })
    if (failedPayments > 10) alerts.push({ id: 'failed-payments', priority: 'critical', title: `${failedPayments} Unpaid Invoices`, description: 'High volume of unpaid invoices requiring follow-up.', action: '/super-admin/billing', actionLabel: 'Review' })

    const failedReminders = await prisma.reminder.count({ where: { status: "FAILED" } })
    if (failedReminders > 5) alerts.push({ id: 'failed-reminders', priority: 'critical', title: `${failedReminders} Failed Notifications`, description: 'Background job failures detected in notification service.', action: '/super-admin/system-health', actionLabel: 'Check' })

    const expiringSoon = await prisma.clinic.count({ where: { subscription: { status: "ACTIVE", endDate: { lte: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000) } } } })
    if (expiringSoon > 0) alerts.push({ id: 'expiring-soon', priority: 'warning', title: `${expiringSoon} Subscriptions Expiring Soon`, description: 'Within the next 5 days. Proactive renewal recommended.', action: '/super-admin/billing', actionLabel: 'Review' })

    const weekAgo = new Date(); weekAgo.setDate(weekAgo.getDate() - 7)
    const newClinics = await prisma.clinic.count({ where: { createdAt: { gte: weekAgo } } })
    if (newClinics > 0) alerts.push({ id: 'new-clinics', priority: 'info', title: `${newClinics} New Clinics This Week`, description: 'New clinics registered on the platform.', action: '/super-admin/clinics', actionLabel: 'View' })

    return alerts.sort((a, b) => ({ critical: 0, warning: 1, info: 2 }[a.priority] - { critical: 0, warning: 1, info: 2 }[b.priority]))
  } catch (error) {
    console.error("Error fetching priority alerts:", error)
    return []
  }
}

// ─── SYSTEM METRICS ──────────────────────────────────────────────
export async function getSystemMetrics() {
  try {
    await requireRole("SUPER_ADMIN")

    const startTime = Date.now()
    await prisma.$queryRaw`SELECT 1`
    const dbLatency = Date.now() - startTime

    const now = new Date()
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
    const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)

    const [dau, wau, mau, attachmentCount, attachmentSize, galleryCount, logoCount] = await Promise.all([
      prisma.auditLog.groupBy({ by: ['userId'], where: { createdAt: { gte: todayStart } } }),
      prisma.auditLog.groupBy({ by: ['userId'], where: { createdAt: { gte: weekAgo } } }),
      prisma.auditLog.groupBy({ by: ['userId'], where: { createdAt: { gte: monthAgo } } }),
      
      // ✅ المرفقات الطبية (مرتبطة بالمرضى)
      prisma.attachment.count(),
      
      // ✅ حجم المرفقات بالـ bytes
      prisma.attachment.aggregate({ _sum: { fileSize: true } }),
      
      // ✅ صور Before/After (Gallery)
      prisma.galleryItem.count(),
      
      // ✅ شعارات العيادات
      prisma.clinic.count({ where: { logoUrl: { not: null } } }),
    ])

    const totalLogs = await prisma.auditLog.count()
    const errorLogs = await prisma.auditLog.count({ where: { action: { contains: 'ERROR' } } })

    // حساب الحجم بالـ MB
    const totalBytes = attachmentSize._sum.fileSize || 0
    const totalMB = parseFloat((totalBytes / (1024 * 1024)).toFixed(2))
    const avgFileSizeBytes = attachmentCount > 0 ? Math.round(totalBytes / attachmentCount) : 0

    return {
      dbLatency,
      // ✅ إحصائية تخزين شاملة
      storageUsed: attachmentCount + galleryCount + logoCount,
      storageDetails: {
        medicalAttachments: attachmentCount,
        galleryImages: galleryCount,
        clinicLogos: logoCount,
        totalSizeMB: totalMB,
        avgFileSizeKB: parseFloat((avgFileSizeBytes / 1024).toFixed(1)),
      },
      dau: dau.length,
      wau: wau.length,
      mau: mau.length,
      errorRate: totalLogs > 0 ? parseFloat(((errorLogs / totalLogs) * 100).toFixed(1)) : 0
    }
  } catch (error) {
    console.error("Error fetching system metrics:", error)
    return null
  }
}

// ─── CLINIC LIFECYCLE ACTIONS ──────────────────────────────────

async function getRequestMetadata() {
  const headersList = await headers()
  const ip = headersList.get("x-forwarded-for") || "UNKNOWN"
  const userAgent = headersList.get("user-agent") || "UNKNOWN"
  return { ip, userAgent }
}

// الدوال الاحتياطية عشان لا نكسر ملفات الـ UI القديمة (clinics-client و clinic-lifecycle)
export async function suspendClinic(clinicId: string, reason?: string) {
  return controlSubscription(clinicId, "SUSPENDED", reason)
}

export async function activateClinic(clinicId: string, reason?: string) {
  return controlSubscription(clinicId, "ACTIVE", reason)
}

export async function archiveClinic(clinicId: string) {
  try {
    const session = await auth()
    if (!session || session.user.role !== "SUPER_ADMIN") throw new Error("Unauthorized")
    
    await prisma.subscription.updateMany({ 
      where: { clinicId }, 
      data: { status: "CANCELLED" as any } 
    })
    
    // ✅ FIX: استخدام clinicId الفعلي
    await prisma.auditLog.create({ 
      data: { 
        clinicId,  // ✅ بدلاً من "SYSTEM"
        userId: session.user.id, 
        action: "CLINIC_ARCHIVED", 
        entityType: "CLINIC", 
        entityId: clinicId 
      } 
    })
    
    await notifySuperAdmin("CLINIC_ARCHIVED", "Clinic Archived", `Clinic ${clinicId} was archived.`, clinicId, `/super-admin/clinics/${clinicId}`)
    revalidatePath("/super-admin")
    return { success: true }
  } catch (error: any) { 
    return { success: false, error: error.message } 
  }
}

export async function controlSubscription(clinicId: string, action: "SUSPENDED" | "ACTIVE" | "EXPIRED", reason?: string) {
  try {
    const session = await auth()
    if (!session || session.user.role !== "SUPER_ADMIN") throw new Error("Unauthorized")

    let newStatus: string = action
    if (action === "ACTIVE") {
      const sub = await prisma.subscription.findUnique({ where: { clinicId } })
      newStatus = (sub?.endDate && new Date(sub.endDate) > new Date()) ? "ACTIVE" : "EXPIRED"
    }

    // تحديث الاشتراك
    await prisma.subscription.updateMany({ 
      where: { clinicId }, 
      data: { status: action as any } 
    })
    
    // ✅ FIX: استخدام clinicId الفعلي بدلاً من "SYSTEM"
    await prisma.auditLog.create({
      data: { 
        clinicId,  // ✅ هذا هو الإصلاح الحقيقي
        userId: session.user.id, 
        action: `SUBSCRIPTION_${action}`, 
        entityType: "SUBSCRIPTION", 
        entityId: clinicId 
      }
    })

    await notifySuperAdmin(
      `SUBSCRIPTION_${action}`, 
      `Clinic ${action.toLowerCase()}`, 
      reason || `Status changed to ${newStatus}`, 
      clinicId, 
      `/super-admin/clinics/${clinicId}`
    )
    
    revalidatePath("/super-admin")
    return { success: true, newStatus }
  } catch (error: any) { 
    console.error("controlSubscription error:", error)
    return { success: false, error: error.message } 
  }
}
export async function permanentDeleteClinic(clinicId: string, typedName?: string) {
  try {
    const session = await auth()
    if (!session || session.user.role !== "SUPER_ADMIN") throw new Error("Unauthorized")

    if (!typedName) return { success: false, error: "Clinic name confirmation is required." }

    const clinic = await prisma.clinic.findUnique({ 
      where: { id: clinicId },
      include: {
        _count: {
          select: {
            users: true, 
            branches: true, 
            patients: true, 
            appointments: true, 
            invoices: true, 
            auditLogs: true
          }
        }
      }
    })
    
    if (!clinic) return { success: false, error: "Clinic not found" }
    
    if (clinic.name.toLowerCase() !== typedName.toLowerCase()) {
      return { success: false, error: "Clinic name does not match. Deletion cancelled." }
    }

    // لا ننشئ audit log هنا — سيتم حذفه مع الـ transaction

    // ✅ حذف آمن مع Transaction
    await prisma.$transaction(async (tx) => {
      // ✅ FIX: إزالة الـ ownerId الأول عشان نقدر نحذف الـ Users
      await tx.clinic.update({
        where: { id: clinicId },
        data: { ownerId: null }
      })

      // حذف الإشعارات المرتبطة
      await tx.notification.deleteMany({ where: { clinicId } })
      await tx.superAdminNotification.deleteMany({ where: { clinicId } })
      
      // حذف الـ Reminders المرتبطة بالمواعيد
      const appointmentIds = await tx.appointment.findMany({
        where: { clinicId },
        select: { id: true }
      })
      if (appointmentIds.length > 0) {
        await tx.reminder.deleteMany({
          where: { appointmentId: { in: appointmentIds.map(a => a.id) } }
        })
      }
      
      
      // حذف الـ Prescriptions
      const visitIds = await tx.visit.findMany({
        where: { clinicId },
        select: { id: true }
      })
      if (visitIds.length > 0) {
        await tx.prescriptionItem.deleteMany({
          where: { prescription: { visitId: { in: visitIds.map(v => v.id) } } }
        })
        await tx.prescription.deleteMany({
          where: { visitId: { in: visitIds.map(v => v.id) } }
        })
      }
      
      // حذف الـ Visits
      await tx.visit.deleteMany({ where: { clinicId } })
      
      // حذف الـ Invoice Items ثم الـ Invoices
      const invoiceIds = await tx.invoice.findMany({
        where: { clinicId },
        select: { id: true }
      })
      if (invoiceIds.length > 0) {
        await tx.invoiceItem.deleteMany({
          where: { invoiceId: { in: invoiceIds.map(i => i.id) } }
        })
        await tx.payment.deleteMany({
          where: { invoiceId: { in: invoiceIds.map(i => i.id) } }
        })
      }
      await tx.invoice.deleteMany({ where: { clinicId } })
      
      // حذف الـ Appointments
      await tx.appointment.deleteMany({ where: { clinicId } })
      
      // حذف الـ Patients والبيانات المرتبطة بهم
      const patientIds = await tx.patient.findMany({
        where: { clinicId },
        select: { id: true }
      })
      if (patientIds.length > 0) {
        await tx.patient.deleteMany({ where: { clinicId } })
      }
      
      // حذف الـ Branches
      await tx.branch.deleteMany({ where: { clinicId } })
      
      // حذف الـ Subscription
      await tx.subscription.deleteMany({ where: { clinicId } })
      
      // حذف الـ Notification Settings
      await tx.notificationSettings.deleteMany({
        where: { userId: { in: (await tx.user.findMany({ where: { clinicId }, select: { id: true } })).map(u => u.id) } }
      })
      
      // حذف الـ Users
      await tx.user.deleteMany({ where: { clinicId } })
      
      // ✅ إنشاء Audit Log هنا داخل الـ transaction (هيتم حذفه مع العيادة، بس ده آمن)
      try {
        await tx.auditLog.create({
          data: { 
            clinicId, 
            userId: session.user.id, 
            action: "CLINIC_PERMANENTLY_DELETED", 
            entityType: "CLINIC", 
            entityId: clinicId,
            oldValues: { name: clinic.name }
          }
        })
      } catch { /* ignore — سيتم حذفه مع العيادة */ }

      // حذف الـ Audit Logs للعيادة
      await tx.auditLog.deleteMany({ where: { clinicId } })
      
      // أخيراً حذف العيادة نفسها
      await tx.clinic.delete({ where: { id: clinicId } })
    })

    await notifySuperAdmin(
      "CLINIC_DELETED", 
      `${clinic.name} Deleted`, 
      "Clinic and all data were permanently erased.", 
      undefined,  // لا يوجد clinicId بعد الحذف
      "/super-admin/clinics"
    )
    
    revalidatePath("/super-admin/clinics")
    return { success: true }
  } catch (error: any) { 
    console.error("permanentDeleteClinic error:", error)
    return { success: false, error: error.message } 
  }
}

export async function renewSubscription(clinicId: string, daysToAdd: number) {
  try {
    const session = await auth()
    if (!session || session.user.role !== "SUPER_ADMIN") throw new Error("Unauthorized")

    const sub = await prisma.subscription.findUnique({ where: { clinicId } })
    if (!sub) return { success: false, error: "No subscription found" }

    const baseDate = sub.endDate && new Date(sub.endDate) > new Date() ? new Date(sub.endDate) : new Date()
    const newEndDate = new Date(baseDate)
    newEndDate.setDate(newEndDate.getDate() + daysToAdd)

    await prisma.subscription.update({
      where: { id: sub.id },
      data: { endDate: newEndDate, status: "ACTIVE" as any, cancelledAt: null }
    })

    await prisma.auditLog.create({
      data: { clinicId: "SYSTEM", userId: session.user.id, action: "SUBSCRIPTION_RENEWED", entityType: "SUBSCRIPTION", entityId: sub.id }
    })

    revalidatePath("/super-admin")
    return { success: true, newEndDate }
  } catch (error: any) { return { success: false, error: error.message } }
}

export async function getClinicHistory(clinicId: string) {
  try {
    await requireRole("SUPER_ADMIN")
    return await prisma.auditLog.findMany({
      where: { clinicId, action: { in: ["SUBSCRIPTION_RENEWED", "PLAN_ASSIGNED", "CLINIC_SUSPENDED", "CLINIC_ACTIVATED", "CLINIC_ARCHIVED", "CLINIC_PERMANENTLY_DELETED"] } },
      include: { user: { select: { name: true, email: true } } },
      orderBy: { createdAt: 'desc' }, take: 20
    })
  } catch (error) { return [] }
}

// ─── SUPPORT MODE ENHANCEMENTS ─────────────────────────────────
export async function getSupportModeClinicData(clinicId: string) {
  try {
    await requireRole("SUPER_ADMIN")
    const clinic = await prisma.clinic.findUnique({
      where: { id: clinicId },
      select: {
        id: true, name: true, owner: { select: { name: true, email: true } },
        subscription: { select: { status: true, plan: { select: { name: true } } } },
        _count: { select: { users: true, branches: true, patients: true, appointments: true } }
      }
    })
    if (!clinic) return null
    const lastActivity = await prisma.auditLog.findFirst({ where: { clinicId }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } })
    return { id: clinic.id, name: clinic.name, owner: clinic.owner, subscription: clinic.subscription, _count: clinic._count, diagnostics: { storageUsed: 0, lastActivity, failedJobs: 0, unpaidInvoices: 0 } }
  } catch (error) { return null }
}

export async function logSupportAction(clinicId: string, action: string, details?: string) {
  try {
    const session = await auth()
    if (!session || session.user.role !== "SUPER_ADMIN") return
    await prisma.auditLog.create({ data: { clinicId, userId: session.user.id, action: `SUPPORT_MODE_${action}`, entityType: "SUPPORT_SESSION", entityId: clinicId } })
  } catch (error) { console.error("Support log error:", error) }
}

// ─── SUPER ADMIN NOTIFICATIONS ─────────────────────────────────
export async function getSuperAdminNotifications() {
  try {
    await requireRole("SUPER_ADMIN")
    return await prisma.superAdminNotification.findMany({ include: { clinic: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take: 50 })
  } catch (error) { return [] }
}

export async function markNotificationRead(id: string) {
  await requireRole("SUPER_ADMIN")
  await prisma.superAdminNotification.update({ where: { id }, data: { isRead: true } })
  revalidatePath("/super-admin")
}

// ─── ANNOUNCEMENTS SYSTEM ──────────────────────────────
export async function getAnnouncements() {
  try {
    await requireRole("SUPER_ADMIN")
    return await prisma.announcement.findMany({
      where: { status: "ACTIVE" },
      orderBy: { createdAt: 'desc' },
      include: {
        createdByUser: { select: { name: true } }
      }
    })
  } catch (error) {
    return []
  }
}

export async function getClinicsForSelect() {
  try {
    await requireRole("SUPER_ADMIN")
    return await prisma.clinic.findMany({
      select: { id: true, name: true },
      orderBy: { name: "asc" }
    })
  } catch (error) {
    return []
  }
}

export async function getAnnouncementStats(announcementId: string) {
  try {
    await requireRole("SUPER_ADMIN")
    const totalClinics = await prisma.clinic.count({ where: { subscription: { status: "ACTIVE" } } })
    const readCount = await prisma.announcementRead.count({ where: { announcementId } })
    return { totalClinics, readCount, unreadCount: totalClinics - readCount }
  } catch (error) {
    return null
  }
}

export async function createAnnouncement(data: {
  title: string; message: string; type: "INFO" | "WARNING" | "CRITICAL";
  targetAll: boolean; targetClinicIds?: string[]; targetPlanIds?: string[];
}) {
  try {
    const session = await auth()
    if (!session || session.user.role !== "SUPER_ADMIN") throw new Error("Unauthorized")
    
    if (!data.title.trim() || !data.message.trim()) return { success: false, error: "Title and message are required" }

    const announcement = await prisma.announcement.create({ 
      data: {
        title: data.title, message: data.message, type: data.type,
        targetAll: data.targetAll, targetClinicIds: data.targetClinicIds || [],
        targetPlanIds: data.targetPlanIds || [], status: "ACTIVE",
        createdByUserId: session.user.id
      } 
    })

    // ✅ للـ System-level actions، نستخدم أول clinicID من targetClinicIds أو null
    const auditClinicId = data.targetClinicIds?.[0] || null
    if (auditClinicId) {
      await prisma.auditLog.create({
        data: { 
          clinicId: auditClinicId,  // ✅ بدلاً من "SYSTEM"
          userId: session.user.id, 
          action: "ANNOUNCEMENT_CREATED", 
          entityType: "ANNOUNCEMENT", 
          entityId: announcement.id 
        }
      })
    }

    revalidatePath("/super-admin")
    revalidatePath("/dashboard")
    
    return { success: true }
  } catch (error: any) {
    return { success: false, error: error.message || "Failed to create" }
  }
}

export async function updateAnnouncement(id: string, data: {
  title?: string; message?: string; type?: "INFO" | "WARNING" | "CRITICAL";
  targetAll?: boolean; targetClinicIds?: string[]; targetPlanIds?: string[];
}) {
  try {
    const session = await auth()
    if (!session || session.user.role !== "SUPER_ADMIN") throw new Error("Unauthorized")
    
    const existing = await prisma.announcement.findUnique({ where: { id } })
    if (!existing || existing.status !== "ACTIVE") return { success: false, error: "Can only edit active announcements" }

    await prisma.announcement.update({ where: { id }, data: data })
    
    // ✅ FIX: استخدام أول targetClinicId صالح
    const auditClinicId = data.targetClinicIds?.[0] || existing.targetClinicIds?.[0]
    if (auditClinicId) {
      await prisma.auditLog.create({
        data: { clinicId: auditClinicId, userId: session.user.id, action: "ANNOUNCEMENT_EDITED", entityType: "ANNOUNCEMENT", entityId: id }
      })
    }

    revalidatePath("/super-admin")
    revalidatePath("/dashboard")
    return { success: true }
  } catch (error: any) {
    return { success: false, error: error.message || "Failed to update" }
  }
}

export async function archiveAnnouncement(id: string) {
  try {
    const session = await auth()
    if (!session || session.user.role !== "SUPER_ADMIN") throw new Error("Unauthorized")
    
    const existing = await prisma.announcement.findUnique({ where: { id } })
    await prisma.announcement.update({ where: { id }, data: { status: "ARCHIVED" } })
    
    const auditClinicId = existing?.targetClinicIds?.[0]
    if (auditClinicId) {
      await prisma.auditLog.create({
        data: { clinicId: auditClinicId, userId: session.user.id, action: "ANNOUNCEMENT_ARCHIVED", entityType: "ANNOUNCEMENT", entityId: id }
      })
    }
    
    revalidatePath("/super-admin"); revalidatePath("/dashboard")
    return { success: true }
  } catch (error: any) {
    return { success: false, error: error.message || "Failed to archive" }
  }
}

export async function restoreAnnouncement(id: string) {
  try {
    const session = await auth()
    if (!session || session.user.role !== "SUPER_ADMIN") throw new Error("Unauthorized")
    
    const existing = await prisma.announcement.findUnique({ where: { id } })
    await prisma.announcement.update({ where: { id }, data: { status: "ACTIVE" } })
    
    const auditClinicId = existing?.targetClinicIds?.[0]
    if (auditClinicId) {
      await prisma.auditLog.create({
        data: { clinicId: auditClinicId, userId: session.user.id, action: "ANNOUNCEMENT_RESTORED", entityType: "ANNOUNCEMENT", entityId: id }
      })
    }
    
    revalidatePath("/super-admin"); revalidatePath("/dashboard")
    return { success: true }
  } catch (error: any) {
    return { success: false, error: error.message || "Failed to restore" }
  }
}

export async function deleteAnnouncement(id: string) {
  try {
    const session = await auth()
    if (!session || session.user.role !== "SUPER_ADMIN") throw new Error("Unauthorized")
    
    const existing = await prisma.announcement.findUnique({ where: { id } })
    await prisma.announcement.delete({ where: { id } })
    
    const auditClinicId = existing?.targetClinicIds?.[0]
    if (auditClinicId) {
      await prisma.auditLog.create({
        data: { clinicId: auditClinicId, userId: session.user.id, action: "ANNOUNCEMENT_DELETED", entityType: "ANNOUNCEMENT", entityId: id }
      })
    }
    
    revalidatePath("/super-admin"); revalidatePath("/dashboard")
    return { success: true }
  } catch (error: any) {
    return { success: false, error: error.message || "Failed to delete" }
  }
}

// ─── PLATFORM USAGE METRICS ────────────────────────────────────
export async function getPlatformUsageMetrics() {
  try {
    await requireRole("SUPER_ADMIN")
    
    const [attachmentCount, galleryCount, logoCount, attachmentSize, totalAppointments] = await Promise.all([
      prisma.attachment.count(),
      prisma.galleryItem.count(),
      prisma.clinic.count({ where: { logoUrl: { not: null } } }),
      prisma.attachment.aggregate({ _sum: { fileSize: true } }),
      prisma.appointment.count(),
    ])
    
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const dailyActiveUsers = (await prisma.auditLog.groupBy({
      by: ['userId'], where: { createdAt: { gte: yesterday } }
    })).length

    const totalBytes = attachmentSize._sum.fileSize || 0
    const totalMB = parseFloat((totalBytes / (1024 * 1024)).toFixed(2))

    return { 
      storageUsed: attachmentCount + galleryCount + logoCount,
      storageDetails: {
        medicalAttachments: attachmentCount,
        galleryImages: galleryCount,
        clinicLogos: logoCount,
        totalSizeMB: totalMB,
      },
      totalAppointments, 
      dailyActiveUsers,
      dbSize: "Calculated", 
      bandwidth: "N/A" 
    }
  } catch (error) {
    return null
  }
}