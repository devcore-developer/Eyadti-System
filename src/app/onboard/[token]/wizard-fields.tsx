"use client"

// src/app/onboard/[token]/wizard-fields.tsx
//
// Shared form field components for the public onboarding wizard.
// Every field is optional by contract: the "Optional" badge is always shown,
// and empty values are persisted as empty (never pre-filled with assumptions).

import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { t, type Lang, type StringKey } from "./wizard-localization"
import { Trash2, Plus } from "lucide-react"
import { cn } from "@/lib/utils"

export function OptionalBadge({ lang }: { lang: Lang }) {
  return (
    <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200">
      {t("optionalBadge", lang)}
    </span>
  )
}

export function FieldLabel({ lang, htmlFor, children }: { lang: Lang; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 mb-1.5">
      <Label htmlFor={htmlFor} className="text-[13px] font-semibold text-slate-700">{children}</Label>
      <OptionalBadge lang={lang} />
    </div>
  )
}

export function TextField({
  lang, id, value, onChange, placeholder, type = "text", dir,
}: {
  lang: Lang
  id: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  type?: string
  dir?: "ltr" | "rtl"
}) {
  return (
    <div>
      <FieldLabel lang={lang} htmlFor={id}>{t(id as StringKey, lang) !== id ? t(id as StringKey, lang) : id}</FieldLabel>
      <Input
        id={id}
        type={type}
        dir={dir}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-11 rounded-[14px] bg-white"
      />
    </div>
  )
}

export function TextAreaField({
  lang, id, value, onChange, placeholder, rows = 3,
}: {
  lang: Lang
  id: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  rows?: number
}) {
  return (
    <div>
      <FieldLabel lang={lang} htmlFor={id}>{t(id as StringKey, lang) !== id ? t(id as StringKey, lang) : id}</FieldLabel>
      <textarea
        id={id}
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="flex w-full rounded-[14px] border border-input bg-white px-4 py-3 text-sm shadow-sm placeholder:text-slate-400 focus:outline-none focus:border-[#6B9CFF] focus:shadow-[0_0_0_4px_rgba(107,156,255,0.12)] transition-all"
      />
    </div>
  )
}

export function SwitchRow({
  lang, id, label, checked, onChange,
}: {
  lang: Lang
  id: string
  label: string
  checked: boolean | null | undefined
  onChange: (v: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between p-4 rounded-2xl bg-white border border-slate-100">
      <div>
        <p className="text-sm font-semibold text-slate-700">{label}</p>
        <OptionalBadge lang={lang} />
      </div>
      <Switch checked={!!checked} onCheckedChange={onChange} />
    </div>
  )
}

export function ColorField({
  lang, id, label, value, onChange,
}: {
  lang: Lang
  id: string
  label: string
  value: string
  onChange: (v: string) => void
}) {
  return (
    <div>
      <FieldLabel lang={lang} htmlFor={id}>{label}</FieldLabel>
      <div className="flex items-center gap-3">
        <input
          id={id}
          type="color"
          value={value || "#5BC0BE"}
          onChange={(e) => onChange(e.target.value)}
          className="h-11 w-14 rounded-xl border border-slate-200 bg-white cursor-pointer p-1"
        />
        <Input dir="ltr" value={value} onChange={(e) => onChange(e.target.value)} placeholder="#5BC0BE" className="h-11 rounded-[14px] font-mono bg-white" />
      </div>
    </div>
  )
}

export function DayRow({
  lang, dayIndex, isClosed, startTime, endTime, onToggle, onTimeChange,
}: {
  lang: Lang
  dayIndex: number
  isClosed: boolean
  startTime: string
  endTime: string
  onToggle: (closed: boolean) => void
  onTimeChange: (field: "startTime" | "endTime", v: string) => void
}) {
  const days = t("daysShort", lang) as unknown as string[]
  return (
    <div className={cn("flex flex-wrap items-center gap-3 p-4 rounded-2xl border transition-all", isClosed ? "bg-slate-50 border-slate-100" : "bg-white border-slate-200")}>
      <div className="flex items-center gap-3 min-w-[130px]">
        <Switch checked={!isClosed} onCheckedChange={(v) => onToggle(!v)} />
        <span className={cn("text-sm font-bold", isClosed ? "text-slate-400" : "text-slate-700")}>
          {days[dayIndex]}
        </span>
      </div>
      {!isClosed && (
        <div className="flex items-center gap-2 flex-1">
          <span className="text-xs font-semibold text-slate-400">{t("f_from", lang)}</span>
          <input
            type="time"
            dir="ltr"
            value={startTime}
            onChange={(e) => onTimeChange("startTime", e.target.value)}
            className="h-9 rounded-lg border border-slate-200 px-2 text-sm bg-white focus:outline-none focus:border-[#6B9CFF]"
          />
          <span className="text-xs font-semibold text-slate-400">{t("f_to", lang)}</span>
          <input
            type="time"
            dir="ltr"
            value={endTime}
            onChange={(e) => onTimeChange("endTime", e.target.value)}
            className="h-9 rounded-lg border border-slate-200 px-2 text-sm bg-white focus:outline-none focus:border-[#6B9CFF]"
          />
        </div>
      )}
      {isClosed && <span className="text-xs font-semibold text-slate-400 ms-auto">{t("f_closed", lang)}</span>}
    </div>
  )
}

export function ServiceRow({
  lang, index, item, onChange, onRemove,
}: {
  lang: Lang
  index: number
  item: { name: string; category: string; price: string }
  onChange: (field: "name" | "category" | "price", v: string) => void
  onRemove: () => void
}) {
  return (
    <div className="flex flex-wrap items-end gap-2 p-4 rounded-2xl bg-white border border-slate-100">
      <div className="flex-1 min-w-[160px]">
        <Label className="text-xs font-semibold text-slate-500">{t("f_serviceName", lang)}</Label>
        <Input value={item.name} onChange={(e) => onChange("name", e.target.value)} placeholder={t("servicesHint", lang)} className="mt-1 h-10 bg-white" />
      </div>
      <div className="w-[130px]">
        <Label className="text-xs font-semibold text-slate-500">{t("f_category", lang)}</Label>
        <Input value={item.category} onChange={(e) => onChange("category", e.target.value)} className="mt-1 h-10 bg-white" />
      </div>
      <div className="w-[120px]">
        <Label className="text-xs font-semibold text-slate-500">{t("f_price", lang)}</Label>
        <Input dir="ltr" value={item.price} onChange={(e) => onChange("price", e.target.value)} className="mt-1 h-10 bg-white" />
      </div>
      <Button type="button" variant="ghost" size="icon" className="h-10 w-10 text-slate-400 hover:text-[#EF6B6B]" onClick={onRemove} aria-label={t("removeService", lang)}>
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  )
}

export function StaffRow({
  lang, index, item, onChange, onRemove,
}: {
  lang: Lang
  index: number
  item: { role: string; count: string; name: string }
  onChange: (field: "role" | "count" | "name", v: string) => void
  onRemove: () => void
}) {
  return (
    <div className="flex flex-wrap items-end gap-2 p-4 rounded-2xl bg-white border border-slate-100">
      <div className="flex-1 min-w-[140px]">
        <Label className="text-xs font-semibold text-slate-500">{t("f_role", lang)}</Label>
        <Input value={item.role} onChange={(e) => onChange("role", e.target.value)} placeholder={t("rolesPlaceholder", lang)} className="mt-1 h-10 bg-white" />
      </div>
      <div className="w-[90px]">
        <Label className="text-xs font-semibold text-slate-500">{t("f_count", lang)}</Label>
        <Input dir="ltr" value={item.count} onChange={(e) => onChange("count", e.target.value)} className="mt-1 h-10 bg-white" />
      </div>
      <div className="flex-1 min-w-[140px]">
        <Label className="text-xs font-semibold text-slate-500">{t("f_memberName", lang)}</Label>
        <Input value={item.name} onChange={(e) => onChange("name", e.target.value)} className="mt-1 h-10 bg-white" />
      </div>
      <Button type="button" variant="ghost" size="icon" className="h-10 w-10 text-slate-400 hover:text-[#EF6B6B]" onClick={onRemove} aria-label={t("removeService", lang)}>
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  )
}

export function AddRowButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full py-3 rounded-2xl border-2 border-dashed border-slate-200 text-sm font-semibold text-slate-500 hover:border-[#6B9CFF]/50 hover:text-[#6B9CFF] hover:bg-[#6B9CFF]/5 transition-all flex items-center justify-center gap-2"
    >
      <Plus className="w-4 h-4" /> {label}
    </button>
  )
}