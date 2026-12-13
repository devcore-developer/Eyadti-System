import { redirect } from "next/navigation"
import { notFound } from "next/navigation"
import { auth } from "@/lib/auth"
import { getOnboardingRequestDetails } from "@/lib/actions/onboarding"
import { RequestDetailView } from "./request-detail"
import { onboardingDraftSchema, type OnboardingDraft } from "@/lib/validations/onboarding"

export const dynamic = "force-dynamic"

export default async function OnboardingRequestDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const session = await auth()
  if (!session?.user) redirect("/login")
  if (session.user.role !== "SUPER_ADMIN") redirect("/dashboard")

  const { id } = await params
  const request = await getOnboardingRequestDetails(id)
  if (!request) notFound()

  const draftParsed = onboardingDraftSchema.safeParse(request.draftData)
  const draft: OnboardingDraft | null = draftParsed.success
    ? (draftParsed.data as OnboardingDraft)
    : null

  return <RequestDetailView request={request} draft={draft} />
}