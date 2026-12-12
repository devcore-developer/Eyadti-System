// src/components/prescriptions/clinic-rx-header.tsx
// ✨ TASK 4 (spec §26/§27): هيدر الوصفة الطبية بلوجو العيادة.
//
// drop-in أعلى صفحة الوصفة/طباعة الوصفة الموجودة — من غير ما نلمس محتوى
// الوصفة نفسه (دكتور/مريض/تاريخ/أدوية/توقيع كلها زي ما هي).
// القواعد:
//   - اللوجو object-contain بارتفاع ثابت (h-16) — نسبة أبعاد محفوظة، مفيش
//     تمدد ولا قص ولا layout shift (§27).
//   - من غير لوجو → هيدر اسم العيادة النظيف الحالي (§27 no-logo fallback).
//   - الصورة data URL من ClinicSettings العيادة نفسها — مفيش broken URLs
//     ولا صور عيادة تانية (§30).
//   - ألوان/print-friendly: أبيض خلفية، حدود رفيعة، واضح في الطباعة وPDF.

type Props = {
  clinicName: string
  logoUrl?: string | null
  address?: string | null
  phone?: string | null
  email?: string | null
  website?: string | null
  taxNumber?: string | null
}

export function ClinicRxHeader({ clinicName, logoUrl, address, phone, email, website, taxNumber }: Props) {
  return (
    <div className="border-b-2 border-gray-800 pb-3 mb-4 print:break-inside-avoid">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={`${clinicName} logo`}
              // h-16 ثابت + object-contain = نسبة أبعاد محفوظة في المتصفح والطباعة وPDF
              className="h-16 w-16 object-contain shrink-0"
            />
          ) : (
            // no-logo fallback: مونوجرام اسم العيادة — نظيف وطباعي
            <div className="h-16 w-16 rounded-lg bg-gray-100 flex items-center justify-center shrink-0">
              <span className="text-xl font-bold text-gray-800">
                {(clinicName || "C").trim().charAt(0).toUpperCase()}
              </span>
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-gray-900 leading-tight truncate">{clinicName}</h1>
            {address && <p className="text-xs text-gray-600 mt-0.5">{address}</p>}
            {(phone || email) && (
              <p className="text-xs text-gray-600 mt-0.5">
                {phone}
                {phone && email ? " · " : ""}
                {email}
              </p>
            )}
            {(website || taxNumber) && (
              <p className="text-xs text-gray-500 mt-0.5">
                {website}
                {website && taxNumber ? " · " : ""}
                {taxNumber ? `Tax ID: ${taxNumber}` : ""}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}