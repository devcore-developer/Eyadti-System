export type ActionResult<T = void> = {
  success: boolean;
  error?: string;
  message?: string;
  fieldErrors?: Record<string, string[]>;
  codes?: string[];
  data?: T;
  redirectTo?: string;

  patientId?: string;
  appointmentId?: string;
  visitId?: string;
  visitCreated?: boolean;
  requiresPayment?: boolean;
  paymentPolicy?: string;
  paymentRequired?: boolean;
  paymentStatus?: {
    hasInvoice: boolean;
    invoiceId?: string;
    status: string;
    totalAmount: number;
    totalPaid: number;
    remaining: number;
    paymentCount: number;
  } | null;
  // ═══ NEW: SPLIT_PAYMENT check-in data ═══
  splitPaymentData?: {
    invoiceId: string;
    invoiceTotal: number;
    totalPaid: number;
    remaining: number;
  } | null;
};

export type PaymentWorkflowType = "PAY_BEFORE_VISIT" | "PAY_AFTER_VISIT" | "SPLIT_PAYMENT";

export * from "./subscription";
export * from "./audit";
export * from "./branch";

// ═══════════════════════════════════════════════
// LABORATORY MODULE TYPES (Phase 1)
// ═══════════════════════════════════════════════
export enum LabRole {
  LAB_ADMIN = "LAB_ADMIN",
  LAB_RECEPTIONIST = "LAB_RECEPTIONIST",
  LAB_TECHNICIAN = "LAB_TECHNICIAN",
  LAB_DOCTOR = "LAB_DOCTOR",
}

// مفاتيح الميزات (Features) المستخدمة في النظام
export const FEATURES = {
  ONLINE_BOOKING: "ONLINE_BOOKING",
  AUDIT_LOGS: "AUDIT_LOGS",
  DOCTOR_ATTENDANCE: "DOCTOR_ATTENDANCE",
  LABORATORY_MODULE: "LABORATORY_MODULE",
};

export type LabResultType = "NUMERIC" | "TEXT" | "POSITIVE_NEGATIVE" | "CATEGORICAL";
export type LabSexScope = "MALE" | "FEMALE" | "ANY";
export type LabAgeUnit = "YEARS" | "MONTHS" | "DAYS";