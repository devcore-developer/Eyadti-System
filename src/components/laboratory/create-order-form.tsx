"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createLabOrder } from "@/lib/actions/lab-orders";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

export function CreateLabOrderForm({ tests }: { tests: any[] }) {
  const [patientId, setPatientId] = useState("");
  const [patientName, setPatientName] = useState("");
  const [priority, setPriority] = useState("ROUTINE");
  const [selectedTests, setSelectedTests] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const router = useRouter();

  const handleSearchPatient = async () => {
    // Mock patient search for brevity; in real Nexora use your patient search API/action
    if (search.length > 2) {
      setPatientId("mock-id-123");
      setPatientName(search + " (Found)");
    }
  };

  const toggleTest = (testId: string) => {
    setSelectedTests(prev => prev.includes(testId) ? prev.filter(id => id !== testId) : [...prev, testId]);
  };

  const handleSubmit = async () => {
    if (!patientId || selectedTests.length === 0) {
      toast.error("Please select patient and at least one test");
      return;
    }
    const res = await createLabOrder({ patientId, priority, testIds: selectedTests });
    if (res.success) {
      toast.success("Order created successfully");
      router.push("/laboratory/orders");
    } else {
      toast.error(res.error || "Failed");
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-4">
        <label className="text-sm font-medium">Select Patient</label>
        <div className="flex gap-2">
          <Input placeholder="Search patient name or phone..." value={search} onChange={(e) => setSearch(e.target.value)} />
          <Button type="button" variant="outline" onClick={handleSearchPatient}><Search className="h-4 w-4" /></Button>
        </div>
        {patientName && <p className="text-sm text-muted-foreground">Selected: {patientName}</p>}
      </div>

      <div className="grid gap-4">
        <label className="text-sm font-medium">Priority</label>
        <Select onValueChange={(val) => setPriority(val ?? "ROUTINE")} defaultValue="ROUTINE">
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ROUTINE">Routine</SelectItem>
            <SelectItem value="URGENT">Urgent</SelectItem>
            <SelectItem value="STAT">STAT</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-4">
        <label className="text-sm font-medium">Select Tests</label>
        <div className="border rounded-lg max-h-[300px] overflow-y-auto">
          {tests.map(test => (
            <div key={test.id} className="flex items-center justify-between p-3 border-b hover:bg-muted/50 cursor-pointer" onClick={() => toggleTest(test.id)}>
              <div className="flex items-center gap-2">
                <input type="checkbox" checked={selectedTests.includes(test.id)} readOnly />
                <span>{test.name}</span>
              </div>
              <span className="text-sm font-medium">{Number(test.price).toFixed(2)} EGP</span>
            </div>
          ))}
        </div>
      </div>

      <Button onClick={handleSubmit} className="w-full">Create Order</Button>
    </div>
  );
}