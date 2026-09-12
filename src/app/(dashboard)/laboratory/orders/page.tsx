import { getLabOrders } from "@/lib/actions/lab-orders";
import { Card } from "@/components/ui/card";
import { LabOrdersTable } from "@/components/laboratory/order-table";
import { LabOrderFilters } from "@/components/laboratory/order-filters";
import { Button } from "@/components/ui/button";
import { PlusCircle, FlaskConical } from "lucide-react";
import Link from "next/link";

// ✅ تم تعديل النوع ليكون Promise
export default async function LabOrdersPage({ searchParams }: { searchParams: Promise<{ search?: string; status?: string }> }) {
  // ✅ يجب عمل await للـ searchParams
  const resolvedSearchParams = await searchParams;
  const search = resolvedSearchParams.search || "";
  const status = resolvedSearchParams.status || "ALL";

  const orders = await getLabOrders({ search, status });

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight flex items-center gap-2">
            <FlaskConical className="h-6 w-6 text-[#6B9CFF]" />
            Laboratory Orders
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            Manage patient lab requests and sample tracking.
          </p>
        </div>
        <Button asChild size="sm">
          <Link href="/laboratory/orders/new">
            <PlusCircle className="mr-2 h-4 w-4" /> New Lab Order
          </Link>
        </Button>
      </div>

      <LabOrderFilters />

      <Card className="border-none shadow-sm">
        <LabOrdersTable orders={orders} />
      </Card>
    </div>
  );
}