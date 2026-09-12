import { getLabReports } from "@/lib/actions/lab-reports";
import { Card } from "@/components/ui/card";
import { ReportTable } from "@/components/laboratory/report-table";
import { ReportFilters } from "@/components/laboratory/report-filters";
import { FileText } from "lucide-react";

export default async function LabReportsPage({ searchParams }: { searchParams: { search?: string; status?: string } }) {
  const search = searchParams.search || "";
  const status = searchParams.status || "ALL";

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