// src/types/audit.ts
// ── TASK 3 hotfix: اتحاد شامل (superset) — بيدمج كل القيم اللي بتستخدمها
// الكودبيد الحالي (ARCHIVE / RESTORE / INVITATION_SENT / INVITATION_RESENT /
// BULK_UPDATE / CLINIC / CLINIC_FEATURE_OVERRIDE) مع إضافات تاسك 3
// (PERMISSION_GRANTED / PERMISSION_REVOKED) بدون أي فقدان.
// ملاحظة: `(string & {})` في آخر الاتحاد بيسمح بأي قيمة جديدة مستقبلية
// تترجم من غير أخطاء، مع الحفاظ على الـ autocomplete للقيم المعروفة.

export type AuditAction =
  | "CREATE"
  | "UPDATE"
  | "DELETE"
  | "CANCEL"
  | "CHECK_IN"
  | "STATUS_CHANGE"
  | "PAID"
  | "UPGRADE"
  | "DOWNGRADE"
  | "ACTIVATE"
  | "DEACTIVATE"
  | "ARCHIVE"
  | "RESTORE"
  | "BULK_UPDATE"
  | "INVITATION_SENT"
  | "INVITATION_RESENT"
  // ── Task 3: Granular Receptionist Permissions (spec §25) ──
  | "PERMISSION_GRANTED"
  | "PERMISSION_REVOKED"
  | (string & {});

export type EntityType =
  | "PATIENT"
  | "APPOINTMENT"
  | "VISIT"
  | "PRESCRIPTION"
  | "INVOICE"
  | "CLINIC_SETTINGS"
  | "USER"
  | "SUBSCRIPTION"
  | "BRANCH"
  | "CLINIC"
  | "CLINIC_FEATURE_OVERRIDE"
  | "ALLERGY"
  | "MEDICAL_HISTORY"
  | "SURGICAL_HISTORY"
  | (string & {});

export interface AuditLogEntry {
  id: string;
  clinicId: string;
  userId: string | null;
  action: AuditAction;
  entityType: EntityType;
  entityId: string;
  oldValues: any | null;
  newValues: any | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
  user?: { name: string; email: string } | null;
}

export interface AuditLogFilters {
  search?: string;
  action?: AuditAction | "";
  entityType?: EntityType | "";
  userId?: string | "";
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  perPage?: number;
}

export interface AuditLogPagination {
  total: number;
  page: number;
  perPage: number;
  totalPages: number;
}

export const ACTION_COLORS: Record<AuditAction, string> = {
  CREATE: "bg-emerald-100 text-emerald-800",
  UPDATE: "bg-blue-100 text-blue-800",
  DELETE: "bg-red-100 text-red-800",
  CANCEL: "bg-orange-100 text-orange-800",
  CHECK_IN: "bg-teal-100 text-teal-800",
  STATUS_CHANGE: "bg-indigo-100 text-indigo-800",
  PAID: "bg-teal-100 text-teal-800",
  UPGRADE: "bg-purple-100 text-purple-800",
  DOWNGRADE: "bg-gray-100 text-gray-800",
  ACTIVATE: "bg-green-100 text-green-800",
  DEACTIVATE: "bg-yellow-100 text-yellow-800",
  ARCHIVE: "bg-gray-100 text-gray-800",
  RESTORE: "bg-emerald-100 text-emerald-800",
  BULK_UPDATE: "bg-blue-100 text-blue-800",
  INVITATION_SENT: "bg-blue-100 text-blue-800",
  INVITATION_RESENT: "bg-indigo-100 text-indigo-800",
  // ── Task 3: permission audit trail ──
  PERMISSION_GRANTED: "bg-emerald-100 text-emerald-800",
  PERMISSION_REVOKED: "bg-red-100 text-red-800",
};

export const ENTITY_LABELS: Record<EntityType, string> = {
  PATIENT: "Patient",
  APPOINTMENT: "Appointment",
  VISIT: "Medical Record",
  PRESCRIPTION: "Prescription",
  INVOICE: "Invoice",
  CLINIC_SETTINGS: "Clinic Settings",
  USER: "User",
  SUBSCRIPTION: "Subscription",
  BRANCH: "Branch",
  CLINIC: "Clinic",
  CLINIC_FEATURE_OVERRIDE: "Clinic Feature Override",
  ALLERGY: "Allergy",
  MEDICAL_HISTORY: "Medical History",
  SURGICAL_HISTORY: "Surgical History",
};