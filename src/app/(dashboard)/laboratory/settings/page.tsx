import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LabSettingsForm } from "@/components/laboratory/lab-settings-form";

export default async function LabSettingsPage() {
  const session = await auth();
  if (!session?.user?.clinicId) redirect("/login");

  const config = await prisma.laboratoryConfig.findUnique({
    where: { clinicId: session.user.clinicId }
  });

  return (
    <div className="space-y-6 p-4 md:p-6 max-w-4xl mx-auto">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Laboratory Settings</h1>
        <p className="text-muted-foreground text-sm mt-1">Configure laboratory information and report templates.</p>
      </div>

      <Card>
        <CardHeader><CardTitle>Laboratory Information</CardTitle></CardHeader>
        <CardContent>
          <LabSettingsForm initialData={config} />
        </CardContent>
      </Card>
    </div>
  );
}