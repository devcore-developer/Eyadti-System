import { getLabCategories } from "@/lib/actions/laboratory";
import { NewTestForm } from "@/components/laboratory/new-test-form";

export default async function NewTestPage() {
  const categories = await getLabCategories();
  
  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Add New Laboratory Test</h1>
      <NewTestForm categories={categories} />
    </div>
  );
}