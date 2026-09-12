"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { verifyOrder, returnForCorrection } from "@/lib/actions/lab-results";
import { toast } from "sonner";
import { CheckCircle, Undo2 } from "lucide-react";

export function VerifyActions({ orderId }: { orderId: string }) {
  const [isPending, startTransition] = useTransition();
  const [showReturn, setShowReturn] = useState(false);
  const [reason, setReason] = useState("");

  const handleVerify = () => {
    startTransition(async () => {
      const res = await verifyOrder(orderId);
      if (res.success) toast.success("Order Verified Successfully");
      else toast.error(res.error || "Failed");
    });
  };

  const handleReturn = () => {
    if (!reason) { toast.error("Reason is required"); return; }
    startTransition(async () => {
      const res = await returnForCorrection(orderId, reason);
      if (res.success) { toast.success("Returned for correction"); setShowReturn(false); }
      else toast.error(res.error || "Failed");
    });
  };

  if (showReturn) {
    return (
      <div className="flex flex-col md:flex-row gap-2 items-end">
        <textarea 
          className="w-full md:w-[300px] p-2 border rounded text-sm" 
          placeholder="Reason for return..." 
          value={reason} 
          onChange={(e) => setReason(e.target.value)} 
        />
        <div className="flex gap-2">
          <Button variant="destructive" onClick={handleReturn} disabled={isPending}>Confirm Return</Button>
          <Button variant="ghost" onClick={() => setShowReturn(false)}>Cancel</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-2">
      <Button variant="outline" onClick={() => setShowReturn(true)}>
        <Undo2 className="mr-2 h-4 w-4" /> Return for Correction
      </Button>
      <Button onClick={handleVerify} disabled={isPending}>
        <CheckCircle className="mr-2 h-4 w-4" /> Verify Results
      </Button>
    </div>
  );
}