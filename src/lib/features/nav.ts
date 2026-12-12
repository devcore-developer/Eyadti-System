// lib/features/nav.ts
// ✨ TASK 2 (§25): فلترة قايمة السايدبار حسب الميزات الفعالة للعيادة — **server side**.
//
// الفصل بتعمد: الدوال النقية (اللي مش بتلمس الداتابيز) عايشة في
// nav-filter.ts عشان السايدبار الـ client يعمل منها import بأمان
// من غير ما يسحب prisma في الـ bundle. الملف ده للنسخة اللي بتجيب
// الحالة بنفسها من المحرك (مع الكاش).
//
// ⚠️ ملاحظة أمنية مقصودة: filterNavByFeatures **fail-open** (لو فشل حساب
// الحالة بنسيب القايمة زي ما هي) — لأن ده UI بس. الحماية الفعلية
// fail-closed في الصفحات (clinicFeatureGate / clinicHasFeature) والأكشنز
// (assertClinicFeature) — فحتى لو عنصر ظهر بالغلط، الصفحة نفسها مقفولة.
//
// الاستخدام (server component أو layout):
//   import { filterNavByFeatures } from "@/lib/features/nav"
//   const visibleItems = await filterNavByFeatures(clinicId, NAV_ITEMS)

import { getEffectiveFeatures } from "@/lib/features/entitlements"
import { filterNavByFeatureSet } from "@/lib/features/nav-filter"

// إعادة تصدير الدوال النقية عشان أي import قديم من nav.ts يفضل شغال
export {
  featureKeyForPath,
  filterNavByFeatureSet,
  filterNavTreeByFeatureSet,
} from "@/lib/features/nav-filter"

/**
 * نسخة async — بتجيب الحالة الفعالة من المحرك وتفلتر القايمة.
 * (server-only — متستخدمهاش من client components؛ استخدم filterNavByFeatureSet)
 */
export async function filterNavByFeatures<T extends { href: string }>(
  clinicId: string,
  items: T[]
): Promise<T[]> {
  let effective: Set<string>
  try {
    effective = await getEffectiveFeatures(clinicId)
  } catch {
    return items // fail-open للقايمة فقط — الحماية في الصفحات والأكشنز
  }
  return filterNavByFeatureSet(items, effective)
}