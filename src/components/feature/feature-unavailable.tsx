// src/components/feature-unavailable.tsx
// ✨ TASK 2 (§25) — hotfix: الحالة الموحّدة لصفحة ميزتها مطفية.
// نسخة مستقلة تمامًا (self-contained): مفيش أي استيراد من كتالوج الميزات
// (@/lib/features/catalog) — لو الكتالوج مش موجود في المشروع، الملف ده
// بيترجم عادي من غير ما يكسر حاجة. الاعتماد الوحيد: lucide-react.
//
// الاستخدام (زي ما هوي بالظبط في feature-gate وصفحات المريض):
//   <FeatureUnavailable featureKey="PATIENTS" />
//
// ملاحظة أمنية: ده تحسين تجربة مستخدم بس — الحماية الفعلية في حراس
// الصفحات والأكشنز (§20) لأن الـ UI ممكن يتتجاوز بمكتبات HTTP مباشرة.

import { Lock } from "lucide-react"

type Props = {
  /** مفتاح الميزة من الكتالوج — لو مبعوت بنعرض رسالة عامة */
  featureKey?: string
  title?: string
  message?: string
}

export function FeatureUnavailable({ featureKey, title, message }: Props) {
  const heading = title || "Feature not available"
  const desc = message
    || "This capability is currently turned off for your clinic — its pages and actions are disabled until it is enabled."

  return (
    <div className="premium-card p-10 text-center animate-fade max-w-xl mx-auto">
      <div className="mx-auto h-16 w-16 rounded-2xl bg-[#A78BFA]/10 border border-[#A78BFA]/20 flex items-center justify-center">
        <Lock className="h-7 w-7 text-[#A78BFA]" />
      </div>
      <h2 className="mt-5 text-lg font-bold text-foreground">{heading}</h2>
      {featureKey && (
        <p className="mt-1 text-xs font-mono tracking-wide text-muted-foreground" dir="ltr">
          Feature key: {featureKey}
        </p>
      )}
      <p className="mt-3 text-sm text-muted-foreground leading-relaxed">{desc}</p>
      <p className="mt-4 text-xs text-muted-foreground">
        If you believe this feature should be part of your plan, contact the Nexora platform team or your clinic administrator.
      </p>
    </div>
  )
}