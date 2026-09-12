"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { ActionResult } from "@/types";
import { differenceInYears } from "date-fns";

async function generateReportNumber(clinicId: string, tx: any) {
  const year = new Date().getFullYear();
  const count = await tx.labReport.count({ where: { clinicId } });
  return `LAB-RPT-${year}-${String(count + 1).padStart(6, "0")}`;
}

export async function generateLabReport(orderId: string): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.clinicId) return { success: false, error: "Unauthorized" };

  try {
    const order = await prisma.labOrder.findFirst({
      where: { id: orderId, clinicId: session.user.clinicId, status: "VERIFIED" },
      include: {
        patient: true,
        items: true,
        samples: true,
        // ✅ تم إصلاح الاستعلام هنا لتشمل test داخل parameter
        results: { 
          include: { 
            parameter: { 
              include: { test: true } 
            } 
          } 
        }
      }
    });

    if (!order) return { success: false, error: "Verified order not found" };

    // Check if report already exists for this order
    const existingReport = await prisma.labReport.findFirst({
      where: { orderId, status: { in: ["DRAFT", "READY", "RELEASED"] } }
    });
    if (existingReport) return { success: true, redirectTo: `/laboratory/reports/${existingReport.id}` };

    // Build Historical Snapshot
    const reportData = {
      patient: {
        name: order.patient.fullName,
        id: order.patient.id,
        age: order.patient.dateOfBirth ? differenceInYears(new Date(), new Date(order.patient.dateOfBirth)) : null,
        sex: order.patient.gender,
        phone: order.patient.phone,
      },
      order: {
        orderNumber: order.orderNumber,
        orderedAt: order.orderedAt,
        referringDoctor: order.referringDoctor,
      },
      samples: order.samples.map(s => ({
        sampleNumber: s.sampleNumber,
        specimenType: s.specimenType,
        collectedAt: s.collectedAt,
        receivedAt: s.receivedAt,
      })),
      results: order.results.map(r => ({
        testName: r.parameter?.test?.name || order.items.find(i => i.id === r.orderItemId)?.testName,
        parameterName: r.parameter?.name,
        value: r.numericValue || r.textValue || r.qualitativeValue,
        unit: r.unit,
        flag: r.flag,
        refRange: r.refText || (r.refLower && r.refUpper ? `${r.refLower} - ${r.refUpper}` : "N/A"),
        comment: r.comment,
      })),
    };

    const report = await prisma.$transaction(async (tx) => {
      const reportNumber = await generateReportNumber(session.user.clinicId!, tx);
      return tx.labReport.create({
        data: {
          clinicId: session.user.clinicId!,
          orderId: order.id,
          patientId: order.patientId,
          reportNumber,
          status: "READY",
          reportData: reportData as any,
        }
      });
    });

    revalidatePath(`/laboratory/reports`);
    return { success: true, redirectTo: `/laboratory/reports/${report.id}` };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function releaseLabReport(reportId: string): Promise<ActionResult> {
  const session = await auth();
  if (!session?.user?.clinicId || session.user.role === "LAB_TECHNICIAN" || session.user.role === "LAB_RECEPTIONIST") {
    return { success: false, error: "Unauthorized to release report" };
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.labReport.update({
        where: { id: reportId, clinicId: session.user.clinicId },
        data: {
          status: "RELEASED",
          releasedAt: new Date(),
          releasedById: session.user.id,
        }
      });
      await tx.auditLog.create({
        data: {
          clinicId: session.user.clinicId!,
          userId: session.user.id,
          action: "LAB_REPORT_RELEASED",
          entityType: "LAB_REPORT",
          entityId: reportId,
        }
      });
    });

    revalidatePath(`/laboratory/reports/${reportId}`);
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function getLabReports({ search = "", status = "ALL" }: { search?: string; status?: string }) {
  const session = await auth();
  if (!session?.user?.clinicId) return [];

  return prisma.labReport.findMany({
    where: {
      clinicId: session.user.clinicId,
      AND: [
        search ? {
          OR: [
            { reportNumber: { contains: search, mode: "insensitive" } },
            { patient: { fullName: { contains: search, mode: "insensitive" } } },
            { order: { orderNumber: { contains: search, mode: "insensitive" } } }
          ]
        } : {},
        status !== "ALL" ? { status: status as any } : {}
      ]
    },
    include: {
      patient: { select: { fullName: true } },
      releasedBy: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 50
  });
}

export async function getLabReportById(reportId: string) {
  const session = await auth();
  if (!session?.user?.clinicId) return null;

  return prisma.labReport.findFirst({
    where: { id: reportId, clinicId: session.user.clinicId },
    include: {
      patient: true,
      order: true,
      releasedBy: { select: { name: true } },
    }
  });
}

export async function getPatientLabHistory(patientId: string) {
  const session = await auth();
  if (!session?.user?.clinicId) return [];

  return prisma.labReport.findMany({
    where: {
      clinicId: session.user.clinicId,
      patientId,
      status: "RELEASED"
    },
    orderBy: { releasedAt: "desc" },
    take: 20
  });
}