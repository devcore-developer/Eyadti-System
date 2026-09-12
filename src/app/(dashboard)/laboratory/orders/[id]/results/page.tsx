import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { notFound, redirect } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ResultEntryForm } from "@/components/laboratory/result-entry-form";
import { VerifyActions } from "@/components/laboratory/verify-actions";
import { AlertTriangle, CheckCircle2 } from "lucide-react";

// ✅ تم تعديل النوع ليكون Promise
export default async function ResultsEntryPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.clinicId) redirect("/login");

  // ✅ يجب عمل await للـ params
  const { id } = await params;
  
  const order = await prisma.labOrder.findFirst({
    where: { id, clinicId: session.user.clinicId },
    include: {
      patient: true,
      items: true,
      results: true
    }
  });

  if (!order) return notFound();
  
  // جلب الاختبارات والباراميترات بشكل منفصل بناءً على الـ testIds الموجودة في الطلب
  const testIds = order.items.map(item => item.testId);
  const tests = await prisma.laboratoryTest.findMany({
    where: { id: { in: testIds }, clinicId: session.user.clinicId },
    include: {
      parameters: {
        orderBy: { displayOrder: "asc" },
        include: { referenceRanges: true }
      }
    }
  });

  const isVerified = order.status === "VERIFIED";
  const hasCritical = order.results.some(r => r.flag?.includes("CRITICAL"));

  return (
    <div className="p-4 md:p-6 space-y-6">
      <div className="flex flex-col md:flex-row justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Results Entry</h1>
          <p className="text-sm text-muted-foreground">Order: {order.orderNumber} • Patient: {order.patient.fullName}</p>
        </div>
        {!isVerified && order.status === "RESULTED" && session.user.role !== "LAB_TECHNICIAN" && (
          <VerifyActions orderId={order.id} />
        )}
      </div>

      {hasCritical && (
        <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-300 p-4 rounded-lg flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 mt-0.5" />
          <div>
            <h4 className="font-bold">Critical Result Alert</h4>
            <p className="text-sm">This order contains critical values that require immediate medical attention and verification.</p>
          </div>
        </div>
      )}

      {isVerified && (
        <div className="bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 p-4 rounded-lg flex items-start gap-3">
          <CheckCircle2 className="h-5 w-5 mt-0.5" />
          <div>
            <h4 className="font-bold">Results Verified</h4>
            <p className="text-sm">These results are locked. Any modification requires an authorized correction workflow.</p>
          </div>
        </div>
      )}

      <div className="space-y-6">
        {tests.map((test) => {
          // جلب الـ OrderItem الخاص بهذا الاختبار
          const orderItem = order.items.find(i => i.testId === test.id);
          if (!orderItem) return null;
          
          return (
            <Card key={test.id} className="border-none shadow-sm">
              <CardHeader>
                <CardTitle className="text-lg">{test.name}</CardTitle>
              </CardHeader>
              <CardContent>
                <ResultEntryForm 
                  orderId={order.id} 
                  testId={test.id} 
                  parameters={test.parameters} 
                  existingResults={order.results.filter(r => r.orderItemId === orderItem.id)}
                  isLocked={isVerified}
                />
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}