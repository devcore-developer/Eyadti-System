// src/components/patients/patient-delete-button.tsx
"use client"

// ✨ TASK 1: قائمة الحذف المحسّنة.
// - المريض من بدون أي سجلات → تأكيد حذف نهائي عادي.
// - المريض له سجلات طبية/مالية → رسالة واضحة + أعداد السجلات الحقيقية
//   من الداتابيز + بديل "Archive Patient".
// - وفي وضع الأرشفة الزر بيتحول لـ Restore.
// نفس شكل الزر القديم في الجدول عشان الـ layout ما يتكسرش.

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { AlertTriangle, Archive, Loader2, Trash2 } from "lucide-react"
import {
  deletePatient,
  archivePatient,
  restorePatient,
  getPatientDeletionInfo,
} from "@/lib/actions/patients"
import { showSuccess, showError } from "@/components/shared/feedback-toast"

const ARCHIVE_MESSAGE =
  "This patient has associated medical or financial records and cannot be permanently deleted. You can archive this patient instead."

const COUNT_LABELS: Record<string, string> = {
  appointments: "Appointments",
  visits: "Visits",
  prescriptions: "Prescriptions",
  invoices: "Invoices",
  payments: "Payments",
  labOrders: "Lab Orders",
  labReports: "Lab Reports",
  attachments: "Attachments",
  bookings: "Online Bookings",
  galleryItems: "Gallery Items",
  allergies: "Allergies",
  medicalHistory: "Medical History Records",
  surgicalHistory: "Surgical History Records",
}

type DeletionInfo = {
  canHardDelete: boolean
  counts: Record<string, number>
}

type Props = {
  patientId: string
  patientName?: string
}

export function PatientDeleteButton({ patientId, patientName }: Props) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [isOpen, setIsOpen] = useState(false)
  const [info, setInfo] = useState<DeletionInfo | null>(null)
  const [loadingInfo, setLoadingInfo] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function openDialog() {
    setError(null)
    setInfo(null)
    setLoadingInfo(true)
    setIsOpen(true)
    startTransition(async () => {
      const result = await getPatientDeletionInfo(patientId)
      setLoadingInfo(false)
      if (!result.success || !result.data) {
        setError(result.error || "Failed to load patient info")
        return
      }
      setInfo(result.data)
    })
  }

  function handleDelete() {
    setError(null)
    startTransition(async () => {
      const result = await deletePatient(patientId)
      if (!result.success) {
        // لو الأعداد اتغيرت بين الفحص والحذف — نعرض رسالة الأرشفة بالأعداد الجديدة
        if (result.data && !result.data.canHardDelete) {
          setInfo({ canHardDelete: false, counts: result.data.counts as Record<string, number> })
        }
        setError(result.error || "Failed to delete")
        return
      }
      showSuccess("Patient Deleted", `${patientName || "The patient"} was permanently deleted.`)
      setIsOpen(false)
      router.refresh()
    })
  }

  function handleArchive() {
    setError(null)
    startTransition(async () => {
      const result = await archivePatient(patientId)
      if (!result.success) {
        setError(result.error || "Failed to archive")
        return
      }
      showSuccess("Patient Archived", `${patientName || "The patient"} was archived. Their history stays fully intact.`)
      setIsOpen(false)
      router.refresh()
    })
  }

  const relatedCounts = info
    ? Object.entries(info.counts).filter(([, count]) => count > 0)
    : []

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        className="text-red-600 hover:text-red-800"
      >
        Delete
      </button>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogContent className="sm:max-w-md">
        {loadingInfo ? (
          <div className="flex items-center justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : info?.canHardDelete ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-red-600">
                <Trash2 className="h-5 w-5" /> Delete Permanently?
              </DialogTitle>
              <DialogDescription>
                This will permanently delete {patientName ? <span className="font-semibold text-foreground">{patientName}</span> : "this patient"} and their profile.
                This action cannot be undone.
              </DialogDescription>
            </DialogHeader>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <DialogFooter>
              <Button variant="ghost" onClick={() => setIsOpen(false)} disabled={isPending}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={handleDelete} disabled={isPending}>
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                Delete Permanently
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-[#F4B860]">
                <AlertTriangle className="h-5 w-5" /> Cannot Permanently Delete
              </DialogTitle>
              <DialogDescription>{ARCHIVE_MESSAGE}</DialogDescription>
            </DialogHeader>

            {relatedCounts.length > 0 && (
              <div className="p-3 rounded-xl bg-muted/30 border border-border/50 space-y-1">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                  Associated records
                </p>
                {relatedCounts.map(([key, count]) => (
                  <div key={key} className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">{COUNT_LABELS[key] || key}</span>
                    <span className="font-semibold text-foreground">{count}</span>
                  </div>
                ))}
                <p className="text-xs text-muted-foreground pt-2">
                  All records stay intact when you archive.
                </p>
              </div>
            )}

            {error && <p className="text-sm text-red-600">{error}</p>}

            <DialogFooter>
              <Button variant="ghost" onClick={() => setIsOpen(false)} disabled={isPending}>
                Cancel
              </Button>
              <Button
                onClick={handleArchive}
                disabled={isPending}
                className="bg-[#6B9CFF] hover:bg-[#6B9CFF]/90 text-white"
              >
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Archive className="h-4 w-4" />}
                Archive Patient
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
      </Dialog>
    </>
  )
}

// ─── Restore Button (يظهر في وضع Archived Patients) ─────
export function PatientRestoreButton({ patientId }: { patientId: string }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  function handleRestore() {
    startTransition(async () => {
      const result = await restorePatient(patientId)
      if (!result.success) {
        showError("Restore Failed", result.error || "Failed to restore patient.")
        return
      }
      showSuccess("Patient Restored", "The patient is active again and back in the normal list.")
      router.refresh()
    })
  }

  return (
    <button
      type="button"
      onClick={handleRestore}
      disabled={isPending}
      className="text-emerald-600 hover:text-emerald-800 disabled:opacity-50"
    >
      {isPending ? "..." : "Restore"}
    </button>
  )
}