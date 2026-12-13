import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { listOnboardingRequests, getOnboardingStats } from "@/lib/actions/onboarding"
import { OnboardingClient } from "./onboarding-client"
import { ClipboardList } from "lucide-react"

export const dynamic = "force-dynamic"

export const metadata = {
  title: "Doctor Onboarding Requests — Nexora",
}

export default async function OnboardingRequestsPage() {
  const session = await auth()
  if (!session?.user) redirect("/login")
  if (session.user.role !== "SUPER_ADMIN") redirect("/dashboard")

  const [requests, stats] = await Promise.all([
    listOnboardingRequests(),
    getOnboardingStats(),
  ])

  return (
    <div className="min-h-[calc(100vh-6rem)] bg-gradient-to-b from-background via-background to-muted/20">
      <div className="max-w-[1600px] mx-auto px-6 md:px-8 py-8 space-y-6">
        {/* ── HEADER ── */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="p-3 rounded-2xl bg-[#6B9CFF]/10 border border-[#6B9CFF]/20">
              <ClipboardList className="h-6 w-6 text-[#6B9CFF]" />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-foreground">
                Doctor Onboarding Requests
              </h1>
              <p className="text-muted-foreground mt-1 text-sm max-w-2xl">
                Create secure onboarding links, share them with doctors manually, review their
                answers, then provision the real clinic account with credentials you set yourself.
                Submitting the questionnaire never creates an account or activates a clinic.
              </p>
            </div>
          </div>
        </div>

        <OnboardingClient initialRequests={requests} initialStats={stats} />
      </div>
    </div>
  )
}