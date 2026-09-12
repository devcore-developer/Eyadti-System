"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { ActionResult } from "@/types";
import { testCategorySchema, labTestSchema, testParameterSchema, referenceRangeSchema } from "@/lib/validations/laboratory";

// ═══════════════════════════════════════════════
// PHASE 1: Foundation Actions
// ═══════════════════════════════════════════════
export async function getLaboratoryConfig(clinicId: string) {
  if (!clinicId) return null;
  return prisma.laboratoryConfig.findUnique({ where: { clinicId } });
}

export async function toggleLaboratoryModule(clinicId: string, isEnabled: boolean) {
  const session = await auth();
  if (!session || session.user.role !== "SUPER_ADMIN") {
    throw new Error("Unauthorized");
  }
  await prisma.laboratoryConfig.upsert({
    where: { clinicId },
    update: { isEnabled },
    create: { clinicId, isEnabled },
  });
  revalidatePath(`/super-admin/clinics/${clinicId}`);
  revalidatePath("/laboratory");
  revalidatePath("/dashboard");
}

// ═══════════════════════════════════════════════
// PHASE 2: Catalog Actions
// ═══════════════════════════════════════════════
export async function getLabCategories() {
  const session = await auth();
  if (!session?.user?.clinicId) return [];
  return prisma.testCategory.findMany({
    where: { clinicId: session.user.clinicId },
    orderBy: { name: "asc" },
  });
}

export async function createTestCategory(data: { name: string; nameAr?: string }): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.clinicId) return { success: false, error: "Unauthorized" };
  
  const parsed = testCategorySchema.safeParse(data);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  try {
    await prisma.testCategory.create({
      data: { ...parsed.data, clinicId: session.user.clinicId },
    });
    revalidatePath("/laboratory/tests");
    return { success: true };
  } catch (error) {
    return { success: false, error: "Failed to create category" };
  }
}

export async function getLabTests({ search = "", categoryId = "", status = "ALL" }: { search?: string; categoryId?: string; status?: string }) {
  const session = await auth();
  if (!session?.user?.clinicId) return [];

  const tests = await prisma.laboratoryTest.findMany({
    where: {
      clinicId: session.user.clinicId,
      AND: [
        search ? { OR: [{ name: { contains: search, mode: "insensitive" } }, { nameAr: { contains: search } }, { code: { contains: search } }] } : {},
        categoryId ? { categoryId } : {},
        status === "ACTIVE" ? { isActive: true } : status === "INACTIVE" ? { isActive: false } : {},
      ],
    },
    include: { category: true, _count: { select: { parameters: true } } },
    orderBy: { createdAt: "desc" },
  });

  // ✅ تحويل Decimal إلى Number لتفادي خطأ Next.js
  return tests.map(test => ({
    ...test,
    price: Number(test.price),
  }));
}
export async function getLabTestById(testId: string) {
  const session = await auth();
  if (!session?.user?.clinicId) return null;

  const test = await prisma.laboratoryTest.findFirst({
    where: { id: testId, clinicId: session.user.clinicId },
    include: { 
      category: true,
      parameters: { 
        orderBy: { displayOrder: "asc" },
        include: { referenceRanges: true } 
      } 
    },
  });

  if (!test) return null;

  // ✅ تحويل Decimal إلى Number لتفادي خطأ Next.js
  return {
    ...test,
    price: Number(test.price)
  };
}
export async function createLabTest(data: any): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.clinicId) return { success: false, error: "Unauthorized" };

  const parsed = labTestSchema.safeParse(data);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  try {
    await prisma.laboratoryTest.create({
      data: { ...parsed.data, clinicId: session.user.clinicId },
    });
    revalidatePath("/laboratory/tests");
    return { success: true };
  } catch (error) {
    return { success: false, error: "Failed to create test" };
  }
}

export async function updateLabTest(testId: string, data: any): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.clinicId) return { success: false, error: "Unauthorized" };

  const parsed = labTestSchema.safeParse(data);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  try {
    await prisma.laboratoryTest.updateMany({
      where: { id: testId, clinicId: session.user.clinicId },
      data: parsed.data,
    });
    revalidatePath("/laboratory/tests");
    revalidatePath(`/laboratory/tests/${testId}`);
    return { success: true };
  } catch (error) {
    return { success: false, error: "Failed to update test" };
  }
}

export async function toggleLabTestStatus(testId: string, isActive: boolean): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.clinicId) return { success: false, error: "Unauthorized" };

  try {
    await prisma.laboratoryTest.updateMany({
      where: { id: testId, clinicId: session.user.clinicId },
      data: { isActive },
    });
    revalidatePath("/laboratory/tests");
    return { success: true };
  } catch (error) {
    return { success: false, error: "Failed to update status" };
  }
}

export async function createTestParameter(testId: string, data: any): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.clinicId) return { success: false, error: "Unauthorized" };

  const parsed = testParameterSchema.safeParse(data);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  try {
    const test = await prisma.laboratoryTest.findFirst({ where: { id: testId, clinicId: session.user.clinicId } });
    if (!test) return { success: false, error: "Test not found" };

    await prisma.testParameter.create({
      data: { ...parsed.data, testId },
    });
    revalidatePath(`/laboratory/tests/${testId}`);
    return { success: true };
  } catch (error) {
    return { success: false, error: "Failed to create parameter" };
  }
}

export async function createReferenceRange(parameterId: string, testId: string, data: any): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.clinicId) return { success: false, error: "Unauthorized" };

  const parsed = referenceRangeSchema.safeParse(data);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  try {
    const param = await prisma.testParameter.findFirst({
      where: { id: parameterId, test: { clinicId: session.user.clinicId } },
    });
    if (!param) return { success: false, error: "Parameter not found" };

    await prisma.referenceRange.create({
      data: { 
        ...parsed.data, 
        parameterId, 
        clinicId: session.user.clinicId 
      },
    });
    revalidatePath(`/laboratory/tests/${testId}`);
    return { success: true };
  } catch (error) {
    return { success: false, error: "Failed to create reference range" };
  }
}

export async function seedComprehensiveLabCatalog(): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.clinicId) return { success: false, error: "Unauthorized" };
  const clinicId = session.user.clinicId;

  try {
    // 1. Create Categories
    const hematology = await prisma.testCategory.upsert({
      where: { clinicId_name: { clinicId, name: "Hematology" } },
      update: {},
      create: { clinicId, name: "Hematology", nameAr: "أمراض الدم" },
    });

    const chemistry = await prisma.testCategory.upsert({
      where: { clinicId_name: { clinicId, name: "Clinical Chemistry" } },
      update: {},
      create: { clinicId, name: "Clinical Chemistry", nameAr: "الكيمياء الإكلينيكية" },
    });

    const lipids = await prisma.testCategory.upsert({
      where: { clinicId_name: { clinicId, name: "Lipid Profile" } },
      update: {},
      create: { clinicId, name: "Lipid Profile", nameAr: "دهون الدم" },
    });

    // 2. Helper function to create Test + Parameters + Ranges
    const createTestWithParams = async (category: any, testData: any) => {
      const existingTest = await prisma.laboratoryTest.findFirst({
        where: { clinicId, code: testData.code }
      });

      if (existingTest) return; // Skip if already exists

      const test = await prisma.laboratoryTest.create({
        data: {
          clinicId,
          categoryId: category.id,
          name: testData.name,
          nameAr: testData.nameAr,
          code: testData.code,
          specimenType: testData.specimenType,
          method: testData.method,
          price: testData.price,
          turnaroundTime: "24 hours",
          isActive: true,
        }
      });

      for (const paramData of testData.parameters) {
        const param = await prisma.testParameter.create({
          data: {
            testId: test.id,
            name: paramData.name,
            nameAr: paramData.nameAr,
            resultType: paramData.resultType || "NUMERIC",
            unit: paramData.unit,
            displayOrder: paramData.displayOrder || 1,
            isActive: true,
          }
        });

        if (paramData.ranges && paramData.ranges.length > 0) {
          for (const range of paramData.ranges) {
            await prisma.referenceRange.create({
              data: {
                clinicId,
                parameterId: param.id,
                sex: range.sex || "ANY",
                ageMin: range.ageMin || null,
                ageMax: range.ageMax || null,
                ageUnit: range.ageUnit || "YEARS",
                lowerLimit: range.lowerLimit || null,
                upperLimit: range.upperLimit || null,
                criticalLow: range.criticalLow || null,
                criticalHigh: range.criticalHigh || null,
                isActive: true,
              }
            });
          }
        }
      }
    };

    // 3. Define Tests Data
    // --- CBC ---
    await createTestWithParams(hematology, {
      name: "Complete Blood Count (CBC)", nameAr: "صورة دم كاملة", code: "CBC",
      specimenType: "Blood", method: "Automated Analyzer", price: 150,
      parameters: [
        { name: "Hemoglobin", nameAr: "هيموجلوبين", unit: "g/dL", displayOrder: 1, ranges: [
          { sex: "MALE", lowerLimit: 13.0, upperLimit: 17.0, criticalLow: 7.0, criticalHigh: 20.0 },
          { sex: "FEMALE", lowerLimit: 12.0, upperLimit: 15.5, criticalLow: 6.0, criticalHigh: 19.0 }
        ]},
        { name: "WBC", nameAr: "خلايا دم بيضاء", unit: "x10^9/L", displayOrder: 2, ranges: [
          { lowerLimit: 4.0, upperLimit: 11.0, criticalLow: 2.0, criticalHigh: 30.0 }
        ]},
        { name: "RBC", nameAr: "خلايا دم حمراء", unit: "x10^12/L", displayOrder: 3, ranges: [
          { sex: "MALE", lowerLimit: 4.5, upperLimit: 5.9 },
          { sex: "FEMALE", lowerLimit: 4.0, upperLimit: 5.2 }
        ]},
        { name: "Platelets", nameAr: "صفائح دموية", unit: "x10^9/L", displayOrder: 4, ranges: [
          { lowerLimit: 150, upperLimit: 450, criticalLow: 50, criticalHigh: 1000 }
        ]},
        { name: "Hematocrit", nameAr: "هيماتوكريت", unit: "%", displayOrder: 5, ranges: [
          { sex: "MALE", lowerLimit: 41, upperLimit: 53 },
          { sex: "FEMALE", lowerLimit: 36, upperLimit: 46 }
        ]},
      ]
    });

    // --- LFT (Liver Function Test) ---
    await createTestWithParams(chemistry, {
      name: "Liver Function Test (LFT)", nameAr: "وظائف الكبد", code: "LFT",
      specimenType: "Serum", method: "Spectrophotometry", price: 250,
      parameters: [
        { name: "ALT", nameAr: "أل تي", unit: "U/L", displayOrder: 1, ranges: [
          { lowerLimit: 10, upperLimit: 40, criticalHigh: 1000 }
        ]},
        { name: "AST", nameAr: "أ أس تي", unit: "U/L", displayOrder: 2, ranges: [
          { lowerLimit: 10, upperLimit: 40, criticalHigh: 1000 }
        ]},
        { name: "Bilirubin Total", nameAr: "بيليروبين كلي", unit: "mg/dL", displayOrder: 3, ranges: [
          { lowerLimit: 0.2, upperLimit: 1.2, criticalHigh: 20.0 }
        ]},
        { name: "Albumin", nameAr: "ألبومين", unit: "g/dL", displayOrder: 4, ranges: [
          { lowerLimit: 3.5, upperLimit: 5.0, criticalLow: 1.5 }
        ]},
      ]
    });

    // --- KFT (Kidney Function Test) ---
    await createTestWithParams(chemistry, {
      name: "Kidney Function Test (KFT)", nameAr: "وظائف الكلى", code: "KFT",
      specimenType: "Serum", method: "Spectrophotometry", price: 200,
      parameters: [
        { name: "Urea", nameAr: "يوريا", unit: "mg/dL", displayOrder: 1, ranges: [
          { lowerLimit: 15, upperLimit: 40, criticalHigh: 200 }
        ]},
        { name: "Creatinine", nameAr: "كرياتينين", unit: "mg/dL", displayOrder: 2, ranges: [
          { sex: "MALE", lowerLimit: 0.7, upperLimit: 1.3, criticalHigh: 10.0 },
          { sex: "FEMALE", lowerLimit: 0.6, upperLimit: 1.1, criticalHigh: 10.0 }
        ]},
        { name: "Uric Acid", nameAr: "حمض يوريك", unit: "mg/dL", displayOrder: 3, ranges: [
          { sex: "MALE", lowerLimit: 3.4, upperLimit: 7.0 },
          { sex: "FEMALE", lowerLimit: 2.4, upperLimit: 6.0 }
        ]},
      ]
    });

    // --- Lipid Profile ---
    await createTestWithParams(lipids, {
      name: "Lipid Profile", nameAr: "دهون الدم", code: "LIPID",
      specimenType: "Serum", method: "Spectrophotometry", price: 300,
      parameters: [
        { name: "Total Cholesterol", nameAr: "كوليسترول كلي", unit: "mg/dL", displayOrder: 1, ranges: [
          { lowerLimit: 0, upperLimit: 200, criticalHigh: 300 }
        ]},
        { name: "Triglycerides", nameAr: "دهون ثلاثية", unit: "mg/dL", displayOrder: 2, ranges: [
          { lowerLimit: 0, upperLimit: 150, criticalHigh: 500 }
        ]},
        { name: "HDL", nameAr: "دهون عالية الكثافة", unit: "mg/dL", displayOrder: 3, ranges: [
          { sex: "MALE", lowerLimit: 40, upperLimit: 60 },
          { sex: "FEMALE", lowerLimit: 50, upperLimit: 60 }
        ]},
        { name: "LDL", nameAr: "دهون منخفضة الكثافة", unit: "mg/dL", displayOrder: 4, ranges: [
          { lowerLimit: 0, upperLimit: 100, criticalHigh: 190 }
        ]},
      ]
    });

    revalidatePath("/laboratory/tests");
    return { success: true, message: "Comprehensive catalog seeded successfully" };
  } catch (error: any) {
    console.error(error);
    return { success: false, error: "Seeding failed: " + error.message };
  }
}

export async function importLabCatalogFromJson(jsonString: string): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.clinicId) return { success: false, error: "Unauthorized" };
  const clinicId = session.user.clinicId;

  try {
    const data = JSON.parse(jsonString);

    if (!Array.isArray(data)) return { success: false, error: "Invalid JSON format. Expected an array of tests." };

    for (const testData of data) {
      // 1. Create or Find Category
      const category = await prisma.testCategory.upsert({
        where: { clinicId_name: { clinicId, name: testData.category } },
        update: {},
        create: { clinicId, name: testData.category, nameAr: testData.categoryAr || testData.category },
      });

      // 2. Create Test (Skip if exists)
      const existingTest = await prisma.laboratoryTest.findFirst({ where: { clinicId, code: testData.code } });
      if (existingTest) continue;

      const test = await prisma.laboratoryTest.create({
        data: {
          clinicId, categoryId: category.id, name: testData.name, nameAr: testData.nameAr, code: testData.code,
          specimenType: testData.specimenType || "Blood", method: testData.method || "Automated Analyzer",
          price: testData.price || 0, turnaroundTime: testData.turnaroundTime || "24 hours", isActive: true,
        }
      });

      // 3. Create Parameters and Ranges
      for (const paramData of testData.parameters) {
        const param = await prisma.testParameter.create({
          data: {
            testId: test.id, name: paramData.name, nameAr: paramData.nameAr, resultType: paramData.resultType || "NUMERIC",
            unit: paramData.unit, displayOrder: paramData.displayOrder || 1, isActive: true,
          }
        });

        if (paramData.ranges && paramData.ranges.length > 0) {
          for (const range of paramData.ranges) {
            await prisma.referenceRange.create({
              data: {
                clinicId, parameterId: param.id, sex: range.sex || "ANY", ageMin: range.ageMin || null, ageMax: range.ageMax || null,
                ageUnit: range.ageUnit || "YEARS", lowerLimit: range.lowerLimit || null, upperLimit: range.upperLimit || null,
                criticalLow: range.criticalLow || null, criticalHigh: range.criticalHigh || null,
                referenceText: range.referenceText || null, isActive: true,
              }
            });
          }
        }
      }
    }

    revalidatePath("/laboratory/tests");
    return { success: true, message: `Successfully imported ${data.length} tests.` };
  } catch (error: any) {
    return { success: false, error: "JSON Parse Error: " + error.message };
  }
}