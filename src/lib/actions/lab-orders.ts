"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { hasUserPermission } from "@/lib/permissions/user-permissions" // ← TASK 3
import { revalidatePath } from "next/cache";
import { ActionResult } from "@/types";
import { labOrderSchema, sampleRejectionSchema } from "@/lib/validations/lab-order";

// ═══════════════════════════════════════════════
// PATIENT ACTIONS (Walk-ins & Search)
// ═══════════════════════════════════════════════

// 1. دالة تسجيل مريض جديد من المختبر
export async function createLabWalkInPatient(data: { fullName: string; phone: string; gender?: string; dateOfBirth?: string }): Promise<ActionResult<{ id: string; fullName: string }>> {
  const session = await auth();
  if (!session?.user?.clinicId) return { success: false, error: "Unauthorized" };
  // ── TASK 3 (spec §20/§21): granular receptionist permission layer ──
  if (session.user.role === "RECEPTIONIST" && !(await hasUserPermission(session.user.id, "laboratory.orders_create"))) {
    return { success: false, error: "You do not have permission to manage lab orders." }
  }

  try {
    // 1. بناء كائن البيانات الأساسي
    const patientData: any = {
      clinicId: session.user.clinicId,
      fullName: data.fullName,
      phone: data.phone,
      gender: (data.gender as any) || "MALE",
    };

    // 2. إضافة dateOfBirth فقط إذا تم إرساله
    if (data.dateOfBirth) {
      patientData.dateOfBirth = new Date(data.dateOfBirth);
    }

    const patient = await prisma.patient.create({
      data: patientData
    });
    
    return { success: true, data: { id: patient.id, fullName: patient.fullName } };
  } catch (error: any) {
    return { success: false, error: "Failed to create patient" };
  }
}

// 2. دالة البحث عن المرضى
export async function searchPatientsForLab(query: string) {
  const session = await auth();
  if (!session?.user?.clinicId || !query) return [];
  // ── TASK 3 (spec §20/§21): granular receptionist permission layer ──
  if (session.user.role === "RECEPTIONIST" && !(await hasUserPermission(session.user.id, "laboratory.orders_create"))) {
    return []
  }

  return prisma.patient.findMany({
    where: { 
      clinicId: session.user.clinicId,
      OR: [
        { fullName: { contains: query, mode: "insensitive" } },
        { phone: { contains: query } }
      ]
    },
    take: 5,
    select: { id: true, fullName: true, phone: true }
  });
}

// ═══════════════════════════════════════════════
// ORDER ACTIONS
// ═══════════════════════════════════════════════

// 3. دالة إنشاء الطلب والفاتورة التلقائية
export async function createLabOrder(data: any): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.clinicId) return { success: false, error: "Unauthorized" };
  // ── TASK 3 (spec §20/§21): granular receptionist permission layer ──
  if (session.user.role === "RECEPTIONIST" && !(await hasUserPermission(session.user.id, "laboratory.orders_create"))) {
    return { success: false, error: "You do not have permission to create lab orders." }
  }

  const parsed = labOrderSchema.safeParse(data);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  try {
    const result = await prisma.$transaction(async (tx) => {
      // أ. إنشاء الطلب
      const year = new Date().getFullYear();
      const orderCount = await tx.labOrder.count({ where: { clinicId: session.user.clinicId! } });
      const orderNumber = `LAB-${year}-${String(orderCount + 1).padStart(6, "0")}`;
      
      const order = await tx.labOrder.create({
        data: {
          clinicId: session.user.clinicId!,
          patientId: parsed.data.patientId,
          orderNumber,
          priority: parsed.data.priority,
          orderedById: session.user.id,
          status: "ORDERED",
        }
      });

      // ب. جلب الاختبارات وحفظها كـ Items
      const tests = await tx.laboratoryTest.findMany({
        where: { id: { in: parsed.data.testIds }, clinicId: session.user.clinicId! },
      });

      const totalAmount = tests.reduce((sum, test) => sum + Number(test.price), 0);

      await tx.labOrderItem.createMany({
        data: tests.map(test => ({
          orderId: order.id,
          testId: test.id,
          testName: test.name,
          testCode: test.code,
          price: test.price,
        }))
      });

      // ج. إنشاء العينات تلقائياً
      const specimenGroups = new Set(tests.map(t => t.specimenType || "Unknown"));
      for (const specimen of specimenGroups) {
        const sampleCount = await tx.labSample.count({ where: { clinicId: session.user.clinicId! } });
        const sampleNumber = `S-${year}-${String(sampleCount + 1).padStart(6, "0")}`;
        await tx.labSample.create({
          data: {
            clinicId: session.user.clinicId!,
            orderId: order.id,
            sampleNumber,
            specimenType: specimen,
            status: "COLLECTED",
            collectedById: session.user.id,
          }
        });
      }

      await tx.labOrder.update({
        where: { id: order.id },
        data: { status: "SAMPLE_COLLECTED" }
      });

      // د. إنشاء الفاتورة تلقائياً
      const invCount = await tx.invoice.count({ where: { clinicId: session.user.clinicId! } });
      const invoiceNumber = `INV-LAB-${year}-${String(invCount + 1).padStart(6, "0")}`;

      const invoice = await tx.invoice.create({
        data: {
          clinicId: session.user.clinicId!,
          patientId: order.patientId,
          invoiceNumber,
          amount: totalAmount,
          status: "UNPAID",
          items: {
            create: tests.map(test => ({
              description: test.name,
              quantity: 1,
              unitPrice: test.price,
            }))
          }
        }
      });

      await tx.labOrder.update({
        where: { id: order.id },
        data: { invoiceId: invoice.id }
      });

      return { orderId: order.id, invoiceId: invoice.id };
    });

    revalidatePath("/laboratory/orders");
    revalidatePath("/laboratory/billing");
    
    return { success: true, redirectTo: `/invoices/${result.invoiceId}` };
  } catch (error: any) {
    return { success: false, error: error.message || "Failed to create order" };
  }
}

// 4. جلب الطلبات
export async function getLabOrders({ search = "", status = "ALL" }: { search?: string; status?: string }) {
  const session = await auth();
  if (!session?.user?.clinicId) return [];
  // ── TASK 3 (spec §20/§21): granular receptionist permission layer ──
  if (session.user.role === "RECEPTIONIST" && !(await hasUserPermission(session.user.id, "laboratory.view"))) {
    return []
  }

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

// 5. جلب طلب واحد بالتفاصيل
export async function getLabOrderById(orderId: string) {
  const session = await auth();
  if (!session?.user?.clinicId) return null;
  // ── TASK 3 (spec §20/§21): granular receptionist permission layer ──
  if (session.user.role === "RECEPTIONIST" && !(await hasUserPermission(session.user.id, "laboratory.view"))) {
    return null
  }

  const order = await prisma.labOrder.findFirst({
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
      },
      reports: true 
    }
  });

  if (!order) return null;

  return {
    ...order,
    items: order.items.map(item => ({
      ...item,
      price: Number(item.price)
    }))
  };
}

// ═══════════════════════════════════════════════
// SAMPLE ACTIONS
// ═══════════════════════════════════════════════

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