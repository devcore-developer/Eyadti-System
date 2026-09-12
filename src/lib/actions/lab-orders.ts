"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { ActionResult } from "@/types";
import { labOrderSchema, sampleRejectionSchema } from "@/lib/validations/lab-order";

async function generateOrderNumber(clinicId: string, tx: any) {
  const year = new Date().getFullYear();
  const count = await tx.labOrder.count({ where: { clinicId } });
  return `LAB-${year}-${String(count + 1).padStart(6, "0")}`;
}

async function generateSampleNumber(clinicId: string, tx: any) {
  const year = new Date().getFullYear();
  const count = await tx.labSample.count({ where: { clinicId } });
  return `S-${year}-${String(count + 1).padStart(6, "0")}`;
}

export async function createLabOrder(data: any): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.clinicId) return { success: false, error: "Unauthorized" };

  const parsed = labOrderSchema.safeParse(data);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  try {
    await prisma.$transaction(async (tx) => {
      const orderNumber = await generateOrderNumber(session.user.clinicId!, tx);
      
      const order = await tx.labOrder.create({
        data: {
          clinicId: session.user.clinicId!,
          patientId: parsed.data.patientId,
          orderNumber,
          priority: parsed.data.priority,
          referringDoctor: parsed.data.referringDoctor,
          notes: parsed.data.notes,
          orderedById: session.user.id,
          status: "ORDERED",
          items: {
            create: await Promise.all(parsed.data.testIds.map(async (testId: string) => {
              const test = await tx.laboratoryTest.findFirst({
                where: { id: testId, clinicId: session.user.clinicId },
                select: { name: true, code: true, price: true }
              });
              if (!test) throw new Error("Test not found");
              return {
                testId,
                testName: test.name,
                testCode: test.code,
                price: test.price,
              };
            }))
          }
        }
      });

      // Auto-generate samples based on specimen types
      const tests = await tx.laboratoryTest.findMany({
        where: { id: { in: parsed.data.testIds } },
        select: { specimenType: true }
      });

      const specimenGroups = new Set(tests.map(t => t.specimenType || "Unknown"));
      
      for (const specimen of specimenGroups) {
        const sampleNumber = await generateSampleNumber(session.user.clinicId!, tx);
        await tx.labSample.create({
          data: {
            clinicId: session.user.clinicId!,
            orderId: order.id,
            sampleNumber,
            specimenType: specimen,
            status: "COLLECTED", // Assuming collected upon order creation for workflow
            collectedById: session.user.id,
          }
        });
      }

      await tx.labOrder.update({
        where: { id: order.id },
        data: { status: "SAMPLE_COLLECTED" }
      });

      await tx.auditLog.create({
        data: {
          clinicId: session.user.clinicId!,
          userId: session.user.id,
          action: "LAB_ORDER_CREATED",
          entityType: "LAB_ORDER",
          entityId: order.id,
        }
      });
    });

    revalidatePath("/laboratory/orders");
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message || "Failed to create order" };
  }
}

export async function getLabOrders({ search = "", status = "ALL" }: { search?: string; status?: string }) {
  const session = await auth();
  if (!session?.user?.clinicId) return [];

  return prisma.labOrder.findMany({
    where: {
      clinicId: session.user.clinicId,
      AND: [
        search ? {
          OR: [
            { orderNumber: { contains: search, mode: "insensitive" } },
            { patient: { fullName: { contains: search, mode: "insensitive" } } },
            { samples: { some: { sampleNumber: { contains: search, mode: "insensitive" } } } }
          ]
        } : {},
        status !== "ALL" ? { status: status as any } : {}
      ]
    },
    include: {
      patient: { select: { id: true, fullName: true } },
      _count: { select: { items: true, samples: true } }
    },
    orderBy: { createdAt: "desc" },
    take: 50
  });
}

export async function getLabOrderById(orderId: string) {
  const session = await auth();
  if (!session?.user?.clinicId) return null;

  return prisma.labOrder.findFirst({
    where: { id: orderId, clinicId: session.user.clinicId },
    include: {
      patient: true,
      orderedBy: { select: { name: true } },
      items: true,
      samples: {
        include: {
          collectedBy: { select: { name: true } },
          receivedBy: { select: { name: true } }
        }
      }
    }
  });
}

export async function receiveSample(sampleId: string): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.clinicId) return { success: false, error: "Unauthorized" };

  try {
    await prisma.$transaction(async (tx) => {
      const sample = await tx.labSample.findFirst({
        where: { id: sampleId, clinicId: session.user.clinicId }
      });
      if (!sample || sample.status !== "COLLECTED") throw new Error("Invalid status");

      await tx.labSample.update({
        where: { id: sampleId },
        data: {
          status: "RECEIVED",
          receivedAt: new Date(),
          receivedById: session.user.id,
        }
      });

      await tx.auditLog.create({
        data: {
          clinicId: session.user.clinicId!,
          userId: session.user.id,
          action: "LAB_SAMPLE_RECEIVED",
          entityType: "LAB_SAMPLE",
          entityId: sampleId,
        }
      });
    });

    revalidatePath(`/laboratory/orders`);
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function startProcessing(sampleId: string): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.clinicId) return { success: false, error: "Unauthorized" };

  try {
    await prisma.$transaction(async (tx) => {
      const sample = await tx.labSample.findFirst({
        where: { id: sampleId, clinicId: session.user.clinicId }
      });
      if (!sample || sample.status !== "RECEIVED") throw new Error("Invalid status");

      await tx.labSample.update({
        where: { id: sampleId },
        data: {
          status: "PROCESSING",
          processingStartedAt: new Date(),
        }
      });

      await tx.labOrder.updateMany({
        where: { id: sample.orderId, clinicId: session.user.clinicId },
        data: { status: "PROCESSING" }
      });

      await tx.auditLog.create({
        data: {
          clinicId: session.user.clinicId!,
          userId: session.user.id,
          action: "LAB_SAMPLE_PROCESSING",
          entityType: "LAB_SAMPLE",
          entityId: sampleId,
        }
      });
    });

    revalidatePath(`/laboratory/orders`);
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function rejectSample(sampleId: string, reason: string): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.clinicId) return { success: false, error: "Unauthorized" };

  const parsed = sampleRejectionSchema.safeParse({ reason });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  try {
    await prisma.labSample.update({
      where: { id: sampleId },
      data: {
        status: "REJECTED",
        rejectionReason: reason,
        notes: reason,
      }
    });
    revalidatePath(`/laboratory/orders`);
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}