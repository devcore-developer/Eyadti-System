"use client"

// src/components/settings/clinic-logo-upload.tsx
// ✨ TASK 4 (spec §24): رفع/استبدال/حذف لوجو العيادة مع معاينة فورية.
//
// - التحقق من النوع والحجم على العميل قبل الرفع (تجربة أسرع) + نفس التحقق
//   صارم على السيرفر في updateClinicLogo (PNG/JPEG/WEBP فقط، ≤400KB).
// - المعاينة بتشتغل من FileReader data URL — نفس الشكل اللي هيتخزن.
// - Light/Dark + responsive: المعاينة بتتحكم في أقصى ارتفاع مع object-contain.

import { useRef, useState, useTransition } from "react"
import { ImageUp, Loader2, Trash2 } from "lucide-react"
import { updateClinicLogo, removeClinicLogo } from "@/lib/actions/clinic-branding"

const MAX_BYTES = 400 * 1024
const ACCEPTED = ["image/png", "image/jpeg", "image/webp"]

type Props = {
  clinicName: string
  initialLogoUrl: string | null
}

export function ClinicLogoUpload({ clinicName, initialLogoUrl }: Props) {
  const [logoUrl, setLogoUrl] = useState<string | null>(initialLogoUrl)
  const [preview, setPreview] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [pending, startSaving] = useTransition()
  const fileRef = useRef<HTMLInputElement>(null)

  function pickFile(file: File | undefined) {
    setError(null)
    setNotice(null)
    if (!file) return

    if (!ACCEPTED.includes(file.type)) {
      setError("Unsupported format. Please upload a PNG, JPEG or WEBP image (SVG is not allowed).")
      return
    }
    if (file.size > MAX_BYTES) {
      setError(`Logo is too large (${Math.round(file.size / 1024)}KB). Maximum is 400KB — try downscaling the image.`)
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = String(reader.result || "")
      setPreview(dataUrl)
      startSaving(async () => {
        const res = await updateClinicLogo(dataUrl)
        if (!res.success) {
          setError(res.error || "Upload failed.")
          setPreview(null)
          return
        }
        setLogoUrl(dataUrl)
        setPreview(null)
        setNotice("Logo saved — it now appears on the clinic dashboard and prescriptions.")
      })
    }
    reader.onerror = () => setError("Could not read the selected file.")
    reader.readAsDataURL(file)
  }

  function onRemove() {
    setError(null)
    setNotice(null)
    startSaving(async () => {
      const res = await removeClinicLogo()
      if (!res.success) {
        setError(res.error || "Failed to remove logo.")
        return
      }
      setLogoUrl(null)
      setPreview(null)
      setNotice("Logo removed — the clean clinic-name header is used instead.")
    })
  }

  return (
    <div className="rounded-xl border border-gray-200/70 dark:border-white/[0.06] p-6 space-y-4">
      <div>
        <h2 className="text-lg font-bold text-foreground">Clinic Logo</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Appears on your clinic dashboard and on printed prescriptions. PNG / JPEG / WEBP, up to 400KB. Transparent PNG looks best.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-5">
        {/* Preview */}
        <div className="h-28 w-28 rounded-xl border border-gray-200 dark:border-white/[0.08] bg-gray-50/60 dark:bg-white/[0.03] flex items-center justify-center overflow-hidden shrink-0">
          {preview ? (
            <img src={preview} alt="Preview — uploading…" className="max-h-24 max-w-24 object-contain" />
          ) : logoUrl ? (
            <img src={logoUrl} alt={`${clinicName} logo`} className="max-h-24 max-w-24 object-contain" />
          ) : (
            <div className="h-16 w-16 rounded-lg bg-gray-100 dark:bg-white/[0.06] flex items-center justify-center">
              <span className="text-xl font-bold text-gray-800 dark:text-gray-200">
                {(clinicName || "C").trim().charAt(0).toUpperCase()}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={fileRef}
            type="file"
            accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              pickFile(e.target.files?.[0])
              e.target.value = ""
            }}
          />
          <button
            onClick={() => fileRef.current?.click()}
            disabled={pending}
            className="inline-flex items-center gap-2 rounded-xl bg-[#5BC0BE] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 active:scale-[0.98] disabled:opacity-60"
          >
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageUp className="h-4 w-4" />}
            {logoUrl ? "Replace Logo" : "Upload Logo"}
          </button>
          {logoUrl && (
            <button
              onClick={onRemove}
              disabled={pending}
              className="inline-flex items-center gap-2 rounded-xl border border-red-200 dark:border-red-400/20 px-4 py-2 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-400/[0.06] disabled:opacity-60"
            >
              <Trash2 className="h-4 w-4" /> Remove
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-400/20 bg-red-50 dark:bg-red-400/[0.06] px-4 py-2.5 text-sm text-red-600 dark:text-red-400">
          {error}
        </div>
      )}
      {notice && !error && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-400/20 bg-emerald-50 dark:bg-emerald-400/[0.06] px-4 py-2.5 text-sm text-emerald-700 dark:text-emerald-400">
          {notice}
        </div>
      )}
    </div>
  )
}