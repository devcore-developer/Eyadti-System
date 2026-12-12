// lib/features/nav-filter.ts
// ✨ TASK 2 (§25): الفلترة النقية للقايمة — **client-safe 100%**.
//
// ليه ملف منفصل؟ nav.ts بيجيب الحالة من المحرك (getEffectiveFeatures →
// prisma) فلو component عميل عمل منه import كان هيحاول يسحب prisma في
// bundle المتصفح ويكسر البيلد. الملف ده بيعتمد على الكتالوج البحت بس
// (بيانات ثابتة من غير أي server imports) فبيشتغل آمن في الاتنين:
//   - server components (اللِّيآوت، السايدبار السيرفر)
//   - client components (السايدبار اللي بيستقبل effectiveFeatures كـ prop)

import { FEATURES } from "@/lib/features/catalog"

// خريطة مسار → ميزة بتتبني مرة واحدة عند التحميل من الكتالوج.
// أي ميزة routes بتاعها فاضي = مش بتخفي حاجة من القايمة (مش مقيّدة لسه).
const ROUTE_TO_FEATURE = (() => {
  const map = new Map<string, string>()
  for (const f of FEATURES) {
    for (const route of f.routes) map.set(route, f.key)
  }
  return map
})()

/**
 * مفتاح ميزة المسار: تطابق مباشر، أو مسار أعمق تحت صفحة أساسية
 * (/patients/new و /patients/edit/123 بيحكمهم ميزة /patients).
 * بيرجّع null للعناصر غير المقيّدة بميزة — دي بتفضل ظاهرة دايمًا.
 */
export function featureKeyForPath(path: string): string | null {
  const exact = ROUTE_TO_FEATURE.get(path)
  if (exact) return exact
  for (const [route, key] of ROUTE_TO_FEATURE) {
    if (path.startsWith(route + "/")) return key
  }
  return null
}

/**
 * الفلترة النقية — لما يكون عندك الـ effective set جاهز.
 * ⚠️ fail-open بطبيعتها: دي UI بس — الحماية الفعلية fail-closed في
 * الصفحات (clinicFeatureGate) والأكشنز (assertClinicFeature) — §20/§25 طبقتين.
 */
export function filterNavByFeatureSet<T extends { href: string }>(
  items: T[],
  effective: Set<string>
): T[] {
  return items.filter((item) => {
    const key = featureKeyForPath(item.href)
    if (!key) return true // مش مربوط بميزة — ظاهر دايمًا
    return effective.has(key)
  })
}

/** نفس الفلترة للقايم الشجرية (عناصر فيها children) — بتفلتر كل المستويات. */
export function filterNavTreeByFeatureSet<T extends { href: string; children?: T[] }>(
  items: T[],
  effective: Set<string>
): T[] {
  return items
    .map((item) => ({
      ...item,
      children: item.children ? filterNavTreeByFeatureSet(item.children, effective) : undefined,
    }))
    .filter((item) => {
      const key = featureKeyForPath(item.href)
      if (!key) return true
      return effective.has(key)
    })
}