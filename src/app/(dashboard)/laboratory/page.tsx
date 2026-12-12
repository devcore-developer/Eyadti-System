import { getLabDashboardStats } from "@/lib/actions/lab-analytics";
import { requireReceptionistPagePermission } from "@/lib/permissions/user-permissions" // ── TASK 3 ──
import { auth } from "@/lib/auth"; // ── TASK 3 ──
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FlaskConical, TestTube, FileCheck, ClipboardList, Receipt, FileText, Settings, Users, BarChart3 } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation"; // ── TASK 3 hotfix ──

export default async function LaboratoryDashboardPage() {
  // ── TASK 3 (spec §21): the lab dashboard page had no session check at all;
  // unauthenticated calls are now rejected and Receptionists need laboratory.view.
  const __session = await auth();
  if (!__session?.user) redirect("/login");
  await requireReceptionistPagePermission("laboratory.view");
  const stats = await getLabDashboardStats();

  const cards = [
    { title: "Lab Orders", desc: "Create and manage laboratory orders.", href: "/laboratory/orders", icon: ClipboardList },
    { title: "Samples", desc: "Track sample collection and processing.", href: "/laboratory/samples", icon: TestTube },
    { title: "Results", desc: "Enter, review and verify results.", href: "/laboratory/results", icon: FileCheck },
    { title: "Test Catalog", desc: "Manage tests, parameters and pricing.", href: "/laboratory/tests", icon: FlaskConical },
    { title: "Reports", desc: "View, release and print reports.", href: "/laboratory/reports", icon: FileText },
    { title: "Billing", desc: "Manage lab invoices and payments.", href: "/laboratory/billing", icon: Receipt },
    { title: "Analytics", desc: "Operational and financial metrics.", href: "/laboratory/analytics", icon: BarChart3 },
    { title: "Settings", desc: "Configure laboratory preferences.", href: "/laboratory/settings", icon: Settings },
  ];

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight flex items-center gap-2">
          <FlaskConical className="h-6 w-6 text-[#6B9CFF]" />
          Laboratory Workspace
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          Welcome to the laboratory management hub.
        </p>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card><CardHeader><CardTitle className="text-xs">Orders Today</CardTitle></CardHeader><CardContent><div className="text-lg font-bold">{stats?.ordersToday || 0}</div></CardContent></Card>
        <Card><CardHeader><CardTitle className="text-xs">Processing</CardTitle></CardHeader><CardContent><div className="text-lg font-bold">{stats?.samplesProcessing || 0}</div></CardContent></Card>
        <Card><CardHeader><CardTitle className="text-xs">Pending Verif.</CardTitle></CardHeader><CardContent><div className="text-lg font-bold">{stats?.resultsPending || 0}</div></CardContent></Card>
        <Card><CardHeader><CardTitle className="text-xs">Revenue Today</CardTitle></CardHeader><CardContent><div className="text-lg font-bold">{stats?.collectedToday.toFixed(2) || 0} EGP</div></CardContent></Card>
      </div>

      {/* Navigation Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((card) => (
          <Link href={card.href} key={card.title}>
            <Card className="hover:shadow-md transition-all hover:border-primary/50 h-full cursor-pointer">
              <CardHeader className="flex flex-row items-center gap-3 space-y-0">
                <div className="p-2 rounded-lg bg-primary/10">
                  <card.icon className="h-5 w-5 text-primary" />
                </div>
                <CardTitle className="text-base">{card.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">{card.desc}</p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}