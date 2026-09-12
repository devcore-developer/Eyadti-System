import { z } from "zod";

export const testCategorySchema = z.object({
  name: z.string().min(2, "Category name is required"),
  nameAr: z.string().optional(),
});

export const labTestSchema = z.object({
  name: z.string().min(2, "Test name is required"),
  nameAr: z.string().optional(),
  code: z.string().optional(),
  categoryId: z.string().min(1, "Category is required"),
  specimenType: z.string().optional(),
  method: z.string().optional(),
  description: z.string().optional(),
  price: z.coerce.number().min(0, "Price must be 0 or greater"),
  turnaroundTime: z.string().optional(),
  isActive: z.boolean().default(true),
});

export const testParameterSchema = z.object({
  name: z.string().min(2, "Parameter name is required"),
  nameAr: z.string().optional(),
  code: z.string().optional(),
  resultType: z.enum(["NUMERIC", "TEXT", "POSITIVE_NEGATIVE", "CATEGORICAL"]),
  unit: z.string().optional(),
  displayOrder: z.coerce.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
});

export const referenceRangeSchema = z.object({
  sex: z.enum(["MALE", "FEMALE", "ANY"]).optional().or(z.literal("")),
  ageMin: z.coerce.number().optional(),
  ageMax: z.coerce.number().optional(),
  ageUnit: z.enum(["YEARS", "MONTHS", "DAYS"]).optional().or(z.literal("")),
  lowerLimit: z.coerce.number().optional(),
  upperLimit: z.coerce.number().optional(),
  criticalLow: z.coerce.number().optional(),
  criticalHigh: z.coerce.number().optional(),
  referenceText: z.string().optional(),
  method: z.string().optional(),
  isActive: z.boolean().default(true),
}).refine(data => {
  if (data.lowerLimit !== undefined && data.upperLimit !== undefined) {
    return data.lowerLimit <= data.upperLimit;
  }
  return true;
}, {
  message: "Lower limit cannot be greater than upper limit",
  path: ["upperLimit"]
});