import { getLabTestById } from "@/lib/actions/laboratory";
import { notFound } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ArrowLeft, PlusCircle } from "lucide-react";
import Link from "next/link";

// ✅ تم تعديل النوع ليكون Promise
export default async function TestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  // ✅ يجب عمل await للـ params
  const { id } = await params;
  
  const test = await getLabTestById(id);
  if (!test) return notFound();

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex items-center gap-4">
        <Link href="/laboratory/tests" className="p-2 rounded-md hover:bg-muted">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            {test.name}
            {test.nameAr && <span className="text-muted-foreground text-lg">({test.nameAr})</span>}
          </h1>
          <p className="text-sm text-muted-foreground">Code: {test.code || "N/A"}</p>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <Card className="md:col-span-1">
          <CardHeader><CardTitle>Test Information</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Category:</span> <span>{test.category?.name}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Specimen:</span> <span>{test.specimenType || "N/A"}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Method:</span> <span>{test.method || "N/A"}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Price:</span> <span className="font-bold">{Number(test.price).toFixed(2)} EGP</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Turnaround:</span> <span>{test.turnaroundTime || "N/A"}</span></div>
            <div className="flex justify-between items-center"><span className="text-muted-foreground">Status:</span> 
              <Badge variant={test.isActive ? "default" : "secondary"}>{test.isActive ? "Active" : "Inactive"}</Badge>
            </div>
          </CardContent>
        </Card>

        <Card className="md:col-span-2">
          <CardHeader>
            <div className="flex justify-between items-center">
              <CardTitle>Parameters & Reference Ranges</CardTitle>
              <Button size="sm" variant="outline">
                <PlusCircle className="mr-2 h-4 w-4" /> Add Parameter
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {test.parameters.length === 0 ? (
              <div className="text-center py-8 text-sm text-muted-foreground">
                No parameters defined for this test yet.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Parameter</TableHead>
                    <TableHead>Unit</TableHead>
                    <TableHead>Ranges</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {test.parameters.map((param: any) => (
                    <TableRow key={param.id}>
                      <TableCell className="font-medium">
                        {param.name}
                        {param.nameAr && <div className="text-xs text-muted-foreground">{param.nameAr}</div>}
                      </TableCell>
                      <TableCell>{param.unit || "-"}</TableCell>
                      <TableCell>
                        {param.referenceRanges.length > 0 ? (
                          <div className="space-y-1">
                            {param.referenceRanges.map((range: any) => (
                              <div key={range.id} className="text-xs">
                                {range.referenceText ? (
                                  <span className="text-muted-foreground">{range.referenceText}</span>
                                ) : (
                                  <span>
                                    {range.lowerLimit} - {range.upperLimit}
                                    {range.sex && <span className="text-muted-foreground ml-1">({range.sex})</span>}
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">No ranges</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}