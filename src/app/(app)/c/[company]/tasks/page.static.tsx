import { DemoCompanyTasks } from "@/demo/views";

export default async function StaticCompanyTasksPage({ params }: { params: Promise<{ company: string }> }) {
  return <DemoCompanyTasks slug={(await params).company} />;
}
