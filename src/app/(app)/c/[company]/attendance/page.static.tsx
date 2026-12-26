import { DemoCompanyAttendance } from "@/demo/views";

export default async function StaticCompanyAttendancePage({ params }: { params: Promise<{ company: string }> }) {
  return <DemoCompanyAttendance slug={(await params).company} />;
}
