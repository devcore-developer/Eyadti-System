"use client";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MoreHorizontal, Eye, Edit, Power } from "lucide-react";
import { useRouter } from "next/navigation";
import { toggleLabTestStatus } from "@/lib/actions/laboratory";
import { toast } from "sonner";

export function TestTable({ tests }: { tests: any[] }) {
  const router = useRouter();
  
  const handleToggle = async (id: string, isActive: boolean) => {
    try {
      await toggleLabTestStatus(id, !isActive);
      toast.success(`Test ${!isActive ? "activated" : "deactivated"}`);
      router.refresh();
    } catch {
      toast.error("Failed to update status");
    }
  };

  if (tests.length === 0) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        No tests found. Try adjusting filters or add a new test.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead className="hidden md:table-cell">Code</TableHead>
            <TableHead className="hidden md:table-cell">Category</TableHead>
            <TableHead className="hidden md:table-cell">Price</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="w-[50px]"></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tests.map((test) => (
            <TableRow key={test.id}>
              <TableCell className="font-medium">
                {test.name}
                <div className="md:hidden text-xs text-muted-foreground mt-1">
                  {test.category?.name} • {test.price} EGP
                </div>
              </TableCell>
              <TableCell className="hidden md:table-cell">{test.code || "-"}</TableCell>
              <TableCell className="hidden md:table-cell">{test.category?.name || "-"}</TableCell>
              <TableCell className="hidden md:table-cell">{Number(test.price).toFixed(2)} EGP</TableCell>
              <TableCell>
                <Badge variant={test.isActive ? "default" : "secondary"} className={test.isActive ? "bg-[#6BCB77]/10 text-[#6BCB77]" : ""}>
                  {test.isActive ? "Active" : "Inactive"}
                </Badge>
              </TableCell>
              <TableCell>
                <DropdownMenu>
                  {/* تم إزالة asChild وحل المشكلة */}
                  <DropdownMenuTrigger className="p-2 rounded-md hover:bg-muted outline-none cursor-pointer">
                    <MoreHorizontal className="h-4 w-4" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => router.push(`/laboratory/tests/${test.id}`)}>
                      <Eye className="mr-2 h-4 w-4" /> View Details
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => router.push(`/laboratory/tests/${test.id}/edit`)}>
                      <Edit className="mr-2 h-4 w-4" /> Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleToggle(test.id, test.isActive)}>
                      <Power className="mr-2 h-4 w-4" /> {test.isActive ? "Deactivate" : "Activate"}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}