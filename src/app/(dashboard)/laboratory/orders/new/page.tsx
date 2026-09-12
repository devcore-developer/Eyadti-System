import { getLabTests } from "@/lib/actions/laboratory";
import { CreateLabOrderForm } from "@/components/laboratory/create-order-form";

export default async function CreateOrderPage() {
  const tests = await getLabTests({ status: "ACTIVE" });
  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Create Laboratory Order</h1>
      <CreateLabOrderForm tests={tests} />
    </div>
  );
}