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

  return prisma.laboratoryTest.findMany({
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
}

export async function getLabTestById(testId: string) {
  const session = await auth();
  if (!session?.user?.clinicId) return null;

  return prisma.laboratoryTest.findFirst({
    where: { id: testId, clinicId: session.user.clinicId },
    include: { 
      category: true,
      parameters: { 
        orderBy: { displayOrder: "asc" },
        include: { referenceRanges: true } 
      } 
    },
  });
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

export async function seedDefaultLabCatalog(): Promise<void> {
  const session = await auth();
  if (!session?.user?.clinicId) throw new Error("Unauthorized");
  const clinicId = session.user.clinicId;

  try {
    const hematology = await prisma.testCategory.upsert({
      where: { clinicId_name: { clinicId, name: "Hematology" } },
      update: {},
      create: { clinicId, name: "Hematology", nameAr: "أمراض الدم" },
    });

    const cbc = await prisma.laboratoryTest.upsert({
      where: { clinicId_code: { clinicId, code: "CBC" } },
      update: {},
      create: {
        clinicId,
        categoryId: hematology.id,
        name: "Complete Blood Count (CBC)",
        nameAr: "صورة دم كاملة",
        code: "CBC",
        specimenType: "Blood",
        method: "Automated Analyzer",
        price: 150,
        turnaroundTime: "2 hours",
        isActive: true,
      },
    });

    const hgb = await prisma.testParameter.findFirst({
      where: { testId: cbc.id, name: "Hemoglobin" }
    });

    if (!hgb) {
      const newHgb = await prisma.testParameter.create({
        data: { testId: cbc.id, name: "Hemoglobin", nameAr: "هيموجلوبين", resultType: "NUMERIC", unit: "g/dL", displayOrder: 1 }
      });

      await prisma.referenceRange.create({
        data: {
          parameterId: newHgb.id,
          clinicId,
          sex: "MALE",
          ageMin: 18,
          ageMax: 99,
          ageUnit: "YEARS",
          lowerLimit: 13.0,
          upperLimit: 17.0,
          criticalLow: 7.0,
          criticalHigh: 20.0,
        }
      });
    }

    revalidatePath("/laboratory/tests");
  } catch (error) {
    console.error(error);
    throw new Error("Seeding failed");
  }
}