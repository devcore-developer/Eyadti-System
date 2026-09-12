"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { ActionResult } from "@/types";
import { differenceInYears } from "date-fns";

// ═══════════════════════════════════════════════
// REFERENCE RANGE EVALUATION ENGINE
// ═══════════════════════════════════════════════
async function getApplicableReferenceRange(clinicId: string, parameterId: string, patientAge: number, patientSex: string) {
  const ranges = await prisma.referenceRange.findMany({
    where: { clinicId, parameterId, isActive: true },
  });

  // 1. Filter by Sex
  const sexMatches = ranges.filter(r => r.sex === "ANY" || r.sex === patientSex.toUpperCase());
  
  // 2. Filter by Age
  const ageMatches = sexMatches.filter(r => {
    if (!r.ageMin && !r.ageMax) return true;
    const min = r.ageMin || 0;
    const max = r.ageMax || 999;
    return patientAge >= min && patientAge <= max;
  });

  return ageMatches[0] || null;
}

function evaluateResultFlag(numericValue: number, range: any): string {
  if (range.criticalLow !== null && numericValue <= range.criticalLow) return "CRITICAL_LOW";
  if (range.criticalHigh !== null && numericValue >= range.criticalHigh) return "CRITICAL_HIGH";
  if (range.lowerLimit !== null && numericValue < range.lowerLimit) return "LOW";
  if (range.upperLimit !== null && numericValue > range.upperLimit) return "HIGH";
  return "NORMAL";
}

// ═══════════════════════════════════════════════
// RESULT SERVER ACTIONS
// ═══════════════════════════════════════════════
export async function saveLabResult(orderId: string, parameterId: string, data: any): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.clinicId) return { success: false, error: "Unauthorized" };

  try {
    const order = await prisma.labOrder.findFirst({
      where: { id: orderId, clinicId: session.user.clinicId },
      include: { patient: true, items: true }
    });
    if (!order) return { success: false, error: "Order not found" };

    // Prevent editing if verified
    if (order.status === "VERIFIED") return { success: false, error: "Order is locked (Verified)" };

    const parameter = await prisma.testParameter.findFirst({
      where: { id: parameterId, test: { clinicId: session.user.clinicId } },
      include: { test: true }
    });
    if (!parameter) return { success: false, error: "Parameter not found" };

    // Extract Age and Gender from Patient
    const patientAge = order.patient.dateOfBirth ? differenceInYears(new Date(), new Date(order.patient.dateOfBirth)) : 30;
    const patientSex = order.patient.gender || "ANY";

    let flag = null;
    let refSnapshot = {};

    if (parameter.resultType === "NUMERIC" && data.numericValue) {
      const range = await getApplicableReferenceRange(session.user.clinicId, parameterId, patientAge, patientSex);
      if (range) {
        flag = evaluateResultFlag(parseFloat(data.numericValue), range);
        refSnapshot = {
          refLower: range.lowerLimit,
          refUpper: range.upperLimit,
          refText: range.referenceText,
          criticalLow: range.criticalLow,
          criticalHigh: range.criticalHigh,
        };
      }
    } else if (parameter.resultType === "POSITIVE_NEGATIVE") {
      flag = data.qualitativeValue === "Negative" ? "NORMAL" : "ABNORMAL";
    }

    const orderItem = order.items.find(i => i.testId === parameter.testId);

    await prisma.labResult.upsert({
      where: { orderId_parameterId: { orderId, parameterId } },
      update: {
        numericValue: data.numericValue ? parseFloat(data.numericValue) : null,
        textValue: data.textValue || null,
        qualitativeValue: data.qualitativeValue || null,
        unit: parameter.unit,
        flag,
        comment: data.comment,
        status: "ENTERED",
        ...refSnapshot,
      },
      create: {
        clinicId: session.user.clinicId,
        orderId,
        orderItemId: orderItem?.id || "",
        parameterId,
        numericValue: data.numericValue ? parseFloat(data.numericValue) : null,
        textValue: data.textValue || null,
        qualitativeValue: data.qualitativeValue || null,
        unit: parameter.unit,
        flag,
        comment: data.comment,
        status: "ENTERED",
        enteredById: session.user.id,
        ...refSnapshot,
      }
    });

    revalidatePath(`/laboratory/orders/${orderId}/results`);
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function submitForVerification(orderId: string): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.clinicId) return { success: false, error: "Unauthorized" };

  try {
    const order = await prisma.labOrder.findFirst({
      where: { id: orderId, clinicId: session.user.clinicId },
      include: { items: true, results: true }
    });
    if (!order) return { success: false, error: "Order not found" };

    // Fetch all parameters for the requested tests
    const testIds = order.items.map(i => i.testId);
    const tests = await prisma.laboratoryTest.findMany({
      where: { id: { in: testIds } },
      include: { parameters: true }
    });
    
    const allParams = tests.flatMap(t => t.parameters);
    const missingResults = allParams.filter(p => !order.results.some(r => r.parameterId === p.id));

    if (missingResults.length > 0) {
      return { success: false, error: `Missing results for ${missingResults.length} parameters` };
    }

    await prisma.labOrder.update({
      where: { id: orderId },
      data: { status: "RESULTED" }
    });

    await prisma.labResult.updateMany({
      where: { orderId, status: "ENTERED" },
      data: { status: "READY_FOR_VERIFICATION" }
    });

    revalidatePath(`/laboratory/orders/${orderId}/results`);
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function verifyOrder(orderId: string): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.clinicId || session.user.role === "LAB_TECHNICIAN" || session.user.role === "LAB_RECEPTIONIST") {
    return { success: false, error: "Unauthorized to verify" };
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.labOrder.update({
        where: { id: orderId },
        data: { status: "VERIFIED" }
      });
      await tx.labResult.updateMany({
        where: { orderId },
        data: {
          status: "VERIFIED",
          verifiedById: session.user.id,
          verifiedAt: new Date(),
        }
      });
      await tx.auditLog.create({
        data: {
          clinicId: session.user.clinicId!,
          userId: session.user.id,
          action: "LAB_ORDER_VERIFIED",
          entityType: "LAB_ORDER",
          entityId: orderId,
        }
      });
    });

    revalidatePath(`/laboratory/orders/${orderId}/results`);
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function returnForCorrection(orderId: string, reason: string): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.clinicId) return { success: false, error: "Unauthorized" };

  try {
    await prisma.$transaction(async (tx) => {
      await tx.labOrder.update({
        where: { id: orderId },
        data: { status: "PROCESSING" }
      });
      await tx.labResult.updateMany({
        where: { orderId },
        data: {
          status: "REJECTED",
          rejectionReason: reason,
        }
      });
    });

    revalidatePath(`/laboratory/orders/${orderId}/results`);
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}