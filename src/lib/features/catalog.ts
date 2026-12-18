// ── Nexora Feature Catalog (Task 2 — Super Admin Granular Feature Management) ──
//
// Single source of truth for every gateable clinic feature in the REAL Nexora app.
// Every entry is anchored to an actually-implemented module (Prisma models / delivered
// modules from Task 1) — nothing invented.
//
//  - planFlag  → the boolean column on the Plan model that provides the plan default.
//                null → the feature is ON by default for any clinic with an active subscription.
//  - isCore    → essential platform capability. Always included in effective features,
//                NOT toggleable through commercial feature management (spec §21/§14).
//  - routes    → dashboard route prefixes enforced server-side for this feature.
//                Filled progressively during integration (Part 5) for each real module file.
//                (Doctor Attendance and Audit Logs routes filled by the feature-access
//                integration — confirm the Audit Logs page path matches.)
//  - dependencies → feature keys that must be effectively enabled for this feature to work.
//
// Platform-level (global, non-clinic) modules are deliberately NOT clinic features:
// Treatment Templates, Medication/Diagnosis/Complaint dictionaries, Allergy/Surgery/
// MedicalHistory dictionaries, Plans, Subscriptions, Activation Codes, Announcements,
// Testimonials, SuperAdminNotifications. They are listed in the Part 6 coverage report.

export type FeatureCategory =
  | "CORE_PATIENT_MANAGEMENT"
  | "CLINIC_OPERATIONS"
  | "DOCTOR_STAFF_MANAGEMENT"
  | "CLINICAL"
  | "FINANCIAL"
  | "MANAGEMENT_ADMINISTRATION"
  | "COMMUNICATION_INTEGRATIONS"
  | "LABORATORY"

export type PlanFeatureFlag =
  | "onlineBookingEnabled"
  | "analyticsEnabled"
  | "whatsappEnabled"
  | "auditLogsEnabled"
  | "galleryEnabled"
  | "advancedInvoicesEnabled"
  | "doctorSchedulesEnabled"
  | "queueManagementEnabled"
  | "waitingRoomDisplayEnabled"
  | "doctorAttendanceEnabled"

export interface FeatureDefinition {
  /** Stable identifier stored in ClinicFeatureOverride.featureKey — NEVER rename. */
  key: string
  nameEn: string
  nameAr: string
  descriptionEn: string
  descriptionAr: string
  category: FeatureCategory
  planFlag: PlanFeatureFlag | null
  isCore: boolean
  routes: string[]
  dependencies: string[]
}

export const FEATURE_CATEGORIES: Record<FeatureCategory, { nameEn: string; nameAr: string }> = {
  CORE_PATIENT_MANAGEMENT: { nameEn: "Core Patient Management", nameAr: "إدارة المرضى الأساسية" },
  CLINIC_OPERATIONS: { nameEn: "Clinic Operations", nameAr: "عمليات العيادة" },
  DOCTOR_STAFF_MANAGEMENT: { nameEn: "Doctor & Staff Management", nameAr: "إدارة الأطباء والموظفين" },
  CLINICAL: { nameEn: "Clinical Features", nameAr: "الميزات الطبية" },
  FINANCIAL: { nameEn: "Financial Features", nameAr: "الميزات المالية" },
  MANAGEMENT_ADMINISTRATION: { nameEn: "Management & Administration", nameAr: "الإدارة والإعدادات" },
  COMMUNICATION_INTEGRATIONS: { nameEn: "Communication & Integrations", nameAr: "التواصل والتكاملات" },
  LABORATORY: { nameEn: "Laboratory", nameAr: "المعمل" },
}

export const FEATURES: FeatureDefinition[] = [
  // ── Core platform capabilities (never toggleable) ──────────────────────
  {
    key: "ACCOUNT_ACCESS",
    nameEn: "Account Access & Security",
    nameAr: "الوصول للحساب والأمان",
    descriptionEn:
      "Authentication, sessions, password reset and profile self-service. Essential platform capability included in every subscription.",
    descriptionAr:
      "تسجيل الدخول والجلسات واستعادة كلمة المرور وإدارة الملف الشخصي. قدرة أساسية للمنصة ومضمّنة في كل الاشتراكات.",
    category: "MANAGEMENT_ADMINISTRATION",
    planFlag: null,
    isCore: true,
    routes: [],
    dependencies: [],
  },
  {
    key: "DASHBOARD",
    nameEn: "Dashboard",
    nameAr: "لوحة التحكم",
    descriptionEn:
      "The main clinic dashboard home. Essential platform capability included in every subscription.",
    descriptionAr: "الصفحة الرئيسية للوحة تحكم العيادة. قدرة أساسية للمنصة ومضمّنة في كل الاشتراكات.",
    category: "MANAGEMENT_ADMINISTRATION",
    planFlag: null,
    isCore: true,
    routes: ["/dashboard"],
    dependencies: [],
  },

  // ── Core Patient Management ────────────────────────────────────────────
  {
    key: "PATIENTS",
    nameEn: "Patients",
    nameAr: "المرضى",
    descriptionEn:
      "Patient registration, listing, search, profiles and archive/restore (Task 1). Base module for most other features.",
    descriptionAr:
      "تسجيل المرضى والقوائم والبحث والملفات والأرشفة/الاستعادة (المهمة 1). الوحدة الأساسية لمعظم الميزات الأخرى.",
    category: "CORE_PATIENT_MANAGEMENT",
    planFlag: null,
    isCore: false,
    routes: ["/dashboard/patients"],
    dependencies: [],
  },
  {
    key: "MEDICAL_RECORDS",
    nameEn: "Medical Records & History",
    nameAr: "السجل الطبي والتاريخ المرضي",
    descriptionEn:
      "Patient allergies, medical history and surgical history (PatientAllergy / PatientMedicalHistory / PatientSurgicalHistory).",
    descriptionAr: "الحساسية والتاريخ المرضي والتاريخ الجراحي لكل مريض.",
    category: "CORE_PATIENT_MANAGEMENT",
    planFlag: null,
    isCore: false,
    routes: [],
    dependencies: ["PATIENTS"],
  },
  {
    key: "PATIENT_DOCUMENTS",
    nameEn: "Patient Documents & Attachments",
    nameAr: "مستندات ومرفقات المريض",
    descriptionEn:
      "Upload and manage patient file attachments (X-Rays, lab results, reports) — Attachment model.",
    descriptionAr: "رفع وإدارة ملفات ومرفقات المريض (أشعة، تحاليل، تقارير).",
    category: "CORE_PATIENT_MANAGEMENT",
    planFlag: null,
    isCore: false,
    routes: [],
    dependencies: ["PATIENTS"],
  },

  // ── Clinic Operations ──────────────────────────────────────────────────
  {
    key: "APPOINTMENTS",
    nameEn: "Appointments",
    nameAr: "المواعيد",
    descriptionEn:
      "Scheduling, rescheduling and appointment status management (SCHEDULED / CONFIRMED / COMPLETED / CANCELLED / NO_SHOW).",
    descriptionAr: "حجز المواعيد وإعادة الجدولة وإدارة حالتها.",
    category: "CLINIC_OPERATIONS",
    planFlag: null,
    isCore: false,
    routes: [],
    dependencies: ["PATIENTS"],
  },
  {
    key: "DOCTOR_SCHEDULES",
    nameEn: "Doctor Schedules",
    nameAr: "جداول الأطباء",
    descriptionEn: "Weekly availability windows per doctor and branch (DoctorSchedule model).",
    descriptionAr: "جداول التوفر الأسبوعية لكل طبيب وفرع.",
    category: "CLINIC_OPERATIONS",
    planFlag: "doctorSchedulesEnabled",
    isCore: false,
    routes: [],
    dependencies: [],
  },
  {
    key: "VISITS_WAITING_ROOM",
    nameEn: "Visits & Waiting Room",
    nameAr: "الزيارات وغرفة الانتظار",
    descriptionEn:
      "Check-in, visit queue statuses (WAITING / WITH_DOCTOR / PROCEDURE / BILLING / COMPLETED) and the waiting-room workflow.",
    descriptionAr: "تسجيل الحضور وتدفق الزيارات وغرفة الانتظار وحالات الطابور.",
    category: "CLINIC_OPERATIONS",
    planFlag: null,
    isCore: false,
    routes: [],
    dependencies: ["APPOINTMENTS"],
  },
  {
    key: "QUEUE_MANAGEMENT",
    nameEn: "Queue Management",
    nameAr: "إدارة الطابور",
    descriptionEn: "Queue numbers, prioritisation and call-next workflow on top of the waiting room.",
    descriptionAr: "أرقام الطابور والأولويات ومناداة المريض التالي.",
    category: "CLINIC_OPERATIONS",
    planFlag: "queueManagementEnabled",
    isCore: false,
    routes: [],
    dependencies: ["VISITS_WAITING_ROOM"],
  },
  {
    key: "WAITING_ROOM_DISPLAY",
    nameEn: "Waiting Room Display",
    nameAr: "شاشة غرفة الانتظار",
    descriptionEn: "Public waiting-room display screen showing the live queue.",
    descriptionAr: "شاشة عرض غرفة الانتظار التى تعرض الطابور الحى.",
    category: "CLINIC_OPERATIONS",
    planFlag: "waitingRoomDisplayEnabled",
    isCore: false,
    routes: [],
    dependencies: ["VISITS_WAITING_ROOM"],
  },
  {
    key: "ONLINE_BOOKING",
    nameEn: "Online Booking",
    nameAr: "الحجز الإلكتروني",
    descriptionEn:
      "Public website booking (Booking model) and its management screen. Depends on Appointments and Patients.",
    descriptionAr: "الحجز من الموقع الإلكتروني وشاشة إدارته. يعتمد على المواعيد والمرضى.",
    category: "CLINIC_OPERATIONS",
    planFlag: "onlineBookingEnabled",
    isCore: false,
    routes: [],
    dependencies: ["APPOINTMENTS", "PATIENTS"],
  },
  {
    key: "DOCTOR_ATTENDANCE",
    nameEn: "Doctor Attendance",
    nameAr: "حضور الأطباء",
    descriptionEn: "Doctor check-in / check-out tracking per day and branch (DoctorAttendance model).",
    descriptionAr: "تتبع حضور وانصراف الأطباء يوميًا ولكل فرع.",
    category: "CLINIC_OPERATIONS",
    planFlag: "doctorAttendanceEnabled",
    isCore: false,
    // Delivered module (feature-access integration): the attendance page is
    // mounted at /dashboard/attendance and gated both here and via
    // requireFeaturePage("DOCTOR_ATTENDANCE") inside the page itself.
    routes: ["/dashboard/attendance"],
    dependencies: [],
  },
  {
    key: "BRANCHES",
    nameEn: "Branch Management",
    nameAr: "إدارة الفروع",
    descriptionEn:
      "Multi-branch setup: branches, branch managers and per-branch user assignment (Branch / UserBranch / DoctorBranch).",
    descriptionAr: "إدارة الفروع المتعددة ومديري الفروع وتوزيع المستخدمين على الفروع.",
    category: "MANAGEMENT_ADMINISTRATION",
    planFlag: null,
    isCore: false,
    routes: [],
    dependencies: [],
  },

  // ── Doctor & Staff Management ──────────────────────────────────────────
  {
    key: "STAFF_MANAGEMENT",
    nameEn: "Staff Management (Doctors, Admins, Receptionists)",
    nameAr: "إدارة المستخدمين (أطباء، أدمن، استقبال)",
    descriptionEn:
      "Creating and managing clinic accounts, including the ADMIN + DOCTOR capability toggle (Task 2 Part 1).",
    descriptionAr:
      "إنشاء وإدارة حسابات العيادة، بما فيها خاصية «الأدمن طبيب أيضًا» (الجزء الأول من المهمة).",
    category: "DOCTOR_STAFF_MANAGEMENT",
    planFlag: null,
    isCore: false,
    routes: [],
    dependencies: [],
  },

  // ── Clinical ───────────────────────────────────────────────────────────
  {
    key: "PRESCRIPTIONS",
    nameEn: "Digital Prescriptions",
    nameAr: "الوصفات الطبية الرقمية",
    descriptionEn: "Electronic prescriptions with medication items (Prescription / PrescriptionItem).",
    descriptionAr: "الوصفات الإلكترونية وأدويتها وجرعاتها.",
    category: "CLINICAL",
    planFlag: null,
    isCore: false,
    routes: [],
    dependencies: ["PATIENTS"],
  },
  {
    key: "GALLERY",
    nameEn: "Before/After Gallery",
    nameAr: "معرض صور قبل/بعد",
    descriptionEn: "Before & after photo galleries per patient (GalleryItem model).",
    descriptionAr: "معارض صور قبل وبعد العلاج لكل مريض.",
    category: "CLINICAL",
    planFlag: "galleryEnabled",
    isCore: false,
    routes: [],
    dependencies: ["PATIENTS"],
  },

  // ── Financial ──────────────────────────────────────────────────────────
  {
    key: "INVOICES",
    nameEn: "Invoices",
    nameAr: "الفواتير",
    descriptionEn: "Invoice creation with line items, taxes, discounts and status tracking.",
    descriptionAr: "إنشاء الفواتير بالبنود والضرائب والخصومات ومتابعة حالتها.",
    category: "FINANCIAL",
    planFlag: null,
    isCore: false,
    routes: [],
    dependencies: ["PATIENTS"],
  },
  {
    key: "ADVANCED_INVOICES",
    nameEn: "Advanced Invoices",
    nameAr: "الفواتير المتقدمة",
    descriptionEn:
      "Appointment-linked invoicing, invoice numbering and advanced invoice options (Phase 22E enhancements).",
    descriptionAr: "ربط الفواتير بالمواعيد والترقيم الآلي والخيارات المتقدمة.",
    category: "FINANCIAL",
    planFlag: "advancedInvoicesEnabled",
    isCore: false,
    routes: [],
    dependencies: ["INVOICES"],
  },
  {
    key: "PAYMENTS",
    nameEn: "Payments",
    nameAr: "المدفوعات",
    descriptionEn: "Recording payments against invoices with methods and references (Payment model).",
    descriptionAr: "تسجيل الدفعات على الفواتير بطرق الدفع والمراجع.",
    category: "FINANCIAL",
    planFlag: null,
    isCore: false,
    routes: [],
    dependencies: ["INVOICES"],
  },
  {
    key: "FINANCIAL_ANALYTICS",
    nameEn: "Financial Analytics",
    nameAr: "التحليلات المالية",
    descriptionEn: "Revenue analytics and financial overview dashboards built on invoices and payments.",
    descriptionAr: "لوحات تحليل الإيرادات والنظرة المالية الشاملة المبنية على الفواتير والمدفوعات.",
    category: "FINANCIAL",
    planFlag: "analyticsEnabled",
    isCore: false,
    routes: [],
    dependencies: ["INVOICES", "PAYMENTS"],
  },

  // ── Management & Administration ────────────────────────────────────────
  {
    key: "CLINIC_SETTINGS",
    nameEn: "Clinic Settings",
    nameAr: "إعدادات العيادة",
    descriptionEn:
      "Branding, contact info, working hours, currency, timezone and payment workflow configuration.",
    descriptionAr: "الهوية والمعلومات والتوقيت التجاري وساعات العمل وطريقة تحصيل الدفع.",
    category: "MANAGEMENT_ADMINISTRATION",
    planFlag: null,
    isCore: false,
    routes: [],
    dependencies: [],
  },
  {
    key: "AUDIT_LOGS",
    nameEn: "Audit Logs",
    nameAr: "سجل التدقيق",
    descriptionEn: "Clinic activity audit trail viewer (AuditLog model).",
    descriptionAr: "عارض سجل تدقيق نشاط العيادة.",
    category: "MANAGEMENT_ADMINISTRATION",
    planFlag: "auditLogsEnabled",
    isCore: false,
    // CONFIRM: adjust this prefix to the REAL Audit Logs page path in the
    // dashboard if it differs. Independent of this value, the page and its
    // list action are also gated directly via requireFeaturePage /
    // assertClinicFeatureEnabled("AUDIT_LOGS") — hiding the nav item is
    // never the only guard, and internal auditLog() writes stay untouched.
    routes: ["/dashboard/audit-logs"],
    dependencies: [],
  },
  {
    key: "REPORTS",
    nameEn: "Reports",
    nameAr: "التقارير",
    descriptionEn: "Operational and clinical reports module.",
    descriptionAr: "وحدة التقارير التشغيلية والطبية.",
    category: "MANAGEMENT_ADMINISTRATION",
    planFlag: null,
    isCore: false,
    routes: [],
    dependencies: [],
  },

  // ── Communication & Integrations ───────────────────────────────────────
  {
    key: "NOTIFICATIONS",
    nameEn: "Notifications",
    nameAr: "الإشعارات",
    descriptionEn: "In-app notifications and per-user notification preferences (Notification / NotificationSettings).",
    descriptionAr: "الإشعارات داخل التطبيق وتفضيلات كل مستخدم.",
    category: "COMMUNICATION_INTEGRATIONS",
    planFlag: null,
    isCore: false,
    routes: [],
    dependencies: [],
  },
  {
    key: "WHATSAPP_INTEGRATION",
    nameEn: "WhatsApp Integration",
    nameAr: "تكامل واتساب",
    descriptionEn: "WhatsApp messaging integration (instance configuration, reminders, patient messaging).",
    descriptionAr: "تكامل واتساب (إعداد الحساب، التذكيرات، مراسلة المرضى).",
    category: "COMMUNICATION_INTEGRATIONS",
    planFlag: "whatsappEnabled",
    isCore: false,
    routes: [],
    dependencies: [],
  },

  // ── Laboratory ─────────────────────────────────────────────────────────
  {
    key: "LABORATORY",
    nameEn: "Laboratory Module",
    nameAr: "وحدة المعمل",
    descriptionEn:
      "Laboratory module root: dashboard and analytics. Parent of all lab sub-features (LaboratoryConfig / LaboratoryTest).",
    descriptionAr: "الوحدة الرئيسية للمعمل: لوحة المتابعة والتحليلات. الأب لكل ميزات المعمل الفرعية.",
    category: "LABORATORY",
    planFlag: null,
    isCore: false,
    routes: [],
    dependencies: ["PATIENTS"],
  },
  {
    key: "LAB_TEST_CATALOG",
    nameEn: "Lab Test Catalog",
    nameAr: "دليل التحاليل",
    descriptionEn: "Test categories, tests, parameters and reference ranges (TestCategory / LaboratoryTest / TestParameter / ReferenceRange).",
    descriptionAr: "أقسام التحاليل والاختبارات والمقاييس والقيم المرجعية.",
    category: "LABORATORY",
    planFlag: null,
    isCore: false,
    routes: [],
    dependencies: ["LABORATORY"],
  },
  {
    key: "LAB_ORDERS_SAMPLES",
    nameEn: "Lab Orders & Samples",
    nameAr: "طلبات وعينات المعمل",
    descriptionEn: "Lab order creation, order items and sample collection/receiving workflow (LabOrder / LabSample).",
    descriptionAr: "إنشاء طلبات المعمل وبنودها وتدفق سحب واستلام العينات.",
    category: "LABORATORY",
    planFlag: null,
    isCore: false,
    routes: [],
    dependencies: ["LABORATORY"],
  },
  {
    key: "LAB_RESULTS_VERIFICATION",
    nameEn: "Lab Results & Verification",
    nameAr: "نتائج واعتماد المعمل",
    descriptionEn: "Result entry, flagging against reference ranges and verification workflow (LabResult).",
    descriptionAr: "إدخال النتائج ومقارنتها بالقيم المرجعية وتدفق الاعتماد.",
    category: "LABORATORY",
    planFlag: null,
    isCore: false,
    routes: [],
    dependencies: ["LAB_ORDERS_SAMPLES"],
  },
  {
    key: "LAB_REPORTS",
    nameEn: "Lab Reports",
    nameAr: "تقارير المعمل",
    descriptionEn: "Report generation, versioning, release and amendment (LabReport).",
    descriptionAr: "توليد التقارير والنسخ والإصدار والتعديل اللاحق.",
    category: "LABORATORY",
    planFlag: null,
    isCore: false,
    routes: [],
    dependencies: ["LAB_RESULTS_VERIFICATION"],
  },
  {
    key: "LAB_BILLING",
    nameEn: "Lab Billing",
    nameAr: "فواتير المعمل",
    descriptionEn: "Linking lab orders to invoices (LabOrder.invoiceId).",
    descriptionAr: "ربط طلبات المعمل بالفواتير.",
    category: "LABORATORY",
    planFlag: null,
    isCore: false,
    routes: [],
    dependencies: ["LABORATORY", "INVOICES"],
  },
  {
    key: "LAB_SETTINGS",
    nameEn: "Laboratory Settings",
    nameAr: "إعدادات المعمل",
    descriptionEn: "Lab enablement, name, contact info and report header/footer (LaboratoryConfig).",
    descriptionAr: "تشغيل المعمل واسمه وبياناته وترويسة وتذييل التقرير.",
    category: "LABORATORY",
    planFlag: null,
    isCore: false,
    routes: [],
    dependencies: ["LABORATORY"],
  },
]

// ── Derived helpers ────────────────────────────────────────────────────────

export const FEATURE_MAP = new Map(FEATURES.map((f) => [f.key, f]))

export const FEATURE_KEYS: string[] = FEATURES.map((f) => f.key)

export function getFeature(key: string): FeatureDefinition | undefined {
  return FEATURE_MAP.get(key)
}

/** Reverse dependency map: which features directly depend on the given key. */
export function getDirectDependents(key: string): FeatureDefinition[] {
  return FEATURES.filter((f) => f.dependencies.includes(key))
}

/** Recursively collect every feature that (transitively) depends on the given key. */
export function getAllDependents(key: string, seen = new Set<string>()): FeatureDefinition[] {
  const result: FeatureDefinition[] = []
  for (const f of getDirectDependents(key)) {
    if (seen.has(f.key)) continue
    seen.add(f.key)
    result.push(f)
    result.push(...getAllDependents(f.key, seen))
  }
  return result
}

// Import-time sanity check — fails fast if a dependency key is misspelled.
for (const f of FEATURES) {
  if (f.isCore && f.planFlag) {
    throw new Error(`Core feature ${f.key} must not declare a planFlag`)
  }
  for (const dep of f.dependencies) {
    if (!FEATURE_MAP.has(dep)) {
      throw new Error(`Feature ${f.key} depends on unknown feature key "${dep}"`)
    }
  }
}