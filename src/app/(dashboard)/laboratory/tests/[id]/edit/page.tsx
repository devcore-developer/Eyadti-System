import { getLabTestById, getLabCategories } from "@/lib/actions/laboratory";
import { notFound } from "next/navigation";
import { EditTestForm } from "@/components/laboratory/edit-test-form";

export default async function EditTestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [test, categories] = await Promise.all([
    getLabTestById(id),
    getLabCategories(),
  ]);

  if (!test) return notFound();

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Edit Test: {test.name}</h1>
      <EditTestForm test={test} categories={categories} />
    </div>
  );
}