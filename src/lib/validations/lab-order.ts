import { z } from "zod";

export const labOrderSchema = z.object({
  patientId: z.string().min(1, "Patient is required"),
  priority: z.enum(["ROUTINE", "URGENT", "STAT"]).default("ROUTINE"),
  referringDoctor: z.string().optional(),
  notes: z.string().optional(),
  testIds: z.array(z.string()).min(1, "At least one test is required"),
});

export const sampleRejectionSchema = z.object({
  reason: z.string().min(3, "Rejection reason is required"),
});