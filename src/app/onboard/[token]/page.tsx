// src/app/onboard/[token]/page.tsx
//
// Public Doctor Onboarding Portal entry point.
// - No session required: access is granted ONLY by the secret token in the URL.
// - The token is validated server-side on every load (format + SHA-256 lookup
//   + expiry + revocation) before anything is rendered.
// - States: valid+editable → wizard; submitted/review/approved → read-only
//   status view; activated → success view; invalid/expired/revoked → error view.
// - No clinic or user records are exposed here.

import type { Metadata } from "next"
import { Cairo } from "next/font/google"
import { Lock, Clock, ShieldOff, CheckCircle2, FileSearch, PartyPopper, ExternalLink } from "lucide-react"
import { resolveOnboardingAccess } from "@/lib/actions/onboarding-public"
import { isValidTokenFormat } from "@/lib/services/onboarding-security"
import { OnboardingWizard } from "./onboarding-wizard"
import type { Lang } from "./wizard-localization"
import Link from "next/link"

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  variable: "--font-cairo",
  display: "swap",
})

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Doctor Onboarding — Nexora",
  robots: { index: false, follow: false }, // never let search engines index secure links
}

function StateScreen({
  tone,
  icon: Icon,
  title,
  description,
  lang,
}: {
  tone: "error" | "success"
  icon: React.ElementType
  title: string
  description: string
  lang: Lang
}) {
  return (
    <div className="min-h-screen flex items-center justify-center px-4" style={{ background: "linear-gradient(180deg, #F7FBFF 0%, #EEF6FF 100%)" }}>
      <div className="max-w-md w-full text-center space-y-5">
        <div className="flex items-center justify-center gap-3">
          {/* The real Nexora logo — same asset used across the product */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/dashboard-logo.png" alt="Nexora" className="w-9 h-9 rounded-xl object-contain" />
          <span className="text-sm font-extrabold text-slate-800">Nexora</span>
        </div>
        <div
          className={`w-16 h-16 mx-auto rounded-2xl flex items-center justify-center ${
            tone === "error" ? "bg-gradient-to-br from-slate-400 to-slate-600" : "bg-gradient-to-br from-emerald-400 to-emerald-600"
          }`}
        >
          <Icon className="w-8 h-8 text-white" />
        </div>
        <h1 className="text-xl font-extrabold text-slate-900">{title}</h1>
        <p className="text-sm text-slate-500 leading-relaxed">{description}</p>
        {tone === "success" && (
          <Link
            href="/login"
            className="inline-flex items-center gap-2 px-5 h-11 rounded-xl bg-gradient-to-br from-[#5BC0BE] to-[#6B9CFF] text-white text-sm font-bold hover:-translate-y-0.5 transition-transform"
          >
            {lang === "ar" ? "صفحة الدخول" : "Login page"} <ExternalLink className="w-4 h-4" />
          </Link>
        )}
        <p className="text-[11px] text-slate-300 font-semibold pt-4">Powered by Nexora Clinic Management</p>
      </div>
    </div>
  )
}

export default async function OnboardPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params

  // Reject malformed tokens instantly (no DB round-trip, no info leak)
  if (!token || !isValidTokenFormat(token)) {
    return (
      <div className={cairo.variable}>
        <StateScreen
          tone="error"
          icon={Lock}
          title="Invalid link"
          description="This onboarding link is invalid. Please check the link you received from the Nexora team."
          lang="ar"
        />
      </div>
    )
  }

  const access = await resolveOnboardingAccess(token)

  if (!access.ok) {
    const screens = {
      INVALID: {
        icon: Lock,
        titleAr: "الرابط غير صحيح",
        descAr: "هذا الرابط غير صحيح أو لم يعد صالحاً. اطلب رابط جديد من فريق Nexora.",
        titleEn: "Invalid link",
        descEn: "This link is invalid. Please ask the Nexora team for a new one.",
      },
      EXPIRED: {
        icon: Clock,
        titleAr: "انتهت صلاحية الرابط",
        descAr: "صلاحية هذا الرابط انتهت. تواصل مع فريق Nexora لإنشاء رابط جديد — تقدمك المحفوظ لن يضيع.",
        titleEn: "Link expired",
        descEn: "This link has expired. Contact the Nexora team for a fresh one — your saved progress is kept.",
      },
      REVOKED: {
        icon: ShieldOff,
        titleAr: "تم إلغاء الرابط",
        descAr: "تم إلغاء هذا الرابط. تواصل مع فريق Nexora للحصول على رابط بديل.",
        titleEn: "Link revoked",
        descEn: "This link was revoked. Contact the Nexora team for a replacement.",
      },
      ACTIVATED: {
        icon: PartyPopper,
        titleAr: "حسابك جاهز!",
        descAr: "عيادتك اتنشأت على Nexora وبيانات الدخول هتوصلك من فريق Nexora مباشرة.",
        titleEn: "Your account is ready!",
        descEn: "Your clinic was created on Nexora. Your credentials will be handed to you by the Nexora team.",
        success: true as const,
      },
    } as const

    const cfg = screens[access.reason]
    const lang: Lang = "ar" // default to Arabic for the public portal
    return (
      <div className={cairo.variable}>
        <StateScreen
          tone={"success" in cfg && cfg.success ? "success" : "error"}
          icon={cfg.icon}
          title={lang === "ar" ? cfg.titleAr : cfg.titleEn}
          description={lang === "ar" ? cfg.descAr : cfg.descEn}
          lang={lang}
        />
      </div>
    )
  }

  /* ── Read-only status views (after submission) ── */
  if (access.status !== "NOT_STARTED" && access.status !== "IN_PROGRESS") {
    const lang: Lang = "ar"
    const views: Record<string, { icon: React.ElementType; title: string; desc: string }> = {
      SUBMITTED: {
        icon: FileSearch,
        title: lang === "ar" ? "استبيانك اتبعت بالفعل" : "Already submitted",
        desc: lang === "ar"
          ? "إجاباتك وصلت وفريق Nexora شغال عليها. لو محتاج تعدل حاجة تواصل مع الفريق."
          : "Your answers were received and are being handled. Contact the team for any change.",
      },
      SUBMITTED_INCOMPLETE: {
        icon: FileSearch,
        title: lang === "ar" ? "استبيانك اتبعت (غير مكتمل)" : "Submitted (incomplete)",
        desc: lang === "ar"
          ? "استبيانك وصل وبعض الأقسام فاضية — الفريق هيكمل معاك كل حاجة أثناء المراجعة."
          : "Your questionnaire arrived with some sections empty — the team will complete them with you during review.",
      },
      UNDER_REVIEW: {
        icon: FileSearch,
        title: lang === "ar" ? "تحت المراجعة" : "Under review",
        desc: lang === "ar"
          ? "فريق Nexora بيراجع إجاباتك دلوقتي وهايتواصل معاك قريباً."
          : "The Nexora team is reviewing your answers and will contact you soon.",
      },
      APPROVED: {
        icon: CheckCircle2,
        title: lang === "ar" ? "تمت الموافقة" : "Approved",
        desc: lang === "ar"
          ? "طلبك اتقبل وبنرتب آخر خطوات إنشاء حسابك."
          : "Your request was approved — final account setup is in progress.",
      },
      ACTIVATED: {
        icon: PartyPopper,
        title: lang === "ar" ? "حسابك جاهز!" : "Your account is ready!",
        desc: lang === "ar"
          ? "عيادتك اتنشأت على Nexora وبيانات الدخول هتوصلك من فريق Nexora مباشرة."
          : "Your clinic was created on Nexora. Your credentials will be handed to you by the Nexora team.",
      },
    }
    const view = views[access.status] || views.SUBMITTED
    return (
      <div className={cairo.variable}>
        <StateScreen
          tone={access.status === "ACTIVATED" ? "success" : "error"}
          icon={view.icon}
          title={view.title}
          description={`${view.desc} (${access.completionPercent}% ${lang === "ar" ? "مكتمل" : "complete"})`}
          lang={lang}
        />
      </div>
    )
  }

  /* ── Editable wizard ── */
  return (
    <div className={`${cairo.variable} font-sans`}>
      <OnboardingWizard
        token={token}
        doctorName={access.doctorName}
        initialDraft={access.draft}
        initialStep={access.currentStep}
        initialMaxStep={access.maxStepReached}
        expiresAt={access.expiresAt}
      />
    </div>
  )
}