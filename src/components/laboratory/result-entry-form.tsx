"use client";

import { useState, useTransition } from "react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { saveLabResult, submitForVerification } from "@/lib/actions/lab-results";
import { toast } from "sonner";
import { CheckCircle, Save } from "lucide-react";

const flagColors: Record<string, string> = {
  NORMAL: "bg-emerald-100 text-emerald-800",
  LOW: "bg-yellow-100 text-yellow-800",
  HIGH: "bg-yellow-100 text-yellow-800",
  CRITICAL_LOW: "bg-red-100 text-red-800",
  CRITICAL_HIGH: "bg-red-100 text-red-800",
};

export function ResultEntryForm({ orderId, parameters, existingResults, isLocked }: { 
  orderId: string; 
  testId: string; 
  parameters: any[]; 
  existingResults: any[];
  isLocked: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [results, setResults] = useState<Record<string, any>>(
    existingResults.reduce((acc, r) => ({ ...acc, [r.parameterId]: r }), {})
  );

  const handleChange = (paramId: string, field: string, value: string) => {
    setResults(prev => ({
      ...prev,
      [paramId]: { ...(prev[paramId] || {}), [field]: value }
    }));
  };

  const handleSave = (paramId: string) => {
    startTransition(async () => {
      const data = results[paramId] || {};
      const res = await saveLabResult(orderId, paramId, data);
      if (res.success) {
        toast.success("Result saved");
      } else {
        toast.error(res.error || "Failed to save");
      }
    });
  };

  const handleSubmitAll = () => {
    startTransition(async () => {
      // Save all unsaved changes first
      for (const param of parameters) {
        if (results[param.id]) {
          await saveLabResult(orderId, param.id, results[param.id]);
        }
      }
      const res = await submitForVerification(orderId);
      if (res.success) toast.success("Submitted for verification");
      else toast.error(res.error || "Failed to submit");
    });
  };

  return (
    <div className="space-y-4">
      <div className="hidden md:grid grid-cols-12 gap-4 text-xs font-medium text-muted-foreground px-2">
        <div className="col-span-4">Parameter</div>
        <div className="col-span-3">Result</div>
        <div className="col-span-2">Unit</div>
        <div className="col-span-2">Reference</div>
        <div className="col-span-1">Flag</div>
      </div>

      {parameters.map((param) => {
        const result = results[param.id] || {};
        return (
          <div key={param.id} className="grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-4 items-center border-b pb-4">
            <div className="md:col-span-4">
              <p className="font-medium text-sm">{param.name}</p>
              {param.nameAr && <p className="text-xs text-muted-foreground">{param.nameAr}</p>}
            </div>
            
            <div className="md:col-span-3">
              {param.resultType === "NUMERIC" && (
                <Input 
                  type="number" 
                  step="0.01" 
                  defaultValue={result.numericValue || ""} 
                  onChange={(e) => handleChange(param.id, "numericValue", e.target.value)} 
                  disabled={isLocked}
                />
              )}
              {param.resultType === "TEXT" && (
                <Input 
                  defaultValue={result.textValue || ""} 
                  onChange={(e) => handleChange(param.id, "textValue", e.target.value)} 
                  disabled={isLocked}
                />
              )}
              {param.resultType === "POSITIVE_NEGATIVE" && (
                <Select 
                  defaultValue={result.qualitativeValue || ""} 
                  onValueChange={(val) => handleChange(param.id, "qualitativeValue", val)}
                  disabled={isLocked}
                >
                  <SelectTrigger><SelectValue placeholder="Select..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Positive">Positive</SelectItem>
                    <SelectItem value="Negative">Negative</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </div>

            <div className="md:col-span-2 text-sm text-muted-foreground">{param.unit || "-"}</div>
            <div className="md:col-span-2 text-xs text-muted-foreground">
              {result.refLower && result.refUpper ? `${result.refLower} - ${result.refUpper}` : result.refText || "N/A"}
            </div>
            <div className="md:col-span-1 flex items-center gap-2">
              {result.flag && <Badge className={flagColors[result.flag] || ""}>{result.flag}</Badge>}
              {!isLocked && (
                <Button size="icon" variant="ghost" onClick={() => handleSave(param.id)} disabled={isPending}>
                  <Save className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        );
      })}

      {!isLocked && (
        <Button onClick={handleSubmitAll} disabled={isPending} className="w-full md:w-auto">
          <CheckCircle className="mr-2 h-4 w-4" /> Submit All For Verification
        </Button>
      )}
    </div>
  );
}