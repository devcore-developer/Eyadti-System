"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { releaseLabReport } from "@/lib/actions/lab-reports";
import { toast } from "sonner";
import { CheckCircle } from "lucide-react";

export function ReportActions({ reportId }: { reportId: string }) {
  const [isPending, startTransition] = useTransition();

  const handleRelease = () => {
    startTransition(async () => {
      const res = await releaseLabReport(reportId);
      if (res.success) toast.success("Report Released Successfully");
      else toast.error(res.error || "Failed to release");
    });
  };

  return (
    <Button onClick={handleRelease} disabled={isPending}>
      <CheckCircle className="mr-2 h-4 w-4" /> Release Report
    </Button>
  );
}