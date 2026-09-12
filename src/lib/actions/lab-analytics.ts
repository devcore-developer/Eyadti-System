"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";

export async function getLabDashboardStats() {
  const session = await auth();
  if (!session?.user?.clinicId) return null;

  const clinicId = session.user.clinicId;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [
    ordersToday,
    samplesProcessing,
    resultsPending,
    reportsReleasedToday,
    criticalResults,
    labInvoices,
    labPaymentsToday
  ] = await Promise.all([
    prisma.labOrder.count({ where: { clinicId, createdAt: { gte: today } } }),
    prisma.labSample.count({ where: { clinicId, status: "PROCESSING" } }),
    prisma.labResult.count({ where: { clinicId, status: "READY_FOR_VERIFICATION" } }),
    prisma.labReport.count({ where: { clinicId, status: "RELEASED", releasedAt: { gte: today } } }),
    prisma.labResult.count({ where: { clinicId, flag: { in: ["CRITICAL_LOW", "CRITICAL_HIGH"] } } }),
    // ✅ تم التعديل إلى labOrders: { some: {} }
    prisma.invoice.findMany({ 
      where: { clinicId, labOrders: { some: {} } }, 
      include: { payments: true } 
    }),
    prisma.payment.findMany({ 
      where: { 
        clinicId, 
        invoice: { labOrders: { some: {} } }, 
        createdAt: { gte: today } 
      } 
    })
  ]);

  // ✅ تم التعديل إلى inv.amount
  const totalRevenue = labInvoices.reduce((acc, inv) => acc + Number(inv.amount), 0);
  const totalCollected = labInvoices.reduce((acc, inv) => acc + inv.payments.reduce((s, p) => s + Number(p.amount), 0), 0);
  const outstanding = totalRevenue - totalCollected;
  const collectedToday = labPaymentsToday.reduce((acc, p) => acc + Number(p.amount), 0);

  return {
    ordersToday,
    samplesProcessing,
    resultsPending,
    reportsReleasedToday,
    criticalResults,
    totalRevenue,
    totalCollected,
    outstanding,
    collectedToday,
    unpaidOrders: labInvoices.filter(inv => inv.status === "UNPAID").length
  };
}