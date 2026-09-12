import { getLabTests, getLabCategories, seedDefaultLabCatalog } from "@/lib/actions/laboratory";
import { Card } from "@/components/ui/card";
import { TestTable } from "@/components/laboratory/test-table";
import { TestFilters } from "@/components/laboratory/test-filters";
import { Button } from "@/components/ui/button";
import { PlusCircle, FlaskConical } from "lucide-react";
import Link from "next/link";

// ✅ تم تعديل النوع ليكون Promise
export default async function LabTestsPage({ searchParams }: { searchParams: Promise<{ search?: string; category?: string; status?: string }> }) {
  // ✅ يجب عمل await للـ searchParams
  const resolvedSearchParams = await searchParams;
  const search = resolvedSearchParams.search || "";
  const categoryId = resolvedSearchParams.category || "";
  const status = resolvedSearchParams.status || "ALL";

  const [tests, categories] = await Promise.all([
    getLabTests({ search, categoryId, status }),
    getLabCategories(),
  ]);

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight flex items-center gap-2">
            <FlaskConical className="h-6 w-6 text-[#6B9CFF]" />
            Laboratory Tests
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            Manage your clinic's test catalog, parameters, and pricing.
          </p>
        </div>
        <div className="flex gap-2">
          <form action={seedDefaultLabCatalog}>
            <Button type="submit" variant="outline" size="sm">
              Seed Default Catalog
            </Button>
          </form>
          <Button asChild size="sm">
            <Link href="/laboratory/tests/new">
              <PlusCircle className="mr-2 h-4 w-4" /> Add Test
            </Link>
          </Button>
        </div>
      </div>

      <TestFilters categories={categories} />

      <Card className="border-none shadow-sm">
        <TestTable tests={tests} />
      </Card>
    </div>
  );
}