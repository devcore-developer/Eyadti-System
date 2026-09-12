import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getLaboratoryConfig } from "@/lib/actions/laboratory";

export default async function LaboratoryLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  
  if (!session?.user?.clinicId) {
    redirect("/login");
  }

  const labConfig = await getLaboratoryConfig(session.user.clinicId);

  // منع الوصول إذا كان المختبر غير مفعل
  if (!labConfig || !labConfig.isEnabled) {
    redirect("/dashboard");
  }

  return <div className="px-4 md:px-6 py-6">{children}</div>;
}