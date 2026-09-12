import { getLabTests, getLabCategories, seedComprehensiveLabCatalog } from "@/lib/actions/laboratory";
import { Card } from "@/components/ui/card";
import { TestTable } from "@/components/laboratory/test-table";
import { TestFilters } from "@/components/laboratory/test-filters";
import { Button } from "@/components/ui/button";
import { PlusCircle, FlaskConical } from "lucide-react";
import Link from "next/link";
import { ImportCatalogDialog } from "@/components/laboratory/import-catalog-dialog";

export default async function LabTestsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const resolvedSearchParams = await searchParams;
  const search = typeof resolvedSearchParams.search === 'string' ? resolvedSearchParams.search : "";
  const categoryId = typeof resolvedSearchParams.category === 'string' ? resolvedSearchParams.category : "";
  const status = typeof resolvedSearchParams.status === 'string' ? resolvedSearchParams.status : "ALL";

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
          {/* زر الاستيراد */}
          <ImportCatalogDialog />
          
          {/* زر الزرع الشامل (اختياري) */}
          <form action={async () => {
            "use server";
            await seedComprehensiveLabCatalog();
          }}>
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