import { getLabDashboardStats } from "@/lib/actions/lab-analytics";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FlaskConical, TestTube, FileCheck, AlertTriangle, CheckCircle, DollarSign, Clock } from "lucide-react";

export default async function LaboratoryDashboardPage() {
  const stats = await getLabDashboardStats();

  if (!stats) return null;

  const operationalMetrics = [
    { title: "Orders Today", value: stats.ordersToday, icon: FlaskConical },
    { title: "Samples Processing", value: stats.samplesProcessing, icon: TestTube },
    { title: "Pending Verification", value: stats.resultsPending, icon: FileCheck },
    { title: "Critical Results", value: stats.criticalResults, icon: AlertTriangle },
  ];

  const financialMetrics = [
    { title: "Total Lab Revenue", value: `${stats.totalRevenue.toFixed(2)} EGP`, icon: DollarSign },
    { title: "Collected Today", value: `${stats.collectedToday.toFixed(2)} EGP`, icon: CheckCircle },
    { title: "Outstanding", value: `${stats.outstanding.toFixed(2)} EGP`, icon: Clock },
    { title: "Unpaid Orders", value: stats.unpaidOrders, icon: AlertTriangle },
  ];

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Laboratory Dashboard</h1>
        <p className="text-muted-foreground text-sm mt-1">Real-time operational and financial metrics.</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {operationalMetrics.map((stat) => (
          <Card key={stat.title} className="shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs md:text-sm font-medium text-muted-foreground">{stat.title}</CardTitle>
              <stat.icon className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl md:text-2xl font-bold">{stat.value}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {financialMetrics.map((stat) => (
          <Card key={stat.title} className="shadow-sm bg-muted/30">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs md:text-sm font-medium text-muted-foreground">{stat.title}</CardTitle>
              <stat.icon className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl md:text-2xl font-bold">{stat.value}</div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}