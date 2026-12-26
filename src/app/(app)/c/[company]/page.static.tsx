import { DemoCompanyDashboard } from "@/demo/views";

export default async function StaticCompanyDashboardPage({ params }: { params: Promise<{ company: string }> }) {
  return <DemoCompanyDashboard slug={(await params).company} />;
}
