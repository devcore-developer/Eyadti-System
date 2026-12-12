"use client"

// src/components/patients/export-medical-report-button.tsx
// ── TASK 5 · PART 1 (spec §2/§6/§29) — Export / Preview the comprehensive
// Patient Medical Report from the existing Patient Details page.
//
// Uses the existing @react-pdf/renderer client pattern (same as the revenue
// report button): fetch clinical data via the dedicated server action, build the
// PDF in the browser, download or open a preview. Loading state + clear error
// feedback; no page UI ever leaks into the PDF.

import { useState } from "react"
import { pdf } from "@react-pdf/renderer"
import { FileDown, FileText, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { getPatientMedicalReportData } from "@/lib/actions/medical-report"
import { MedicalReportDocument } from "@/lib/pdf/medical-report-document"
import type { MedicalReportData } from "@/lib/actions/medical-report"

type Props = {
  patientId: string
  patientName: string
}

function safeFileName(name: string): string {
  return name.replace(/[^\p{L}\p{N} _-]/gu, "").trim().replace(/\s+/g, "-")
}

export function ExportMedicalReportButton({ patientId, patientName }: Props) {
  const [busy, setBusy] = useState<null | "download" | "preview">(null)

  async function buildBlob(): Promise<Blob> {
    const result = await getPatientMedicalReportData(patientId)
    if (!result.success || !result.data) {
      throw new Error(result.error || "Failed to prepare the medical report.")
    }
    const data = result.data as MedicalReportData

    // The clinic logo is a remote image; if it cannot be fetched for any reason,
    // retry once without it rather than failing the whole export (§6: "No broken logos").
    try {
      return await pdf(<MedicalReportDocument data={data} includeLogo />).toBlob()
    } catch {
      return await pdf(<MedicalReportDocument data={data} includeLogo={false} />).toBlob()
    }
  }

  async function handleDownload() {
    if (busy) return
    setBusy("download")
    try {
      const blob = await buildBlob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = `medical-report-${safeFileName(patientName)}-${new Date().toISOString().slice(0, 10)}.pdf`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
      toast.success("Medical report downloaded")
    } catch (error: any) {
      console.error("Medical report export failed:", error?.message)
      toast.error(error?.message || "Failed to generate the medical report.")
    } finally {
      setBusy(null)
    }
  }

  async function handlePreview() {
    if (busy) return
    setBusy("preview")
    try {
      const blob = await buildBlob()
      const url = URL.createObjectURL(blob)
      window.open(url, "_blank", "noopener")
      // Revoke later so the preview tab has time to load
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (error: any) {
      console.error("Medical report preview failed:", error?.message)
      toast.error(error?.message || "Failed to generate the medical report preview.")
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="inline-flex overflow-hidden rounded-xl border shadow-sm" role="group">
      <button
        type="button"
        onClick={handleDownload}
        disabled={busy !== null}
        className="inline-flex items-center gap-2 bg-white dark:bg-[#223247] px-4 py-2 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
      >
        {busy === "download" ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <FileDown className="h-3.5 w-3.5 text-[#6B9CFF]" />
        )}
        {busy === "download" ? "Preparing..." : "Export Medical Report"}
      </button>
      <button
        type="button"
        onClick={handlePreview}
        disabled={busy !== null}
        title="Preview the report in a new tab"
        aria-label="Preview medical report"
        className="inline-flex items-center gap-1 border-l bg-white dark:bg-[#223247] px-3 py-2 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-[#5BC0BE] disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
      >
        {busy === "preview" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
      </button>
    </div>
  )
}