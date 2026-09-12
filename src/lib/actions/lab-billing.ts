"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export async function createLabInvoice(orderId: string): Promise<void> {
  const session = await auth();
  if (!session?.user?.clinicId) throw new Error("Unauthorized");

  try {
    const order = await prisma.labOrder.findFirst({
      where: { id: orderId, clinicId: session.user.clinicId },
      include: { items: true, patient: true }
    });

    if (!order) throw new Error("Order not found");
    if (order.invoiceId) throw new Error("Invoice already exists");

    const total = order.items.reduce((sum, item) => sum + Number(item.price), 0);

    const invoice = await prisma.$transaction(async (tx) => {
      const count = await tx.invoice.count({ where: { clinicId: session.user.clinicId } });
      const invoiceNumber = `INV-LAB-${new Date().getFullYear()}-${String(count + 1).padStart(6, "0")}`;

      const newInvoice = await tx.invoice.create({
        data: {
          clinicId: session.user.clinicId,
          patientId: order.patientId,
          invoiceNumber,
          amount: total, // ✅ تم التعديل إلى amount
          status: "UNPAID",
          items: {
            create: order.items.map(item => ({
              description: item.testName,
              quantity: 1,
              unitPrice: item.price,
              total: item.price,
            }))
          }
        }
      });

      await tx.labOrder.update({
        where: { id: orderId },
        data: { invoiceId: newInvoice.id }
      });

      return newInvoice;
    });

    revalidatePath(`/laboratory/orders/${orderId}`);
    revalidatePath(`/laboratory/billing`);
    
    // ✅ توجيه مباشر لصفحة الفاتورة
    redirect(`/invoices/${invoice.id}`);
  } catch (error: any) {
    throw error;
  }
}

export async function getLabBillingData() {
  const session = await auth();
  if (!session?.user?.clinicId) return [];

  const orders = await prisma.labOrder.findMany({
    where: { clinicId: session.user.clinicId, invoiceId: { not: null } },
    include: {
      patient: { select: { fullName: true } },
      invoice: { include: { payments: true } },
      _count: { select: { items: true } }
    },
    orderBy: { createdAt: "desc" },
    take: 50
  });

  return orders.map(order => {
    const total = Number(order.invoice?.amount || 0); // ✅ تم التعديل إلى amount
    const paid = order.invoice?.payments.reduce((sum, p) => sum + Number(p.amount), 0) || 0;
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      patientName: order.patient.fullName,
      testCount: order._count.items,
      total,
      paid,
      remaining: total - paid,
      status: order.invoice?.status || "UNPAID",
      invoiceId: order.invoiceId,
      date: order.createdAt
    };
  });
}