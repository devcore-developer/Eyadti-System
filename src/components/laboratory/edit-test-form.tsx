"use client";

import { useState, useTransition, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { updateLabTest } from "@/lib/actions/laboratory";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

export function EditTestForm({ test, categories }: { test: any; categories: any[] }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  
  const [name, setName] = useState(test.name);
  const [code, setCode] = useState(test.code || "");
  const [categoryId, setCategoryId] = useState(test.categoryId);
  const [price, setPrice] = useState(String(test.price));
  const [specimenType, setSpecimenType] = useState(test.specimenType || "Blood");
  const [method, setMethod] = useState(test.method || "Automated Analyzer");
  const [turnaroundTime, setTurnaroundTime] = useState(test.turnaroundTime || "24 hours");
  const [isActive, setIsActive] = useState(test.isActive);

  // ✅ دمج الفئة الحالية للاختبار مع قائمة الفئات لتجنب ظهور الـ ID
  const allCategories = useMemo(() => {
    if (!test.categoryId) return categories;
    const exists = categories.find(c => c.id === test.categoryId);
    if (!exists && test.category) {
      return [...categories, test.category];
    }
    return categories;
  }, [categories, test]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateLabTest(test.id, { 
        name, 
        code, 
        categoryId, 
        price: parseFloat(price) || 0, 
        specimenType, 
        method, 
        turnaroundTime,
        isActive
      });
      if (res.success) {
        toast.success("Test updated successfully");
        router.push("/laboratory/tests");
        router.refresh();
      } else {
        toast.error(res.error || "Failed to update test");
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
          <Input value={code} onChange={(e) => setCode(e.target.value)} />
        </div>
      </div>

      <div className="grid gap-2">
        <Label>Category</Label>
        <Select onValueChange={(val) => setCategoryId(val ?? "")} value={categoryId}>
          <SelectTrigger><SelectValue placeholder="Select category..." /></SelectTrigger>
          <SelectContent>
            {allCategories.map((cat) => (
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
          <Input value={turnaroundTime} onChange={(e) => setTurnaroundTime(e.target.value)} />
        </div>
      </div>

      <div className="flex items-center gap-2">
        <input 
          type="checkbox" 
          id="isActive" 
          checked={isActive} 
          onChange={(e) => setIsActive(e.target.checked)} 
          className="h-4 w-4 rounded border-gray-300"
        />
        <Label htmlFor="isActive">Test is Active</Label>
      </div>

      <Button type="submit" disabled={isPending} className="w-full">
        {isPending ? "Saving..." : "Update Test"}
      </Button>
    </form>
  );
}