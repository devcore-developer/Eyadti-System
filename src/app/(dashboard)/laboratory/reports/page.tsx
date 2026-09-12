import { getLabReports } from "@/lib/actions/lab-reports";
import { Card } from "@/components/ui/card";
import { ReportTable } from "@/components/laboratory/report-table";
import { ReportFilters } from "@/components/laboratory/report-filters";
import { FileText } from "lucide-react";

// ✅ تم تعديل النوع ليكون Promise
export default async function LabReportsPage({ searchParams }: { searchParams: Promise<{ search?: string; status?: string }> }) {
  // ✅ يجب عمل await للـ searchParams
  const resolvedSearchParams = await searchParams;
  const search = resolvedSearchParams.search || "";
  const status = resolvedSearchParams.status || "ALL";

  const reports = await getLabReports({ search, status });

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight flex items-center gap-2">
          <FileText className="h-6 w-6 text-[#6B9CFF]" />
          Laboratory Reports
        </h1>
        <p className="text-muted-foreground text-sm mt-1">Manage and release final laboratory reports.</p>
      </div>

      <ReportFilters />

      <Card className="border-none shadow-sm">
        <ReportTable reports={reports} />
      </Card>
    </div>
  );
}