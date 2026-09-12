"use client";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Eye } from "lucide-react";
import Link from "next/link";

const statusColors: Record<string, string> = {
  ORDERED: "bg-blue-100 text-blue-800",
  SAMPLE_COLLECTED: "bg-yellow-100 text-yellow-800",
  SAMPLE_RECEIVED: "bg-purple-100 text-purple-800",
  PROCESSING: "bg-orange-100 text-orange-800",
};

export function LabOrdersTable({ orders }: { orders: any[] }) {
  if (orders.length === 0) {
    return <div className="text-center py-12 text-muted-foreground">No lab orders found.</div>;
  }

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Order ID</TableHead>
            <TableHead>Patient</TableHead>
            <TableHead className="hidden md:table-cell">Tests</TableHead>
            <TableHead className="hidden md:table-cell">Priority</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="w-[50px]"></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.map((order) => (
            <TableRow key={order.id}>
              <TableCell className="font-mono text-xs">{order.orderNumber}</TableCell>
              <TableCell className="font-medium">{order.patient?.fullName}</TableCell>
              <TableCell className="hidden md:table-cell">{order._count?.items || 0} Tests</TableCell>
              <TableCell className="hidden md:table-cell">
                <Badge variant="outline" className={order.priority === "STAT" ? "border-red-500 text-red-500" : ""}>
                  {order.priority}
                </Badge>
              </TableCell>
              <TableCell>
                <Badge className={statusColors[order.status] || "bg-gray-100"}>
                  {order.status.replace(/_/g, " ")}
                </Badge>
              </TableCell>
              <TableCell>
                <Button asChild variant="ghost" size="icon">
                  <Link href={`/laboratory/orders/${order.id}`}>
                    <Eye className="h-4 w-4" />
                  </Link>
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}