import { getLabBillingData } from "@/lib/actions/lab-billing";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { Receipt } from "lucide-react";

export default async function LabBillingPage() {
  const billingData = await getLabBillingData();

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight flex items-center gap-2">
          <Receipt className="h-6 w-6 text-[#6B9CFF]" />
          Laboratory Billing
        </h1>
        <p className="text-muted-foreground text-sm mt-1">Manage laboratory invoices and payments.</p>
      </div>

      <Card className="border-none shadow-sm">
        {billingData.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            No laboratory invoices found. Generate an invoice from a lab order.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Patient</TableHead>
                  <TableHead className="hidden md:table-cell">Tests</TableHead>
                  <TableHead>Total</TableHead>
                  <TableHead className="hidden md:table-cell">Paid</TableHead>
                  <TableHead>Remaining</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[50px]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {billingData.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-mono text-xs">{item.orderNumber}</TableCell>
                    <TableCell className="font-medium">{item.patientName}</TableCell>
                    <TableCell className="hidden md:table-cell">{item.testCount}</TableCell>
                    <TableCell>{item.total.toFixed(2)} EGP</TableCell>
                    <TableCell className="hidden md:table-cell">{item.paid.toFixed(2)} EGP</TableCell>
                    <TableCell>{item.remaining.toFixed(2)} EGP</TableCell>
                    <TableCell>
                      <Badge variant={item.status === "PAID" ? "default" : "secondary"} className={item.status === "PAID" ? "bg-[#6BCB77]/10 text-[#6BCB77]" : ""}>
                        {item.status.replace(/_/g, " ")}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {item.invoiceId && (
                        <Button asChild variant="ghost" size="sm">
                          <Link href={`/invoices/${item.invoiceId}`}>View</Link>
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
    </div>
  );
}