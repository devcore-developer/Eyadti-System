// src/components/dashboard/clinic-brand-logo.tsx
// ✨ TASK 4 (spec §25): لوجو العيادة في مساحة البراند بتاع الداشبورد.
//
// Server-safe component (من غير hooks) — بيشتغل في الـ sidebar والموبايل ناف.
// القواعد:
//   - object-contain + ثبات الأبعاد: مفيش أي تمدد للوجو (§25).
//   - fallback نظيف: من غير لوجو → لوجو Nexora الحالي زي ما هو.
//   - لوجو العيادة يبقى تابع للعيادة المسجل دخولها فقط (القيمة جاية من
//     ClinicSettings بتاع العيادة نفسها — §30).
//   - يشتغل مع PNG/JPEG/WEBP وشفافية PNG من غير أي خلفية إضافية.

type Props = {
  logoUrl?: string | null
  clinicName?: string | null
  /** ارتفاع الصندوق (object-contain جواه) — مثال: "h-10 w-10" أو "h-[22px] w-[22px]" */
  boxClass?: string
  /** فallback النظام عند عدم وجود لوجو */
  fallbackSrc?: string
  alt?: string
}

export function ClinicBrandLogo({
  logoUrl,
  clinicName,
  boxClass = "h-10 w-10",
  fallbackSrc = "/dashboard-logo.png",
  alt,
}: Props) {
  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt={alt || (clinicName ? `${clinicName} logo` : "Clinic logo")}
        className={`${boxClass} object-contain shrink-0`}
      />
    )
  }
  return (
    <img
      src={fallbackSrc}
      alt={alt || "Nexora"}
      className={`${boxClass} object-contain shrink-0`}
    />
  )
}