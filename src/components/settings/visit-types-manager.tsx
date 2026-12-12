"use client"

// src/components/settings/visit-types-manager.tsx
// ✨ TASK 4 (spec §10/§11): واجهة "Visit Types & Fees".
//
// - جدول: الاسم + الاسم العربي + السعر الافتراضي (بعملة العيادة) + الحالة + الترتيب + عدد الاستخدام التاريخي.
// - إنشاء/تعديل في dialog بسيط (بدون مكتبات جديدة).
// - تفعيل/إيقاف + ترتيب up/down + بحث فوري (§10).
// - الحذف مبيندهش السيرفر لو النوع مربوط بسجلات تاريخية — والرسالة بتقترح الإيقاف.
// - Light/Dark mode + responsive (table على الديسكتوب، كروت مترصة على الموبايل).

import { useMemo, useState, useTransition } from "react"
import {
  ArrowDown,
  ArrowUp,
  BadgeDollarSign,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react"
import {
  createVisitType,
  updateVisitType,
  deleteVisitType,
  setVisitTypeActive,
  moveVisitType,
  type ClinicVisitTypeRow,
} from "@/lib/actions/visit-types"

type Props = {
  initialTypes: ClinicVisitTypeRow[]
  currency: string
}

type DialogState =
  | { open: false }
  | { open: true; mode: "create" }
  | { open: true; mode: "edit"; row: ClinicVisitTypeRow }

function fmtPrice(n: number, currency: string): string {
  return `${n.toFixed(2).replace(/\.00$/, "")} ${currency}`
}

export function VisitTypesManager({ initialTypes, currency }: Props) {
  const [types, setTypes] = useState<ClinicVisitTypeRow[]>(initialTypes)
  const [query, setQuery] = useState("")
  const [dialog, setDialog] = useState<DialogState>({ open: false })
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [saving, startSaving] = useTransition()
  const [busyId, setBusyId] = useState<string | null>(null)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return types
    return types.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        (t.nameAr || "").toLowerCase().includes(q) ||
        (t.description || "").toLowerCase().includes(q)
    )
  }, [types, query])

  async function refresh() {
    const { getClinicVisitTypes } = await import("@/lib/actions/visit-types")
    const res = await getClinicVisitTypes()
    if (res.success && res.data) setTypes(res.data)
  }

  function onSubmit(formData: FormData) {
    setError(null)
    startSaving(async () => {
      const isEdit = dialog.open && dialog.mode === "edit"
      const res = isEdit
        ? await updateVisitType((dialog as any).row.id, formData)
        : await createVisitType(formData)
      if (!res.success) {
        setError(res.error || "Something went wrong.")
        return
      }
      setDialog({ open: false })
      setNotice(isEdit ? "Visit type updated." : "Visit type created.")
      await refresh()
    })
  }

  async function onToggle(row: ClinicVisitTypeRow) {
    setBusyId(row.id)
    setError(null)
    const res = await setVisitTypeActive(row.id, !row.isActive)
    setBusyId(null)
    if (!res.success) { setError(res.error || "Failed."); return }
    setNotice(row.isActive ? `"${row.name}" deactivated — hidden from new bookings, history intact.` : `"${row.name}" activated.`)
    await refresh()
  }

  async function onMove(row: ClinicVisitTypeRow, direction: "up" | "down") {
    setBusyId(row.id)
    setError(null)
    const res = await moveVisitType(row.id, direction)
    setBusyId(null)
    if (!res.success) { setError(res.error || "Failed."); return }
    await refresh()
  }

  async function onDelete(row: ClinicVisitTypeRow) {
    if (!confirm(`Delete "${row.name}"? If it is used by historical records the server will refuse and suggest deactivating it instead.`)) return
    setBusyId(row.id)
    setError(null)
    const res = await deleteVisitType(row.id)
    setBusyId(null)
    if (!res.success) { setError(res.error || "Failed."); return }
    setNotice(`"${row.name}" deleted.`)
    await refresh()
  }

  const inputCls =
    "h-10 w-full rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#223247] px-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring"

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Visit Types &amp; Fees</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Define the visit types your clinic offers and their default prices. Reception sees active types and can adjust the price per visit without changing these defaults.
          </p>
        </div>
        <button
          onClick={() => setDialog({ open: true, mode: "create" })}
          className="inline-flex items-center gap-2 rounded-xl bg-[#5BC0BE] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" /> New Visit Type
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search visit types…"
            className={`${inputCls} ps-9`}
          />
        </div>
        <span className="text-xs text-muted-foreground">
          {types.length} type{types.length === 1 ? "" : "s"} · currency: <span className="font-semibold">{currency}</span>
        </span>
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

      {/* Desktop table */}
      <div className="hidden md:block rounded-xl border border-gray-200/70 dark:border-white/[0.06] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 dark:bg-white/[0.03] text-muted-foreground">
                <th className="text-start font-medium px-4 py-3">Visit Type</th>
                <th className="text-start font-medium px-4 py-3">Default Price</th>
                <th className="text-start font-medium px-4 py-3">Status</th>
                <th className="text-start font-medium px-4 py-3">Used By</th>
                <th className="text-start font-medium px-4 py-3">Order</th>
                <th className="text-end font-medium px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    No visit types yet — create your clinic&apos;s first one (e.g. General Examination, Follow-up, Ultrasound…).
                  </td>
                </tr>
              )}
              {filtered.map((t) => (
                <tr key={t.id} className="border-t border-gray-100 dark:border-white/[0.04]">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-foreground">{t.name}</p>
                    {t.nameAr && <p className="text-xs text-muted-foreground">{t.nameAr}</p>}
                    {t.description && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{t.description}</p>}
                  </td>
                  <td className="px-4 py-3 font-mono">{fmtPrice(t.defaultPrice, currency)}</td>
                  <td className="px-4 py-3">
                    <span className={"inline-block px-2 py-0.5 rounded-md text-xs font-bold " + (t.isActive ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-gray-500/10 text-muted-foreground")}>
                      {t.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {t.appointmentsCount + t.visitsCount > 0
                      ? `${t.appointmentsCount + t.visitsCount} historical record(s)`
                      : "Not used yet"}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      <button onClick={() => onMove(t, "up")} disabled={busyId === t.id} className="rounded-md p-1.5 hover:bg-gray-100 dark:hover:bg-white/[0.06] disabled:opacity-40" title="Move up">
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button onClick={() => onMove(t, "down")} disabled={busyId === t.id} className="rounded-md p-1.5 hover:bg-gray-100 dark:hover:bg-white/[0.06] disabled:opacity-40" title="Move down">
                        <ArrowDown className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <button onClick={() => setDialog({ open: true, mode: "edit", row: t })} className="inline-flex items-center gap-1 rounded-lg border border-gray-200 dark:border-white/[0.08] px-2.5 py-1.5 text-xs font-medium hover:bg-gray-50 dark:hover:bg-white/[0.04]">
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </button>
                      <button onClick={() => onToggle(t)} disabled={busyId === t.id} className="inline-flex items-center gap-1 rounded-lg border border-gray-200 dark:border-white/[0.08] px-2.5 py-1.5 text-xs font-medium hover:bg-gray-50 dark:hover:bg-white/[0.04] disabled:opacity-50">
                        {busyId === t.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t.isActive ? "Deactivate" : "Activate"}
                      </button>
                      <button onClick={() => onDelete(t)} disabled={busyId === t.id} className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-400/20 px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-400/[0.06] disabled:opacity-50">
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile cards */}
      <div className="md:hidden space-y-3">
        {filtered.length === 0 && (
          <div className="rounded-xl border border-gray-200/70 dark:border-white/[0.06] px-4 py-8 text-center text-sm text-muted-foreground">
            No visit types yet.
          </div>
        )}
        {filtered.map((t) => (
          <div key={t.id} className="rounded-xl border border-gray-200/70 dark:border-white/[0.06] p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-foreground truncate">{t.name}</p>
                {t.nameAr && <p className="text-xs text-muted-foreground">{t.nameAr}</p>}
              </div>
              <span className={"shrink-0 inline-block px-2 py-0.5 rounded-md text-xs font-bold " + (t.isActive ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-gray-500/10 text-muted-foreground")}>
                {t.isActive ? "Active" : "Inactive"}
              </span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="inline-flex items-center gap-1 font-mono text-foreground">
                <BadgeDollarSign className="h-4 w-4 text-muted-foreground" /> {fmtPrice(t.defaultPrice, currency)}
              </span>
              <span className="text-xs text-muted-foreground">{t.appointmentsCount + t.visitsCount} record(s)</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <button onClick={() => setDialog({ open: true, mode: "edit", row: t })} className="rounded-lg border border-gray-200 dark:border-white/[0.08] px-2.5 py-1.5 text-xs font-medium">
                Edit
              </button>
              <button onClick={() => onToggle(t)} className="rounded-lg border border-gray-200 dark:border-white/[0.08] px-2.5 py-1.5 text-xs font-medium">
                {t.isActive ? "Deactivate" : "Activate"}
              </button>
              <button onClick={() => onMove(t, "up")} className="rounded-lg border border-gray-200 dark:border-white/[0.08] px-2.5 py-1.5 text-xs font-medium">
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button onClick={() => onMove(t, "down")} className="rounded-lg border border-gray-200 dark:border-white/[0.08] px-2.5 py-1.5 text-xs font-medium">
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button onClick={() => onDelete(t)} className="rounded-lg border border-red-200 dark:border-red-400/20 px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 ms-auto">
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Create / Edit dialog */}
      {dialog.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => !saving && setDialog({ open: false })}>
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#1B2838] border border-gray-200/70 dark:border-white/[0.06] shadow-xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-bold text-foreground">
              {dialog.mode === "create" ? "New Visit Type" : `Edit "${(dialog as any).row.name}"`}
            </h2>

            {error && (
              <div className="rounded-lg border border-red-200 dark:border-red-400/20 bg-red-50 dark:bg-red-400/[0.06] px-3 py-2 text-sm text-red-600 dark:text-red-400">
                {error}
              </div>
            )}

            <form action={onSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">Visit Type Name *</label>
                <input name="name" required maxLength={80} defaultValue={dialog.mode === "edit" ? (dialog as any).row.name : ""} className={inputCls} placeholder="General Examination" />
              </div>
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">Arabic Name (optional)</label>
                <input name="nameAr" maxLength={80} dir="rtl" defaultValue={dialog.mode === "edit" ? (dialog as any).row.nameAr || "" : ""} className={inputCls} placeholder="كشف عام" />
              </div>
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">Description (optional)</label>
                <input name="description" maxLength={300} defaultValue={dialog.mode === "edit" ? (dialog as any).row.description || "" : ""} className={inputCls} placeholder="Includes basic assessment…" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Default Price ({currency}) *</label>
                  <input name="defaultPrice" type="number" min={0} step="0.01" required defaultValue={dialog.mode === "edit" ? String((dialog as any).row.defaultPrice) : ""} className={inputCls} placeholder="300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Display Order</label>
                  <input name="sortOrder" type="number" min={0} step={1} defaultValue={dialog.mode === "edit" ? String((dialog as any).row.sortOrder) : ""} className={inputCls} placeholder="auto" />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm text-foreground">
                <input type="checkbox" name="isActive" value="true" defaultChecked={dialog.mode !== "edit" || (dialog as any).row.isActive} className="h-4 w-4 rounded border-gray-300" />
                Active (available for new bookings)
              </label>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={() => setDialog({ open: false })} className="rounded-xl border border-gray-200 dark:border-white/[0.08] px-4 py-2 text-sm font-medium">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-[#5BC0BE] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {dialog.mode === "create" ? "Create" : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}