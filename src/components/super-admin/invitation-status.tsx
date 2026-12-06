// src/components/super-admin/invitation-status.tsx
"use client"

// ✨ NEW (Task 2): حالة دعوات حسابات الفريق + إعادة الإرسال.
// بيظهر في صفحة تفاصيل العيادة (قسم Staff) وفي بانر النجاح بعد
// إنشاء العيادة. مفيش باسوردات ولا توكنات بتترسم هنا — بس الحالة،
// ولما السوبر أدمن يعمل Resend بنعرض الرابط الناتج للنسخ (مشاركة
// يدوية لو الإيميل مش متظبط) — الرابط بيتولد من جديد وبيرجع من
// أكشن السيرفر المخصص للسوبر أدمن بس.

import { useState, useTransition } from "react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { CheckCircle2, Copy, Loader2, MailWarning, RefreshCw } from "lucide-react"
import { resendInvitation } from "@/lib/actions/clinic-provisioning"
import { showSuccess, showError } from "@/components/shared/feedback-toast"
import { cn } from "@/lib/utils"

export type InvitationAccount = {
  id: string
  name: string
  email: string
  role: string
  activated: boolean
  hasPendingInvitation: boolean
  createdAt: Date | string
}

type Props = {
  accounts: InvitationAccount[]
  emailConfigured?: boolean
}

const ROLE_SECTIONS: { role: string; title: string }[] = [
  { role: "ADMIN", title: "Administrators" },
  { role: "DOCTOR", title: "Doctors" },
  { role: "RECEPTIONIST", title: "Receptionists" },
]

export function InvitationStatus({ accounts, emailConfigured }: Props) {
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [links, setLinks] = useState<Record<string, string>>({})
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [, startTransition] = useTransition()

  function handleResend(account: InvitationAccount) {
    setPendingId(account.id)
    startTransition(async () => {
      const result = await resendInvitation(account.id)
      setPendingId(null)
      if (!result.success || !result.data) {
        showError("Resend Failed", result.error || "Failed to resend invitation.")
        return
      }
      // نخزن الرابط للعرض/النسخ (الرابط بيظهر للسوبر أدمن فقط)
      setLinks((prev) => ({ ...prev, [account.id]: result.data!.invitationUrl }))
      if (result.data.delivery === "SENT") {
        showSuccess("Invitation Sent", `A new invitation was emailed to ${account.email}.`)
      } else if (result.data.delivery === "NOT_CONFIGURED") {
        showError("Email Not Configured", "RESEND_API_KEY is not set — copy the link below and share it manually.")
      } else {
        showError("Email Failed", "The email provider failed — copy the link below and share it manually.")
      }
    })
  }

  async function copyLink(account: InvitationAccount) {
    const url = links[account.id]
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      setCopiedId(account.id)
      setTimeout(() => setCopiedId(null), 2000)
    } catch {
      showError("Copy Failed", "Could not copy to clipboard.")
    }
  }

  if (accounts.length === 0) {
    return <p className="text-sm text-muted-foreground text-center py-4">No accounts yet.</p>
  }

  return (
    <div className="space-y-4">
      {!emailConfigured && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-[#F4B860]/5 border border-[#F4B860]/20 text-xs text-muted-foreground">
          <MailWarning className="h-4 w-4 text-[#F4B860] shrink-0 mt-0.5" />
          <span>
            Email delivery is not configured (RESEND_API_KEY missing). Use “Resend” to generate a fresh invitation link and share it manually.
          </span>
        </div>
      )}

      {ROLE_SECTIONS.map((section) => {
        const sectionAccounts = accounts.filter((a) => a.role === section.role)
        if (sectionAccounts.length === 0) return null
        return (
          <div key={section.role}>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
              {section.title} ({sectionAccounts.length})
            </p>
            <div className="space-y-2">
              {sectionAccounts.map((account) => (
                <div key={account.id} className="p-3 rounded-xl bg-muted/30 border border-border/50 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">{account.name}</p>
                      <p className="text-xs text-muted-foreground">{account.email}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {account.activated ? (
                        <Badge variant="outline" className="border-[#6BCB77]/30 text-[#6BCB77] bg-[#6BCB77]/10 text-[10px] gap-1">
                          <CheckCircle2 className="h-3 w-3" /> Activated
                        </Badge>
                      ) : account.hasPendingInvitation ? (
                        <Badge variant="outline" className="border-[#F4B860]/30 text-[#F4B860] bg-[#F4B860]/10 text-[10px]">
                          Invitation Pending
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="border-[#EF6B6B]/30 text-[#EF6B6B] bg-[#EF6B6B]/10 text-[10px]">
                          Not Activated
                        </Badge>
                      )}
                      {!account.activated && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 text-xs gap-1 rounded-lg"
                          disabled={pendingId === account.id}
                          onClick={() => handleResend(account)}
                        >
                          {pendingId === account.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3 w-3" />
                          )}
                          Resend
                        </Button>
                      )}
                    </div>
                  </div>

                  {links[account.id] && !account.activated && (
                    <div className="flex items-center gap-2 pl-1">
                      <input
                        readOnly
                        value={links[account.id]}
                        onFocus={(e) => e.currentTarget.select()}
                        className="h-8 flex-1 min-w-0 rounded-lg border border-input bg-background px-2 text-xs font-mono text-muted-foreground"
                      />
                      <Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={() => copyLink(account)}>
                        <Copy className={cn("h-3 w-3", copiedId === account.id && "text-[#6BCB77]")} />
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}
