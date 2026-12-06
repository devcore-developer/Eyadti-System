import { getPatientLabHistory } from "@/lib/actions/lab-reports";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { Eye } from "lucide-react";

export async function PatientLabHistory({ patientId }: { patientId: string }) {
  const reports = await getPatientLabHistory(patientId);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Laboratory History</CardTitle>
      </CardHeader>
      <CardContent>
        {reports.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">No released laboratory reports found.</p>
        ) : (
          <div className="space-y-3">
            {reports.map((report: any) => (
              <div key={report.id} className="flex items-center justify-between p-3 border rounded-lg">
                <div>
                  <p className="font-mono text-xs font-bold">{report.reportNumber}</p>
                  <p className="text-sm">{new Date(report.releasedAt!).toLocaleDateString()}</p>
                </div>
                <Button asChild variant="ghost" size="sm">
                  <Link href={`/laboratory/reports/${report.id}`}>
                    <Eye className="mr-2 h-4 w-4" /> View
                  </Link>
                </Button>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
