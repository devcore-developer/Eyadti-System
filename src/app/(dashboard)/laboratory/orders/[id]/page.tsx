import { getLabOrderById } from "@/lib/actions/lab-orders";
import { createLabInvoice } from "@/lib/actions/lab-billing";
import { notFound } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SampleActions } from "@/components/laboratory/sample-actions";
import { GenerateReportButton } from "@/components/laboratory/generate-report-button";
import Link from "next/link";
import { ArrowLeft, Receipt, Eye, FlaskConical } from "lucide-react";

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  // ✅ استخراج الـ id من Promise
  const { id } = await params;
  const order = await getLabOrderById(id);
  
  if (!order) return notFound();

  // الحالات التي تسمح بالدخول لإدخال النتائج
  const canEnterResults = order.status === "PROCESSING" || order.status === "RESULTED" || order.status === "VERIFIED";

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <Link href="/laboratory/orders" className="inline-flex items-center text-sm text-muted-foreground hover:text-primary mb-2 transition-colors">
            <ArrowLeft className="mr-1 h-3 w-3" /> Back to Orders
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">{order.orderNumber}</h1>
          <p className="text-sm text-muted-foreground">Ordered at: {new Date(order.orderedAt).toLocaleString()}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {/* زر الدخول لصفحة النتائج */}
          {canEnterResults && (
            <Button asChild>
              <Link href={`/laboratory/orders/${order.id}/results`}>
                <FlaskConical className="mr-2 h-4 w-4" /> Enter / View Results
              </Link>
            </Button>
          )}

          {/* زر توليد التقرير (يظهر فقط إذا تم التحقق من النتائج) */}
          {order.status === "VERIFIED" && (
            <GenerateReportButton orderId={order.id} />
          )}

          {/* زر إنشاء الفاتورة إذا لم تكن موجودة */}
          {!order.invoiceId && order.status !== "CANCELLED" && (
            <form action={createLabInvoice.bind(null, order.id)}>
              <button 
                type="submit" 
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#5BC0BE] to-[#6B9CFF] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:-translate-y-0.5 transition-all duration-200"
              >
                <Receipt className="h-4 w-4" /> Generate Invoice
              </button>
            </form>
          )}

          {/* زر عرض الفاتورة إذا كانت موجودة */}
          {order.invoiceId && (
            <Button asChild variant="outline">
              <Link href={`/invoices/${order.invoiceId}`}>
                <Eye className="mr-2 h-4 w-4" /> View Invoice
              </Link>
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <Card className="md:col-span-1 border-none shadow-sm">
          <CardHeader><CardTitle className="text-base">Patient Info</CardTitle></CardHeader>
          <CardContent>
            <p className="font-medium text-foreground">{order.patient?.fullName}</p>
            <p className="text-sm text-muted-foreground mt-1">{order.patient?.phone || "No phone"}</p>
          </CardContent>
        </Card>

        <Card className="md:col-span-2 border-none shadow-sm">
          <CardHeader><CardTitle className="text-base">Requested Tests</CardTitle></CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {order.items.map((item: any) => (
                <li key={item.id} className="flex justify-between items-center border-b border-border/50 pb-2 last:border-0">
                  <span className="text-sm font-medium text-foreground">{item.testName}</span>
                  <span className="text-sm font-bold text-foreground">{Number(item.price).toFixed(2)} EGP</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card className="border-none shadow-sm">
        <CardHeader><CardTitle className="text-base">Samples</CardTitle></CardHeader>
        <CardContent>
          {order.samples.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">No samples registered.</p>
          ) : (
            <div className="space-y-4">
              {order.samples.map((sample: any) => (
                <div key={sample.id} className="flex flex-col md:flex-row justify-between border border-border/50 p-4 rounded-lg gap-4 bg-muted/20">
                  <div>
                    <p className="font-mono font-bold text-sm text-foreground">{sample.sampleNumber}</p>
                    <p className="text-sm text-muted-foreground mt-1">Specimen: {sample.specimenType}</p>
                    <Badge className="mt-2">{sample.status.replace(/_/g, " ")}</Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <SampleActions sample={sample} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}