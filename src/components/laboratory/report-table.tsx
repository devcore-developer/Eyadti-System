"use client";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Eye } from "lucide-react";
import Link from "next/link";

const statusColors: Record<string, string> = {
  READY: "bg-yellow-100 text-yellow-800",
  RELEASED: "bg-emerald-100 text-emerald-800",
  AMENDED: "bg-blue-100 text-blue-800",
};

export function ReportTable({ reports }: { reports: any[] }) {
  if (reports.length === 0) {
    return <div className="text-center py-12 text-muted-foreground">No reports found.</div>;
  }

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Report Number</TableHead>
            <TableHead>Patient</TableHead>
            <TableHead className="hidden md:table-cell">Released By</TableHead>
            <TableHead className="hidden md:table-cell">Released At</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="w-[50px]"></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {reports.map((report) => (
            <TableRow key={report.id}>
              <TableCell className="font-mono text-xs">{report.reportNumber}</TableCell>
              <TableCell className="font-medium">{report.patient?.fullName}</TableCell>
              <TableCell className="hidden md:table-cell">{report.releasedBy?.name || "-"}</TableCell>
              <TableCell className="hidden md:table-cell">{report.releasedAt ? new Date(report.releasedAt).toLocaleDateString() : "-"}</TableCell>
              <TableCell>
                <Badge className={statusColors[report.status] || "bg-gray-100"}>{report.status}</Badge>
              </TableCell>
              <TableCell>
                <Button asChild variant="ghost" size="icon">
                  <Link href={`/laboratory/reports/${report.id}`}>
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