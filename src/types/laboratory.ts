export interface LabOrder {
  id: string;
  patientId: string;
  clinicId: string;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "CANCELLED";
  createdAt: Date;
  // سيتم توسيعه في Phase 2
}

export interface LabTest {
  id: string;
  name: string;
  // سيتم توسيعه في Phase 2
}