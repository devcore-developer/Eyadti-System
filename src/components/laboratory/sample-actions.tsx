"use client";

import { Button } from "@/components/ui/button";
import { receiveSample, startProcessing, rejectSample } from "@/lib/actions/lab-orders";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function SampleActions({ sample }: { sample: any }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const handleAction = async (action: "receive" | "process" | "reject") => {
    setLoading(true);
    try {
      let res;
      if (action === "receive") res = await receiveSample(sample.id);
      else if (action === "process") res = await startProcessing(sample.id);
      else if (action === "reject") {
        const reason = prompt("Enter rejection reason:");
        if (!reason) { setLoading(false); return; }
        res = await rejectSample(sample.id, reason);
      }

      if (res?.success) {
        toast.success("Sample updated successfully");
        router.refresh();
      } else {
        toast.error(res?.error || "Failed");
      }
    } catch {
      toast.error("Error");
    }
    setLoading(false);
  };

  if (sample.status === "COLLECTED") {
    return <Button size="sm" onClick={() => handleAction("receive")} disabled={loading}>Receive Sample</Button>;
  }
  if (sample.status === "RECEIVED") {
    return (
      <>
        <Button size="sm" onClick={() => handleAction("process")} disabled={loading}>Start Processing</Button>
        <Button size="sm" variant="destructive" onClick={() => handleAction("reject")} disabled={loading}>Reject</Button>
      </>
    );
  }
  return null;
}