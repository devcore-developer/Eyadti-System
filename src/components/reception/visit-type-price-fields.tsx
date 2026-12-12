"use client"

// src/components/reception/visit-type-price-fields.tsx
// ✨ TASK 4 (spec §14/§15/§16/§17): حقول "Visit Type + Price" في تدفق إنشاء
// الزيارة/الموعد عند الاستقبال.
//
// drop-in جوه فورم الزيارة الحالي (patient-visit-form) — بيتبعت كحقول form
// عادية وبيشتغل مع createPatientVisit مباشرة:
//   visitTypeId        ← نوع الزيارة المختار (من كتالوج العيادة النشط)
//   finalPrice         ← السعر النهائي (متعبّي تلقائيًا من الكتالوج — قابل للتعديل §16)
//   priceOverrideReason ← سبب تعديل السعر (اختياري — بيتحفظ للمراجعة §17)
//   visitType          ← اسم النوع (نفس الحقل القديم — عشان صيغة [Type] في الملاحظات تفضل شغالة)
//
// السيرفر (resolveVisitPrice) هو مصدر الحقيقة: بيتحقق إن النوع نشط وتابع
// للعيادة وبيقرأ السعر الافتراضي من الداتابيز حتى لو العميل بعّت حاجة تانية.
//
// لو العيادة لسه معملتش أنواع زيارات → بيرجع لحقل النص الحر القديم
// (سلوك legacy 100% بدون أي كسور).

import { useEffect, useMemo, useState } from "react"
import { Loader2, Wallet } from "lucide-react"
import { getActiveVisitTypesForBooking, type BookableVisitType } from "@/lib/actions/visit-types"

type Props = {
  /** قايمة جاهزة من السيرفر (اختياري — لو مبعوتش بيتجاب تلقائيًا) */
  visitTypes?: BookableVisitType[]
  currency?: string
  /** قيم مبدئية عند التعديل */
  defaultVisitTypeId?: string
  defaultFinalPrice?: string | number | null
}

export function VisitTypePriceFields({ visitTypes: initialTypes, currency = "", defaultVisitTypeId, defaultFinalPrice }: Props) {
  const [types, setTypes] = useState<BookableVisitType[]>(initialTypes || [])
  const [loading, setLoading] = useState(!initialTypes)
  const [selectedId, setSelectedId] = useState(defaultVisitTypeId || "")
  const [price, setPrice] = useState<string>(
    defaultFinalPrice !== null && defaultFinalPrice !== undefined ? String(defaultFinalPrice) : ""
  )
  const [editedPrice, setEditedPrice] = useState(false)
  const [overrideReason, setOverrideReason] = useState("")

  useEffect(() => {
    if (initialTypes) { setTypes(initialTypes); setLoading(false); return }
    let alive = true
    getActiveVisitTypesForBooking().then((res) => {
      if (!alive) return
      if (res.success && res.data) setTypes(res.data)
      setLoading(false)
    })
    return () => { alive = false }
  }, [initialTypes])

  const selected = useMemo(() => types.find((t) => t.id === selectedId) || null, [types, selectedId])

  function onSelect(id: string) {
    setSelectedId(id)
    const t = types.find((x) => x.id === id)
    // §15: السعر يظهر تلقائيًا أول ما النوع يتختار
    setPrice(t ? String(Number(t.defaultPrice)) : "")
    setEditedPrice(false)
    setOverrideReason("")
  }

  function onPriceChange(v: string) {
    setPrice(v)
    setEditedPrice(true)
  }

  const inputCls =
    "h-10 w-full rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#223247] px-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring"

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading visit types…
      </div>
    )
  }

  // Legacy fallback — عيادة من غير أنواع زيارات مخصصة: نفس سلوك النص الحر القديم
  if (types.length === 0) {
    return (
      <div className="rounded-xl border border-gray-200/70 dark:border-white/[0.06] p-4 space-y-2">
        <div className="flex items-center gap-2">
          <Wallet className="h-4 w-4 text-[#6B9CFF]" />
          <span className="text-sm font-semibold text-foreground">Visit Type</span>
        </div>
        <input
          name="visitType"
          placeholder="Examination / Consultation / Follow-up…"
          className={inputCls}
        />
        <p className="text-xs text-muted-foreground">
          Custom visit types with automatic pricing are not configured yet — set them up in Settings → Visit Types &amp; Fees.
        </p>
      </div>
    )
  }

  const showReason = editedPrice && selected !== null

  return (
    <div className="rounded-xl border border-gray-200/70 dark:border-white/[0.06] p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Wallet className="h-4 w-4 text-[#6B9CFF]" />
        <span className="text-sm font-semibold text-foreground">Visit Type &amp; Price</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-muted-foreground mb-1">Visit Type *</label>
          <select name="visitTypeId" value={selectedId} onChange={(e) => onSelect(e.target.value)} className={inputCls}>
            <option value="">Select a visit type…</option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}{t.nameAr ? ` — ${t.nameAr}` : ""}
              </option>
            ))}
          </select>
          {/* نفس الحقل القديم عشان صيغة الملاحظات [Type] تفضل شغالة بدون تعديل السيرفر */}
          <input type="hidden" name="visitType" value={selected?.name || ""} />
        </div>

        <div>
          <label className="block text-xs font-medium text-muted-foreground mb-1">
            Amount to Collect {currency ? `(${currency})` : ""} {selected && !editedPrice && <span className="font-normal">(default from "{selected.name}")</span>}
          </label>
          <input
            type="number"
            name="finalPrice"
            value={price}
            onChange={(e) => onPriceChange(e.target.value)}
            min={0}
            step="0.01"
            placeholder="0.00"
            disabled={!selectedId}
            className={inputCls + (editedPrice ? " ring-1 ring-amber-400/60" : "")}
          />
        </div>
      </div>

      {showReason && selected && (
        <div>
          <label className="block text-xs font-medium text-amber-600 dark:text-amber-400 mb-1">
            Price changed from the configured default ({String(Number(selected.defaultPrice))}{currency ? ` ${currency}` : ""}) — reason (optional, saved for audit)
          </label>
          <input
            name="priceOverrideReason"
            value={overrideReason}
            onChange={(e) => setOverrideReason(e.target.value)}
            maxLength={200}
            placeholder="Doctor granted a discount for this patient…"
            className={inputCls}
          />
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        The final price here is charged for this visit only — changing it does not alter the clinic&apos;s permanent default price.
      </p>
    </div>
  )
}