import { auth } from "@/lib/auth"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { Sidebar } from "@/components/dashboard/sidebar"
import { ClinicBrandLogo } from "@/components/dashboard/clinic-brand-logo" // ✨ TASK 4 (§25)
import { MobileNav } from "@/components/dashboard/mobile-nav"
import { NotificationBell } from "@/components/notifications/notification-bell"
import { CommandPalette } from "@/components/dashboard/command-palette"
import { UserProfileMenu } from "@/components/dashboard/user-profile-menu"
import { SupportModeBanner } from "@/components/super-admin/support-mode-banner"
import { prisma } from "@/lib/db"
import { getSelectedBranch } from "@/lib/actions/branch-context"
import { SubscriptionGuard } from "@/components/billing/subscription-guard"
import { cn } from "@/lib/utils"
import { getSupportModeClinicData } from "@/lib/actions/super-admin"
import { getFeatureAccess } from "@/lib/services/feature-gate"
// ── TASK 3: effective receptionist permission keys for the sidebar ──
import { getEffectiveUserPermissionList } from "@/lib/permissions/user-permissions"
// ✅ استيراد SessionProvider
import { SessionProvider } from "next-auth/react"

export const dynamic = 'force-dynamic'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await auth()
  
  if (!session?.user) {
    redirect("/login")
  }
  
  const cookieStore = await cookies()
  const supportClinicId = cookieStore.get('support_clinic_id')?.value
  const isSupportMode = session.user.role === 'SUPER_ADMIN' && !!supportClinicId

  const isSuperAdmin = session.user.role === 'SUPER_ADMIN'

  let supportData = null
  if (isSupportMode && supportClinicId) {
    supportData = await getSupportModeClinicData(supportClinicId)
  }

  const subscription = !isSuperAdmin || isSupportMode ? (session.user.clinicId 
    ? await prisma.subscription.findUnique({ 
        where: { clinicId: session.user.clinicId }, 
        select: { status: true, trialEndsAt: true, endDate: true, currentPeriodEnd: true } 
      }) 
    : null) : null

  // ── Use the proven getFeatureAccess from feature-gate.ts ──
  let features: Record<string, boolean> = session.user.clinicId
    ? await getFeatureAccess(session.user.clinicId) as Record<string, boolean>
    : {}

  // ─── [إضافة المختبر للـ Features] ───
  if (session.user.clinicId) {
    const labConfig = await prisma.laboratoryConfig.findUnique({
      where: { clinicId: session.user.clinicId },
      select: { isEnabled: true }
    });
    features.LABORATORY_MODULE = labConfig?.isEnabled || false;
  }
  // ──────────────────────────────────

  // ── TASK 3 (spec §22): load the effective permission keys of the receptionist
  // account so the sidebar reflects the individual configuration. Null for every
  // other role — their navigation is untouched.
  const receptionistPermissions =
    session.user.role === "RECEPTIONIST" && session.user.id
      ? await getEffectiveUserPermissionList(session.user.id)
      : null

  if (!isSupportMode && !isSuperAdmin && subscription?.status === "SUSPENDED") {
    redirect("/suspended")
  }

  const branches = session.user.clinicId 
    ? await prisma.branch.findMany({ 
        where: { clinicId: session.user.clinicId, isActive: true }, 
        select: { id: true, name: true, code: true },
        orderBy: { name: "asc" }
      }) 
    : []
    
  const selectedBranchId = await getSelectedBranch()
  const clinic = session.user.clinicId 
    ? await prisma.clinic.findUnique({ 
        where: { id: session.user.clinicId }, 
        select: { name: true } 
      }) 
    : null

  const selectedBranch = branches.find(b => b.id === selectedBranchId)

  // ✨ TASK 4 (§25): لوجو العيادة من إعدادات البراندنج بتاع نفس العيادة فقط —
  // Clinic A عمرها ما تشوف لوجو Clinic B (§30). السوبر أدمن من غير عيادة
  // أو من غير لوجو → fallback لوجو Nexora الحالي (البراندنج العالمي مش بيتأثر).
  const clinicBranding = session.user.clinicId
    ? await prisma.clinicSettings.findUnique({
        where: { clinicId: session.user.clinicId },
        select: { logoUrl: true },
      })
    : null
  const clinicLogoUrl = clinicBranding?.logoUrl || null

  return (
    // ✅ لف الكود بـ SessionProvider
    <SessionProvider>
      {isSupportMode && supportData && (
        <SupportModeBanner 
          clinicId={supportClinicId}
          clinicName={supportData.name}
          ownerName={supportData.owner?.name}
          planName={supportData.subscription?.plan?.name}
          branchCount={supportData._count.branches}
          doctorCount={supportData._count.users}
          patientCount={supportData._count.patients}
          storageUsed={supportData.diagnostics.storageUsed}
          lastActivity={supportData.diagnostics.lastActivity?.createdAt}
        />
      )}

      <div className={cn(
        "flex overflow-hidden bg-slate-50/50 dark:bg-[#0F172A] print:h-auto print:overflow-visible print:bg-white",
        "h-screen",
        isSupportMode && "pt-10" 
      )}>
        
        {/* ── Desktop Sidebar ── */}
        <div className="hidden lg:flex print:hidden">
          <Sidebar user={session.user} branches={branches} selectedBranchId={selectedBranchId} features={features} permissions={receptionistPermissions} clinicLogoUrl={clinicLogoUrl} />
        </div>
        
        <div className="flex flex-1 flex-col overflow-hidden min-w-0 print:overflow-visible">
          
          {/* ── Mobile Top Navbar ── */}
          <header className="lg:hidden print:hidden sticky top-0 z-40 h-16 border-b border-gray-200 dark:border-white/[0.06] bg-white dark:bg-[#17212F] px-4 flex items-center">
            <MobileNav clinicName={clinic?.name || "Nexora Clinic"}>
              <Sidebar user={session.user} branches={branches} selectedBranchId={selectedBranchId} isMobile features={features} permissions={receptionistPermissions} clinicLogoUrl={clinicLogoUrl} />
            </MobileNav>
            
            <div className="flex items-center gap-2 ms-3 min-w-0">
              <ClinicBrandLogo logoUrl={clinicLogoUrl} boxClass="h-[22px] w-[22px]" />
              <h1 className="text-[16px] font-semibold text-gray-900 dark:text-white truncate">{clinic?.name || "Nexora Clinic"}</h1>
            </div>

            <div className="flex items-center gap-3 ms-auto shrink-0">
              {session.user.id && session.user.clinicId && (
                <NotificationBell userId={session.user.id} clinicId={session.user.clinicId} />
              )}
              <UserProfileMenu 
                userName={session.user.name || "User"}
                userEmail={session.user.email || ""}
                userRole={session.user.role || ""}
                clinicName={isSupportMode ? `${supportData?.name || clinic?.name} (Support)` : (clinic?.name || "Clinic")}
                branchName={selectedBranch?.name}
              />
            </div>
          </header>

          {/* ── Desktop Header ── */}
          <header className="hidden lg:flex print:hidden h-16 border-b border-[rgba(148,163,184,0.1)] dark:border-[rgba(255,255,255,0.06)] bg-white/70 dark:bg-[#17212F]/70 backdrop-blur-xl px-6 items-center justify-between shadow-[0_2px_20px_rgba(100,116,139,0.04)] z-10">
            <div className="flex items-center gap-3 min-w-0">
              <span className="text-xs font-bold uppercase tracking-[0.2em] bg-gradient-to-r from-[#5BC0BE] to-[#6B9CFF] bg-clip-text text-transparent truncate">
                {isSupportMode ? `👁️ ${supportData?.name || clinic?.name} (Support Mode)` : (clinic?.name || "Nexora Clinic")}
              </span>
            </div>
            <div className="flex items-center gap-4 shrink-0">
              <div className="hidden xl:flex items-center gap-1 text-xs text-muted-foreground bg-slate-100/80 dark:bg-[#223247]/50 px-2.5 py-1.5 rounded-lg border border-[rgba(148,163,184,0.1)] shadow-sm">
                <span className="font-mono text-[10px]">⌘</span>
                <span className="font-mono text-[10px]">K</span>
              </div>
              {session.user.id && session.user.clinicId && (
                <NotificationBell userId={session.user.id} clinicId={session.user.clinicId} />
              )}
              <UserProfileMenu 
                userName={session.user.name || "User"}
                userEmail={session.user.email || ""}
                userRole={session.user.role || ""}
                clinicName={isSupportMode ? `${supportData?.name || clinic?.name} (Support)` : (clinic?.name || "Clinic")}
                branchName={selectedBranch?.name}
              />
            </div>
          </header>
          
          {/* ── Main Content ── */}
          <main className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 lg:p-8 print:p-0 print:overflow-visible print:bg-white pb-20 lg:pb-8">
            <div className="animate-fade-in-up print:animate-none max-w-[1400px] mx-auto">
              {isSupportMode || isSuperAdmin ? (
                children
              ) : (
                <SubscriptionGuard 
                  subscriptionStatus={subscription?.status || null}
                  operationalStatus="ACTIVE"
                  trialEndsAt={subscription?.trialEndsAt || null}
                  endDate={subscription?.currentPeriodEnd || null}
                >
                  {children}
                </SubscriptionGuard>
              )}
            </div>
          </main>
        </div>

        <CommandPalette />
      </div>
    </SessionProvider>
  )
}        