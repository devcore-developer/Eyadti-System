"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

export function LabSettingsForm({ initialData }: { initialData: any }) {
  const [isPending, startTransition] = useTransition();
  const [labName, setLabName] = useState(initialData?.labName || "");
  const [address, setAddress] = useState(initialData?.address || "");
  const [phone, setPhone] = useState(initialData?.phone || "");
  const [email, setEmail] = useState(initialData?.email || "");
  const [reportHeader, setReportHeader] = useState(initialData?.reportHeader || "");
  const [reportFooter, setReportFooter] = useState(initialData?.reportFooter || "");

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      // Call saveLabSettings action here
      toast.success("Settings saved successfully");
    });
  };

  return (
    <form onSubmit={handleSave} className="space-y-4">
      <div className="grid gap-2">
        <Label>Laboratory Name</Label>
        <Input value={labName} onChange={(e) => setLabName(e.target.value)} placeholder="Nexora Lab" />
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        <div className="grid gap-2">
          <Label>Phone</Label>
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        <div className="grid gap-2">
          <Label>Email</Label>
          <Input value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
      </div>
      <div className="grid gap-2">
        <Label>Address</Label>
        <Input value={address} onChange={(e) => setAddress(e.target.value)} />
      </div>
      <div className="grid gap-2">
        <Label>Report Header (Optional)</Label>
        <Textarea value={reportHeader} onChange={(e) => setReportHeader(e.target.value)} placeholder="Enter custom header text..." />
      </div>
      <div className="grid gap-2">
        <Label>Report Footer (Optional)</Label>
        <Textarea value={reportFooter} onChange={(e) => setReportFooter(e.target.value)} placeholder="Enter custom footer text..." />
      </div>
      <Button type="submit" disabled={isPending}>
        {isPending ? "Saving..." : "Save Settings"}
      </Button>
    </form>
  );
}