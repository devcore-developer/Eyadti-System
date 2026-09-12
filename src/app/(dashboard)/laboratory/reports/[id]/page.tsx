import { getLabReportById } from "@/lib/actions/lab-reports";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui/card";
import { ReportActions } from "@/components/laboratory/report-actions";
import { PrintButton } from "@/components/laboratory/print-button";

// ✅ تم تعديل النوع ليكون Promise
export default async function ReportPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  // ✅ يجب عمل await للـ params
  const { id } = await params;
  
  const report = await getLabReportById(id);
  if (!report) return notFound();

  const data = report.reportData as any;

  return (
    <div className="p-4 md:p-6 space-y-6">
      <div className="flex flex-col md:flex-row justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold">Report Preview</h1>
          <p className="text-sm text-muted-foreground">{report.reportNumber} • Version {report.version}</p>
        </div>
        <div className="flex gap-2">
          <PrintButton />
          {report.status === "READY" && <ReportActions reportId={report.id} />}
        </div>
      </div>

      {/* A4 Report Layout */}
      <Card className="max-w-[800px] mx-auto p-8 md:p-12 shadow-lg print:shadow-none print:border-none print:p-0">
        {/* Header */}
        <div className="flex justify-between items-start border-b pb-4 mb-6">
          <div>
            <h2 className="text-xl font-bold">Nexora Laboratory</h2>
            <p className="text-xs text-muted-foreground">123 Medical St, Cairo, Egypt</p>
            <p className="text-xs text-muted-foreground">Tel: +20 100 000 0000</p>
          </div>
          <div className="text-right">
            <h3 className="font-bold text-lg">Laboratory Report</h3>
            <p className="text-xs text-muted-foreground">Report No: {report.reportNumber}</p>
            <p className="text-xs text-muted-foreground">Date: {new Date(report.releasedAt || report.generatedAt).toLocaleDateString()}</p>
          </div>
        </div>

        {/* Patient Info */}
        <div className="grid grid-cols-2 gap-4 mb-6 text-sm">
          <div>
            <p><span className="font-medium">Patient:</span> {data.patient.name}</p>
            <p><span className="font-medium">ID:</span> {data.patient.id}</p>
          </div>
          <div className="text-right">
            <p><span className="font-medium">Age:</span> {data.patient.age || "N/A"} | <span className="font-medium">Sex:</span> {data.patient.sex || "N/A"}</p>
            <p><span className="font-medium">Order:</span> {data.order.orderNumber}</p>
          </div>
        </div>

        {/* Results Table */}
        <table className="w-full text-sm border-t">
          <thead className="bg-muted/50">
            <tr>
              <th className="text-left p-2 border-b">Test / Parameter</th>
              <th className="text-left p-2 border-b">Result</th>
              <th className="text-left p-2 border-b">Unit</th>
              <th className="text-left p-2 border-b">Reference</th>
              <th className="text-left p-2 border-b">Flag</th>
            </tr>
          </thead>
          <tbody>
            {data.results.map((r: any, idx: number) => (
              <tr key={idx} className="border-b">
                <td className="p-2 font-medium">{r.testName}<br/><span className="text-xs text-muted-foreground">{r.parameterName}</span></td>
                <td className={`p-2 font-bold ${r.flag?.includes("CRITICAL") ? "text-red-600" : ""}`}>{r.value}</td>
                <td className="p-2 text-muted-foreground">{r.unit || "-"}</td>
                <td className="p-2 text-muted-foreground">{r.refRange}</td>
                <td className="p-2">
                  {r.flag && r.flag !== "NORMAL" && (
                    <span className={`text-xs font-bold ${r.flag?.includes("CRITICAL") ? "text-red-600" : "text-yellow-600"}`}>
                      {r.flag.replace("_", " ")}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Footer / Signature */}
        <div className="mt-12 flex justify-between items-end text-xs">
          <div>
            <p className="text-muted-foreground">This report is electronically generated.</p>
          </div>
          <div className="text-center">
            <div className="border-t border-black w-40 mb-1"></div>
            <p className="font-medium">{report.releasedBy?.name || "Authorized Signatory"}</p>
            <p className="text-muted-foreground">Laboratory Director</p>
          </div>
        </div>
      </Card>
    </div>
  );
}