"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { generateLabReport } from "@/lib/actions/lab-reports";
import { useRouter } from "next/navigation";
import { FileText } from "lucide-react";
import { toast } from "sonner";

export function GenerateReportButton({ orderId }: { orderId: string }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const handleClick = () => {
    startTransition(async () => {
      const res = await generateLabReport(orderId);
      if (res.success && res.redirectTo) {
        router.push(res.redirectTo);
      } else {
        toast.error(res.error || "Failed to generate report. Ensure results are verified.");
      }
    });
  };

  return (
    <Button onClick={handleClick} disabled={isPending} variant="outline">
      <FileText className="mr-2 h-4 w-4" />
      {isPending ? "Generating..." : "Generate / View Report"}
    </Button>
  );
}