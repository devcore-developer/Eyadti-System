"use client";

import { useState, useTransition, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createLabOrder, searchPatientsForLab, createLabWalkInPatient } from "@/lib/actions/lab-orders";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Search, UserPlus, X } from "lucide-react";

export function CreateLabOrderForm({ tests }: { tests: any[] }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  
  const [patientId, setPatientId] = useState("");
  const [patientName, setPatientName] = useState("");
  const [priority, setPriority] = useState("ROUTINE");
  const [selectedTests, setSelectedTests] = useState<string[]>([]);
  
  // حالة البحث عن المريض
  const [search, setSearch] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showWalkInForm, setShowWalkInForm] = useState(false);
  
  // حالة تسجيل مريض جديد
  const [newPatientName, setNewPatientName] = useState("");
  const [newPatientPhone, setNewPatientPhone] = useState("");

  useEffect(() => {
    const delayDebounceFn = setTimeout(async () => {
      if (search.length > 2) {
        setIsSearching(true);
        const results = await searchPatientsForLab(search);
        setSearchResults(results);
        setIsSearching(false);
      } else {
        setSearchResults([]);
      }
    }, 300);
    return () => clearTimeout(delayDebounceFn);
  }, [search]);

  const selectPatient = (patient: any) => {
    setPatientId(patient.id);
    setPatientName(`${patient.fullName} (${patient.phone})`);
    setSearch("");
    setSearchResults([]);
  };

  const handleCreatePatient = () => {
    if (!newPatientName || !newPatientPhone) {
      toast.error("Name and phone are required");
      return;
    }
    startTransition(async () => {
      const res = await createLabWalkInPatient({ fullName: newPatientName, phone: newPatientPhone });
      if (res.success && res.data) {
        selectPatient({ id: res.data.id, fullName: res.data.fullName, phone: newPatientPhone });
        setShowWalkInForm(false);
        setNewPatientName("");
        setNewPatientPhone("");
        toast.success("Patient created and selected!");
      } else {
        toast.error(res.error || "Failed to create patient");
      }
    });
  };

  const toggleTest = (testId: string) => {
    setSelectedTests(prev => prev.includes(testId) ? prev.filter(id => id !== testId) : [...prev, testId]);
  };

  const handleSubmit = () => {
    if (!patientId || selectedTests.length === 0) {
      toast.error("Please select patient and at least one test");
      return;
    }
    startTransition(async () => {
      const res = await createLabOrder({ patientId, priority, testIds: selectedTests });
      if (res.success) {
        toast.success("Order and Invoice created successfully!");
        if (res.redirectTo) {
          router.push(res.redirectTo); // التحويل لصفحة الدفع
        }
      } else {
        toast.error(res.error || "Failed");
      }
    });
  };

  return (
    <div className="space-y-6">
      {/* 1. اختيار المريض */}
      <div className="grid gap-4">
        <label className="text-sm font-medium">Select Patient</label>
        {!patientName ? (
          <>
            <div className="relative">
              <Input placeholder="Search by name or phone..." value={search} onChange={(e) => setSearch(e.target.value)} />
              {isSearching && <p className="text-xs text-muted-foreground mt-1">Searching...</p>}
              {searchResults.length > 0 && (
                <div className="absolute z-10 mt-1 w-full bg-white dark:bg-[#223247] border rounded-md shadow-lg max-h-60 overflow-auto">
                  {searchResults.map((patient) => (
                    <div key={patient.id} className="p-3 hover:bg-muted cursor-pointer border-b last:border-0" onClick={() => selectPatient(patient)}>
                      <p className="font-medium text-sm">{patient.fullName}</p>
                      <p className="text-xs text-muted-foreground">{patient.phone}</p>
                    </div>
                  ))}
                </div>
              )}
              {search.length > 2 && !isSearching && searchResults.length === 0 && !showWalkInForm && (
                <div className="mt-2 p-3 border border-dashed rounded-lg text-center">
                  <p className="text-sm text-muted-foreground mb-2">No patient found.</p>
                  <Button type="button" size="sm" variant="outline" onClick={() => setShowWalkInForm(true)}>
                    <UserPlus className="mr-2 h-4 w-4" /> Add New Patient
                  </Button>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="p-3 bg-primary/5 border border-primary/20 rounded-lg flex justify-between items-center">
            <p className="text-sm font-medium text-primary">{patientName}</p>
            <Button type="button" variant="ghost" size="sm" onClick={() => { setPatientId(""); setPatientName(""); }}>
              <X className="h-4 w-4" /> Change
            </Button>
          </div>
        )}

        {/* نموذج تسجيل مريض جديد */}
        {showWalkInForm && (
          <div className="p-4 border rounded-lg bg-muted/20 space-y-3">
            <h4 className="font-medium text-sm">New Walk-in Patient</h4>
            <Input placeholder="Full Name" value={newPatientName} onChange={(e) => setNewPatientName(e.target.value)} />
            <Input placeholder="Phone Number" value={newPatientPhone} onChange={(e) => setNewPatientPhone(e.target.value)} />
            <div className="flex gap-2">
              <Button type="button" size="sm" onClick={handleCreatePatient} disabled={isPending}>Save & Select</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setShowWalkInForm(false)}>Cancel</Button>
            </div>
          </div>
        )}
      </div>

      {/* 2. اختيار التحاليل */}
      <div className="grid gap-4">
        <label className="text-sm font-medium">Select Tests</label>
        <div className="border rounded-lg max-h-[300px] overflow-y-auto">
          {tests.length === 0 ? (
            <p className="p-4 text-center text-sm text-muted-foreground">No active tests available.</p>
          ) : (
            tests.map(test => (
              <div key={test.id} className="flex items-center justify-between p-3 border-b hover:bg-muted/50 cursor-pointer" onClick={() => toggleTest(test.id)}>
                <div className="flex items-center gap-2">
                  <input type="checkbox" checked={selectedTests.includes(test.id)} readOnly />
                  <span>{test.name}</span>
                </div>
                <span className="text-sm font-medium">{Number(test.price).toFixed(2)} EGP</span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* 3. الأولوية */}
      <div className="grid gap-4">
        <label className="text-sm font-medium">Priority</label>
        <Select onValueChange={(val) => setPriority(val ?? "ROUTINE")} defaultValue="ROUTINE">
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ROUTINE">Routine</SelectItem>
            <SelectItem value="URGENT">Urgent</SelectItem>
            <SelectItem value="STAT">STAT (Immediate)</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* 4. إنشاء الطلب */}
      <Button onClick={handleSubmit} className="w-full" disabled={isPending || !patientId || selectedTests.length === 0}>
        {isPending ? "Creating Order & Invoice..." : "Create Order & Proceed to Payment"}
      </Button>
    </div>
  );
}