// src/lib/patients/patient-age.ts
// ✨ TASK 4 (spec §5/§6/§8): المحرك المركزي الوحيد لحساب وعرض عمر المريض.
//
// القواعد الصارمة من المواصفات:
//   1. ممنوع توليد تواريخ ميلاد مصطنعة (مفيش January 1 وهمي).
//   2. لما يتعرف العمر بس → يتخزن العمر + تاريخ التسجيل، مش تاريخ ميلاد.
//   3. سنة الميلاد لوحدها → عمر تقريبي (السنة الحالية − سنة الميلاد) بيتعرض كـ approximate.
//   4. التاريخ الكامل أدق مصدر → يتحسب منه العمر بالظبط (بما فيها السنوات الكبيسة).
//   5. كل أجزاء Nexora بتعرض العمر لازم تستخدم الملف ده (patient tables,
//      appointments, prescriptions, medical records, laboratory...).
//
// الملف pure TypeScript — يعمل في server actions وفي client components
// من غير أي اعتماد على Prisma أو next/headers.

// ── Types (mirror of the Patient age columns — pass what you have) ──

export type AgeSource = "EXACT_DOB" | "BIRTH_YEAR" | "AGE_ONLY"

/** الشكل الأدنى اللي المحرك محتاجه من أي كائن مريض.
 *  الحقول الاختيارية عشان يشتغل مع selects جزئية من غير أي كسور. */
export type PatientAgeFields = {
  dateOfBirth?: Date | string | null
  birthYear?: number | null
  ageAtRegistration?: number | null
  ageRecordedAt?: Date | string | null
  ageSource?: AgeSource | string | null
}

export type AgeInputMode = "AGE" | "BIRTH_YEAR" | "FULL_DOB"

/** بيانات قسم "Age & Date of Birth" زي ما الفورم بيبعتها بالظبط. */
export type FlexibleAgeInput = {
  mode: AgeInputMode | string
  /** Option A — العمر المعروف بالسنين */
  ageYears?: number | string | null
  /** Option B — سنة الميلاد (مثال: 1954) */
  birthYear?: number | string | null
  /** Option C — التاريخ الكامل (اليوم والشهر اختياريين، السنة إجبارية جوه الفورم) */
  dobYear?: number | string | null
  dobMonth?: number | string | null
  dobDay?: number | string | null
}

export type ResolvedAge = {
  /** التاريخ الكامل — فقط لما اليوم والشهر والسنة كلهم متوفرين. مفيش أبدًا تاريخ مصطنع. */
  dateOfBirth: Date | null
  /** سنة الميلاد — تتخزن لما المعروف سنة بس (أو سنة + شهر بدون يوم). */
  birthYear: number | null
  /** العمر وقت التسجيل — فقط لما المستخدم دخل العمر مباشرة. */
  ageAtRegistration: number | null
  /** تاريخ تسجيل العمر (للعرض والمرجعية) — null لو مفيش عمر مسجل. */
  ageRecordedAt: Date | null
  /** مصدر المعلومات المتاح — أدق مصدر بيكسب. */
  ageSource: AgeSource | null
  /** تحذيرات الاتساق (مثال: العمر وسنة الميلاد مش متطابقين) — غير مانعة للحفظ. */
  warnings: string[]
  /** أخطاء مانعة للحفظ (قيمة خارج النطاق... إلخ). */
  errors: string[]
}

// ── قراءة الأرقام من قيم الفورم بأمان ──

function toIntOrNull(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null
  const n = typeof value === "number" ? value : Number(String(value).trim())
  if (!Number.isFinite(n)) return null
  return Math.trunc(n)
}

function toDateOrNull(value: Date | string | null | undefined): Date | null {
  if (!value) return null
  const d = value instanceof Date ? value : new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

// ── §6: حساب العمر بالظبط من التاريخ الكامل (leap-year safe) ──

export function computeExactAge(dateOfBirth: Date, at: Date = new Date()): number {
  let age = at.getFullYear() - dateOfBirth.getFullYear()
  const monthDiff = at.getMonth() - dateOfBirth.getMonth()
  if (monthDiff < 0 || (monthDiff === 0 && at.getDate() < dateOfBirth.getDate())) {
    age -= 1
  }
  return Math.max(0, age)
}

// ── §4/§5: تحويل إدخال العمر المرن لقيم تخزين آمنة ──

export function resolveFlexibleAge(input: FlexibleAgeInput, now: Date = new Date()): ResolvedAge {
  const warnings: string[] = []
  const errors: string[] = []

  const mode = String(input.mode || "").toUpperCase()

  // Option C — Full DOB (الأدق أولًا لو المستخدم اختاره)
  const dobYear = toIntOrNull(input.dobYear)
  const dobMonth = toIntOrNull(input.dobMonth)
  const dobDay = toIntOrNull(input.dobDay)
  const hasDobYear = dobYear !== null
  const hasDobMonth = dobMonth !== null
  const hasDobDay = dobDay !== null

  // Option B — Birth Year
  const birthYearInput = toIntOrNull(input.birthYear)

  // Option A — Age
  const ageInput = toIntOrNull(input.ageYears)

  // ═══ منع التواريخ المصطنعة نهائيًا ═══
  // التاريخ الكامل يتقبل فقط لما السنة + الشهر + اليوم موجودين مع بعض.
  // سنة بدون شهر/يوم → birthYear (مصدر BIRTH_YEAR) — مفيش January 1 وهمي.
  // سنة + شهر بدون يوم → برضه birthYear (مصدر BIRTH_YEAR) — نحتفظ بالشهر كسياق
  // في التحذيرات بس من غير ما نكذب على الداتابيز بتاريخ كامل.
  let dateOfBirth: Date | null = null
  let yearOnlyBirthYear: number | null = null
  if (hasDobYear) {
    if (!hasDobMonth || !hasDobDay) {
      // سنة بدون شهر/يوم (أو سنة+شهر بدون يوم) → birthYear فقط — مفيش تاريخ مصطنع
      if (dobYear! < 1900 || dobYear! > now.getFullYear()) {
        errors.push(`Birth year must be between 1900 and ${now.getFullYear()}.`)
      } else {
        yearOnlyBirthYear = dobYear
        warnings.push(
          hasDobMonth
            ? "Birth year and month were saved without an exact day — stored as birth year only, no fabricated date."
            : "Only the birth year was saved — no fabricated date of birth was created."
        )
      }
    } else {
      // السنة إجبارية جوه الفورم في وضع FULL_DOB — والشهر/اليوم اتحقق موجودين
      const candidate = new Date(Date.UTC(dobYear!, dobMonth! - 1, dobDay!))
      const validReal =
        candidate.getUTCFullYear() === dobYear &&
        candidate.getUTCMonth() === dobMonth! - 1 &&
        candidate.getUTCDate() === dobDay
      if (!validReal) {
        errors.push("That date of birth does not exist (check day/month values).")
      } else if (candidate.getTime() > now.getTime()) {
        errors.push("Date of birth cannot be in the future.")
      } else if (dobYear! < 1900) {
        errors.push("Birth year looks too old — please double-check it.")
      } else {
        dateOfBirth = new Date(dobYear!, dobMonth! - 1, dobDay!)
      }
    }
  }

  // نطاقات صحيحة للسنة والعمر
  if (birthYearInput !== null) {
    if (birthYearInput < 1900 || birthYearInput > now.getFullYear()) {
      errors.push(`Birth year must be between 1900 and ${now.getFullYear()}.`)
    }
  }
  if (ageInput !== null && (ageInput < 0 || ageInput > 130)) {
    errors.push("Age must be between 0 and 130 years.")
  }

  // تحذير الاتساق §4: لو العمر وسنة الميلاد الاتنين متوفرة — نقارن ونحذر من غير ما نكتب فوق حد فيهم
  if (ageInput !== null && birthYearInput !== null && errors.length === 0) {
    const expectedFromYear = now.getFullYear() - birthYearInput
    if (Math.abs(expectedFromYear - ageInput) >= 2) {
      warnings.push(
        `Age (${ageInput}) and birth year (${birthYearInput}) differ by about ${Math.abs(expectedFromYear - ageInput)} years — please confirm both are correct.`
      )
    }
  }

  // ═══ اختيار المصدر: الأدق بيكسب (§4) ═══
  if (dateOfBirth) {
    return { dateOfBirth, birthYear: dobYear, ageAtRegistration: null, ageRecordedAt: null, ageSource: "EXACT_DOB", warnings, errors }
  }

  if (birthYearInput !== null && errors.length === 0) {
    // ملاحظة: لو الفورم بعت عمر + سنة مع بعض ومفيش تاريخ كامل — الاتنين بيتخزنوا
    // (المواصفة §4: "Never silently overwrite one with the other") والمصدر بيتسجل BIRTH_YEAR.
    const ageRecordedAt = ageInput !== null ? now : null
    return {
      dateOfBirth: null,
      birthYear: birthYearInput,
      ageAtRegistration: ageInput,
      ageRecordedAt,
      ageSource: "BIRTH_YEAR",
      warnings,
      errors,
    }
  }

  // سنة جاية من وضع FULL_DOB بدون يوم/شهر كامل — نفس مسار BIRTH_YEAR (بدون تاريخ مصطنع)
  if (yearOnlyBirthYear !== null && errors.length === 0) {
    return {
      dateOfBirth: null,
      birthYear: yearOnlyBirthYear,
      ageAtRegistration: ageInput,
      ageRecordedAt: ageInput !== null ? now : null,
      ageSource: "BIRTH_YEAR",
      warnings,
      errors,
    }
  }

  if (ageInput !== null && errors.length === 0) {
    return { dateOfBirth: null, birthYear: null, ageAtRegistration: ageInput, ageRecordedAt: now, ageSource: "AGE_ONLY", warnings, errors }
  }

  // مفيش أي مصدر — المرض optional حسب سياسة العيادة (§4: لا تخترع معلومات ميلاد)
  return { dateOfBirth: null, birthYear: null, ageAtRegistration: null, ageRecordedAt: null, ageSource: null, warnings, errors }
}

// ── §6/§8: العرض الموحد — نفس المنطق في كل صفحات Nexora ──

export type PatientAgeDisplay = {
  /** العمر المعروض: "72 years" / "Approximately 72 years" / "18 months" */
  ageLabel: string | null
  /** تقريبي؟ (سنة ميلاد أو عمر مسجل) */
  isApproximate: boolean
  /** "Born 1954" لما السنة هي المتاح */
  birthYearLabel: string | null
  /** "DOB: 15/06/1954" للتاريخ الكامل */
  dobLabel: string | null
  /** سطر مختصر للاستخدام في الجداول والوصفات */
  short: string | null
}

function pad2(n: number): string {
  return String(n).padStart(2, "0")
}

function formatDobLabel(d: Date): string {
  return `DOB: ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`
}

function pluralYears(years: number): string {
  return `${years} ${years === 1 ? "year" : "years"}`
}

/** العرض الموحد للعمر من أي شكل مريض — نفس المنطق في كل Nexora (§6). */
export function getPatientAgeDisplay(patient: PatientAgeFields, now: Date = new Date()): PatientAgeDisplay {
  const dob = toDateOrNull(patient.dateOfBirth)
  const birthYear = patient.birthYear ?? null
  const ageAtRegistration = patient.ageAtRegistration ?? null
  const ageRecordedAt = toDateOrNull(patient.ageRecordedAt)
  const source = (patient.ageSource as AgeSource | null | undefined) || null

  // 1) التاريخ الكامل — الأدق (حتى لو ageSource فاضت في بيانات قديمة، وجود التاريخ كافي)
  if (dob || source === "EXACT_DOB") {
    if (dob) {
      const years = computeExactAge(dob, now)
      // رضّع أقل من سنتين → نعرض بالشهور (مفيد طبيًا في الوصفات)
      const totalMonths = Math.max(
        0,
        (now.getFullYear() - dob.getFullYear()) * 12 + (now.getMonth() - dob.getMonth())
      )
      const ageLabel = years < 2 ? `${totalMonths} months` : pluralYears(years)
      const dobLabel = formatDobLabel(dob)
      return { ageLabel, isApproximate: false, birthYearLabel: null, dobLabel, short: dobLabel }
    }
  }

  // 2) سنة الميلاد — عمر تقريبي معلن
  if (source === "BIRTH_YEAR" || (birthYear !== null && !dob)) {
    if (birthYear !== null) {
      const approx = Math.max(0, now.getFullYear() - birthYear)
      return {
        ageLabel: `Approximately ${pluralYears(approx)}`,
        isApproximate: true,
        birthYearLabel: `Born ${birthYear}`,
        dobLabel: null,
        short: `Born ${birthYear}`,
      }
    }
  }

  // 3) العمر المسجل وقت التسجيل — بيتعرض مع تاريخ التسجيل وبيتوضح إنه تقريبي
  if (source === "AGE_ONLY" || (ageAtRegistration !== null && !dob)) {
    if (ageAtRegistration !== null) {
      const recorded = ageRecordedAt ? ` as of ${pad2(ageRecordedAt.getDate())}/${pad2(ageRecordedAt.getMonth() + 1)}/${ageRecordedAt.getFullYear()}` : ""
      return {
        ageLabel: `Approximately ${pluralYears(ageAtRegistration)}${recorded}`,
        isApproximate: true,
        birthYearLabel: null,
        dobLabel: null,
        short: `≈ ${pluralYears(ageAtRegistration)}`,
      }
    }
  }

  // 4) مفيش معلومات عمر — نعرض "—" من غير ما نخترع حاجة
  return { ageLabel: null, isApproximate: false, birthYearLabel: null, dobLabel: null, short: null }
}

/** سطر موحّد للجداول والقوائم (§6/§8):
 *  تاريخ كامل → العمر بالظبط ("72 years" — و"2 months" للرضّع)؛
 *  سنة ميلاد → "Born 1954"؛ عمر مسجل → "≈ 72 years"؛ ولا حاجة → "—". */
export function getPatientAgeLabel(patient: PatientAgeFields, now: Date = new Date()): string {
  const d = getPatientAgeDisplay(patient, now)
  if (d.dobLabel) return d.ageLabel || d.dobLabel
  return d.short || d.birthYearLabel || "—"
}

/** وصفة طبية: "Age: 72 years" أو "Age: Born 1954 (approx.)" — من غير أي تواريخ مختلقة. */
export function getPrescriptionAgeLine(patient: PatientAgeFields, now: Date = new Date()): string {
  const d = getPatientAgeDisplay(patient, now)
  if (d.dobLabel) return `Age: ${d.ageLabel}`
  if (d.ageLabel) return `Age: ${d.ageLabel.replace("Approximately ", "").trim()} (approx.)`
  if (d.birthYearLabel) return `Age: ${d.birthYearLabel} (approx.)`
  return "Age: —"
}