"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search } from "lucide-react";

export function LabOrderFilters() {
  const router = useRouter();
  const pathname = usePathname() || "";
  const searchParams = useSearchParams();

  const createQueryString = (name: string, value: string | null | undefined) => {
    const params = new URLSearchParams(searchParams?.toString() || "");
    if (value && value !== "ALL") params.set(name, value);
    else params.delete(name);
    return params.toString();
  };

  return (
    <div className="flex flex-col md:flex-row gap-3">
      <div className="relative flex-1">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search by Order ID, Patient, or Sample..."
          defaultValue={searchParams?.get("search") ?? ""}
          onChange={(e) => router.push(`${pathname}?${createQueryString("search", e.target.value)}`)}
          className="pl-9"
        />
      </div>
      <Select
        onValueChange={(val) => router.push(`${pathname}?${createQueryString("status", val)}`)}
        defaultValue={searchParams?.get("status") ?? "ALL"}
      >
        <SelectTrigger className="w-full md:w-[200px]">
          <SelectValue placeholder="Filter by Status" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL">All Statuses</SelectItem>
          <SelectItem value="ORDERED">Ordered</SelectItem>
          <SelectItem value="SAMPLE_COLLECTED">Sample Collected</SelectItem>
          <SelectItem value="SAMPLE_RECEIVED">Sample Received</SelectItem>
          <SelectItem value="PROCESSING">Processing</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}