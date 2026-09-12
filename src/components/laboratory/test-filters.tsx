"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search } from "lucide-react";

export function TestFilters({ categories }: { categories: any[] }) {
  const router = useRouter();
  const pathname = usePathname() || "";
  const searchParams = useSearchParams();

  // تعديل النوع ليقبل null لتجنب أخطاء الـ TypeScript تماماً
  const createQueryString = (name: string, value: string | null | undefined) => {
    const params = new URLSearchParams(searchParams?.toString() || "");
    if (value && value !== "all") {
      params.set(name, value);
    } else {
      params.delete(name);
    }
    return params.toString();
  };

  return (
    <div className="flex flex-col md:flex-row gap-3">
      <div className="relative flex-1">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search by name or code..."
          defaultValue={searchParams?.get("search") ?? ""}
          onChange={(e) => router.push(`${pathname}?${createQueryString("search", e.target.value)}`)}
          className="pl-9"
        />
      </div>
      
      <Select
        onValueChange={(val) => router.push(`${pathname}?${createQueryString("category", val)}`)}
        defaultValue={searchParams?.get("category") ?? "all"}
      >
        <SelectTrigger className="w-full md:w-[200px]">
          <SelectValue placeholder="All Categories" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Categories</SelectItem>
          {categories.map((cat) => (
            <SelectItem key={cat.id} value={cat.id}>{cat.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        onValueChange={(val) => router.push(`${pathname}?${createQueryString("status", val)}`)}
        defaultValue={searchParams?.get("status") ?? "ALL"}
      >
        <SelectTrigger className="w-full md:w-[150px]">
          <SelectValue placeholder="Status" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL">All Status</SelectItem>
          <SelectItem value="ACTIVE">Active</SelectItem>
          <SelectItem value="INACTIVE">Inactive</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}