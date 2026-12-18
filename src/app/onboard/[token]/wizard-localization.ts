// src/app/onboard/[token]/wizard-localization.ts
//
// Bilingual strings for the public Doctor Onboarding wizard (AR/EN + RTL),
// following the same localization approach as the public booking flow.
//
// §5 CHANGE: the success copy now states exactly what happened — the
// onboarding information was RECEIVED and will be REVIEWED by the Nexora
// team. It never implies the clinic has been created, activated, or is
// ready to use. All string KEYS are unchanged (only the values of
// done / doneFull / donePartial were reworded).

export type Lang = "ar" | "en"

const STRINGS = {
  // Header / shell
  brand: { ar: "نكسورا", en: "Nexora" },
  portalTitle: { ar: "بوابة إنضمام الأطباء", en: "Doctor Onboarding Portal" },
  portalSubtitle: {
    ar: "أكمل بيانات عيادتك في خطوات بسيطة — كل الخطوات اختيارية وتقدر تحفظ وتكمل في أي وقت",
    en: "Set up your clinic profile step by step — every step is optional, save and resume anytime",
  },
  secureNote: { ar: "رابط آمن خاص بك", en: "Your private secure link" },
  saved: { ar: "تم الحفظ", en: "Saved" },
  saving: { ar: "جاري الحفظ...", en: "Saving..." },

  // Welcome
  welcome: { ar: "أهلاً بك", en: "Welcome" },
  welcomeDoctor: { ar: "د.", en: "Dr." },
  resumeBanner: {
    ar: "عندك تقدم محفوظ — كمل من حيث وقفت",
    en: "You have saved progress — continue where you left off",
  },
  startFresh: { ar: "ابدأ من الأول", en: "Start fresh" },
  continueDraft: { ar: "كمل التقدم المحفوظ", en: "Continue saved progress" },
  completionSoFar: { ar: "مكتمل", en: "completed" },

  // Steps
  step: { ar: "خطوة", en: "Step" },
  of: { ar: "من", en: "of" },
  optionalBadge: { ar: "اختياري", en: "Optional" },
  skipStep: { ar: "تخطي هذه الخطوة", en: "Skip this step" },
  back: { ar: "رجوع", en: "Back" },
  saveDraft: { ar: "حفظ التقدم", en: "Save Draft" },
  saveAndContinue: { ar: "حفظ وترتيب", en: "Save & Continue" },
  notRequired: { ar: "مش مطلوب", en: "not required" },

  // Section titles
  s_clinic: { ar: "بيانات العيادة", en: "Clinic Information" },
  s_clinic_desc: {
    ar: "اسم العيادة والتخصص وبيانات التواصل — اللي تحب تشاركه بس",
    en: "Clinic name, specialty and contact details — only what you want to share",
  },
  s_doctor: { ar: "ملف الطبيب", en: "Doctor Profile" },
  s_doctor_desc: {
    ar: "اسمك ودرجتك العلمية ونبذة مختصرة",
    en: "Your name, degree and a short bio",
  },
  s_branding: { ar: "هوية العيادة", en: "Clinic Branding" },
  s_branding_desc: {
    ar: "اللوجو والألوان المفضلة — تساعدنا نظبط شكل حسابك من البداية",
    en: "Logo and preferred colors — helps us tailor your account",
  },
  s_hours: { ar: "مواعيد العمل", en: "Working Hours" },
  s_hours_desc: {
    ar: "أيام وأوقات العمل والاستراحة والعطل",
    en: "Working days, times, breaks and holidays",
  },
  s_services: { ar: "الخدمات والأسعار", en: "Services & Pricing" },
  s_services_desc: {
    ar: "أنواع الاستشارات والخدمات والأسعار الافتراضية",
    en: "Consultation types, services and default prices",
  },
  s_staff: { ar: "فريق العمل", en: "Staff & Team" },
  s_staff_desc: {
    ar: "عدد وأدوار فريق العمل المتوقع",
    en: "Expected staff members and their roles",
  },
  s_prefs: { ar: "تفضيلات التشغيل", en: "Clinic Preferences" },
  s_prefs_desc: {
    ar: "أسلوب الدفع والحجز وتنظيم الانتظار",
    en: "Payment, booking and waiting-room preferences",
  },
  s_review: { ar: "المراجعة والإرسال", en: "Review & Submit" },
  s_review_desc: {
    ar: "راجع إجاباتك قبل الإرسال — تقدر تعدل أي خطوة",
    en: "Review your answers — you can edit any step before submitting",
  },

  // Field labels — clinic
  f_clinicName: { ar: "اسم العيادة", en: "Clinic name" },
  f_specialty: { ar: "التخصص", en: "Medical specialty" },
  f_address: { ar: "العنوان", en: "Address" },
  f_city: { ar: "المدينة", en: "City" },
  f_phone: { ar: "رقم الهاتف", en: "Phone number" },
  f_whatsapp: { ar: "واتساب", en: "WhatsApp" },
  f_email: { ar: "البريد الإلكتروني", en: "Email" },
  f_website: { ar: "الموقع الإلكتروني", en: "Website" },
  f_locationUrl: { ar: "رابط الموقع على الخريطة", en: "Map location URL" },
  f_taxNumber: { ar: "الرقم الضريبي", en: "Tax number" },
  f_additionalNotes: { ar: "أي تفاصيل إضافية", en: "Additional details" },

  // Field labels — doctor
  f_doctorName: { ar: "الاسم", en: "Full name" },
  f_degree: { ar: "الدرجة العلمية", en: "Degree" },
  f_bio: { ar: "نبذة مختصرة", en: "Short bio" },
  f_years: { ar: "سنوات الخبرة", en: "Years of experience" },

  // Branding
  f_logo: { ar: "لوجو العيادة", en: "Clinic logo" },
  f_primaryColor: { ar: "اللون الأساسي", en: "Primary color" },
  f_secondaryColor: { ar: "اللون الثانوي", en: "Secondary color" },
  f_style: { ar: "تفضيلات الشكل", en: "Style preferences" },
  uploadLogo: { ar: "ارفع اللوجو (JPG / PNG / WebP — حتى 2MB)", en: "Upload logo (JPG / PNG / WebP — up to 2MB)" },
  removeLogo: { ar: "إزالة", en: "Remove" },

  // Hours
  f_open: { ar: "مفتوح", en: "Open" },
  f_closed: { ar: "مغلق", en: "Closed" },
  f_from: { ar: "من", en: "From" },
  f_to: { ar: "إلى", en: "To" },
  f_breaks: { ar: "الاستراحات", en: "Breaks" },
  f_holidays: { ar: "العطل الرسمية", en: "Holidays" },
  daysShort: { ar: ["أحد", "إثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"], en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] },

  // Services
  f_serviceName: { ar: "اسم الخدمة", en: "Service name" },
  f_category: { ar: "التصنيف", en: "Category" },
  f_price: { ar: "السعر (EGP)", en: "Price (EGP)" },
  addService: { ar: "أضف خدمة", en: "Add service" },
  removeService: { ar: "حذف", en: "Remove" },
  servicesHint: {
    ar: "مثال: كشف أول مرة — 500، استشارة متابعة — 300",
    en: "e.g., First consultation — 500, Follow-up — 300",
  },

  // Staff
  f_teamSize: { ar: "العدد المتوقع للفريق", en: "Expected team size" },
  f_role: { ar: "الدور", en: "Role" },
  f_count: { ar: "العدد", en: "Count" },
  f_memberName: { ar: "الاسم (لو متاح)", en: "Name (if known)" },
  addStaff: { ar: "أضف عضو", en: "Add member" },
  rolesPlaceholder: {
    ar: "مثال: سكرتيرة، تمريض، محاسب",
    en: "e.g., Receptionist, Nurse, Accountant",
  },

  // Preferences
  f_payment: { ar: "أسلوب الدفع المفضل", en: "Preferred payment workflow" },
  pay_before: { ar: "الدفع قبل الكشف", en: "Pay before visit" },
  pay_after: { ar: "الدفع بعد الكشف", en: "Pay after visit" },
  pay_split: { ar: "دفع مقسوم", en: "Split payment" },
  noPreference: { ar: "لا يوجد تفضيل بعد", en: "No preference yet" },
  f_onlineBooking: { ar: "تفعيل الحجز الإلكتروني", en: "Enable online booking" },
  f_waitingRoom: { ar: "شاشة غرفة الانتظار", en: "Waiting room display" },
  f_queue: { ar: "إدارة الدور (الکیو)", en: "Queue management" },
  f_duration: { ar: "مدة الكشف الافتراضية (دقائق)", en: "Default appointment duration (minutes)" },
  f_registration: { ar: "تفضيلات تسجيل المرضى", en: "Patient registration preference" },
  f_otherPrefs: { ar: "أي تفضيلات أخرى", en: "Other preferences" },

  // Review
  almostDone: { ar: "جاهز للإرسال — راجع كل حاجة مظبوطة", en: "Almost there — give everything a final look" },
  sectionsFilled: { ar: "أقسام مكتملة", en: "sections filled" },
  sectionsEmpty: { ar: "أقسام لسه فاضية", en: "sections left empty" },
  reviewTitle: { ar: "راجع إجاباتك", en: "Review your answers" },
  editSection: { ar: "تعديل", en: "Edit" },
  emptySection: { ar: "فارغ", en: "Empty" },
  filledSection: { ar: "مكتمل", en: "Filled" },
  submitTitle: { ar: "إرسال الاستبيان", en: "Submit the questionnaire" },
  submitComplete: { ar: "إرسال", en: "Submit" },
  submitIncomplete: { ar: "إرسال ك incomplete", en: "Submit as incomplete" },
  incompleteNote: {
    ar: "تقدر ترسل الاستبيان من غير ما تكمل كل الخانات — اللي فاضي هيفضل فاضي ولن نضيف أي بيانات",
    en: "You can submit without completing everything — empty fields stay empty, we never add anything",
  },
  privacyNote: {
    ar: "كل حاجة اختيارية. مشاركة اللي تحب بس، وتقدر تحفظ التقدم وترجع في أي وقت من نفس الرابط",
    en: "Everything is optional. Share only what you want — save and resume anytime from the same link",
  },

  // Success — professional, calm copy. Confirms RECEIPT + review only:
  // it never claims the clinic was created, provisioned or activated.
  done: { ar: "تم استلام بيانات عيادتك بنجاح", en: "Your clinic information was received successfully" },
  doneFull: {
    ar: "شكرًا لثقتك في Nexora. تم استلام بيانات العيادة بنجاح، وسيقوم فريقنا بمراجعتها والتواصل معك عند الحاجة لاستكمال إجراءات الإعداد.",
    en: "Thank you for your trust in Nexora. Your clinic information was received successfully, and our team will review it and contact you when needed to complete the setup process.",
  },
  donePartial: {
    ar: "شكرًا لثقتك في Nexora. تم استلام بيانات العيادة بنجاح (مع بعض الأقسام الفارغة)، وسيقوم فريقنا بمراجعتها والتواصل معك عند الحاجة لاستكمال إجراءات الإعداد.",
    en: "Thank you for your trust in Nexora. Your clinic information was received successfully (some sections were left empty), and our team will review it and contact you when needed to complete the setup process.",
  },
  refLabel: { ar: "رقم الطلب", en: "Reference" },
  whatsNext: { ar: "ماذا يحدث بعد ذلك؟", en: "What happens next" },
  next1: {
    ar: "يقوم فريق Nexora بمراجعة بيانات العيادة بعناية",
    en: "The Nexora team carefully reviews your clinic information",
  },
  next2: {
    ar: "سنتواصل معك عند الحاجة لاستكمال إجراءات الإعداد",
    en: "We contact you when needed to complete the setup process",
  },
  next3: {
    ar: "بعد إتمام الإعداد تستلم بيانات الدخول من فريق Nexora مباشرة",
    en: "Once setup is completed, you receive your login credentials directly from the Nexora team",
  },
  closeNote: {
    ar: "يمكنك إغلاق هذه الصفحة الآن — ويمكنك العودة إلى نفس الرابط في أي وقت للاطلاع على حالة طلبك",
    en: "You can close this page now — revisit the same link anytime to check your request status",
  },

  // Status views (non-editable states)
  st_submitted: { ar: "استبيانك اتبعت بالفعل", en: "Already submitted" },
  st_submitted_desc: {
    ar: "الإجابات وصلت وفريق Nexora شغال عليها. لو محتاج تعدل حاجة تواصل مع الفريق",
    en: "Your answers were received and are being handled by the Nexora team. Contact them for any change",
  },
  st_review: { ar: "استبيانك تحت المراجعة", en: "Under review" },
  st_review_desc: {
    ar: "فريق Nexora بيراجع إجاباتك دلوقتي وهييتواصل معاك قريباً",
    en: "The Nexora team is reviewing your answers and will contact you soon",
  },
  st_approved: { ar: "تمت الموافقة على طلبك", en: "Approved" },
  st_approved_desc: {
    ar: "طلبك اتقبل وبنرتب آخر خطوات إنشاء حسابك",
    en: "Your request was approved — final account setup is in progress",
  },
  st_activated: { ar: "حسابك جاهز!", en: "Your account is ready!" },
  st_activated_desc: {
    ar: "عيادتك اتنشأت على Nexora. بيانات الدخول هتوصلك من فريق Nexora مباشرة",
    en: "Your clinic was created on Nexora. Your login credentials will be handed to you by the Nexora team",
  },
  goToLogin: { ar: "الذهاب لصفحة الدخول", en: "Go to login page" },

  // Errors
  err_invalid: {
    ar: "الرابط غير صحيح. تأكد من الرابط اللي وصلك",
    en: "This link is invalid. Please check the link you received",
  },
  err_expired: {
    ar: "الرابط انتهت صلاحيته. اطلب رابط جديد من فريق Nexora",
    en: "This link has expired. Ask the Nexora team for a fresh one",
  },
  err_revoked: {
    ar: "الرابط تم إلغاؤه. اطلب رابط جديد من فريق Nexora",
    en: "This link was revoked. Ask the Nexora team for a new one",
  },
  err_save: { ar: "الحفظ فشل — جرب تاني", en: "Could not save — please try again" },
  err_submit: { ar: "الإرسال فشل — جرب تاني", en: "Could not submit — please try again" },
  err_logo: { ar: "رفع اللوجو فشل", en: "Logo upload failed" },
} as const

export type StringKey = keyof typeof STRINGS

export function t(key: StringKey, lang: Lang): string {
  const entry = STRINGS[key] as { ar: string; en: string } | undefined
  return entry ? entry[lang] : String(key)
}

export function isRTL(lang: Lang) {
  return lang === "ar"
}