"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createLabTest } from "@/lib/actions/laboratory";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

export function NewTestForm({ categories }: { categories: any[] }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [price, setPrice] = useState("");
  const [specimenType, setSpecimenType] = useState("Blood");
  const [method, setMethod] = useState("Automated Analyzer");
  const [turnaroundTime, setTurnaroundTime] = useState("24 hours");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoryId) {
      toast.error("Please select a category");
      return;
    }
    startTransition(async () => {
      const res = await createLabTest({ 
        name, 
        code, 
        categoryId, 
        price: parseFloat(price) || 0, 
        specimenType, 
        method, 
        turnaroundTime,
        isActive: true
      });
      if (res.success) {
        toast.success("Test created successfully");
        router.push("/laboratory/tests");
        router.refresh();
      } else {
        toast.error(res.error || "Failed to create test");
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid md:grid-cols-2 gap-4">
        <div className="grid gap-2">
          <Label>Test Name (English)</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div className="grid gap-2">
          <Label>Test Code</Label>
          <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="CBC, LFT, etc." />
        </div>
      </div>

      <div className="grid gap-2">
        <Label>Category</Label>
        {/* ✅ تم تعديل onValueChange لتقبل null وتحويله ل string فارغ */}
        <Select onValueChange={(val) => setCategoryId(val ?? "")} value={categoryId}>
          <SelectTrigger><SelectValue placeholder="Select category..." /></SelectTrigger>
          <SelectContent>
            {categories.map((cat) => (
              <SelectItem key={cat.id} value={cat.id}>{cat.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="grid gap-2">
          <Label>Specimen Type</Label>
          <Input value={specimenType} onChange={(e) => setSpecimenType(e.target.value)} />
        </div>
        <div className="grid gap-2">
          <Label>Method</Label>
          <Input value={method} onChange={(e) => setMethod(e.target.value)} />
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="grid gap-2">
          <Label>Price (EGP)</Label>
          <Input type="number" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} required />
        </div>
        <div className="grid gap-2">
          <Label>Turnaround Time</Label>
          <Input value={turnaroundTime} onChange={(e) => setTurnaroundTime(e.target.value)} placeholder="e.g. 2 hours" />
        </div>
      </div>

      <Button type="submit" disabled={isPending} className="w-full">
        {isPending ? "Saving..." : "Create Test"}
      </Button>
    </form>
  );
}