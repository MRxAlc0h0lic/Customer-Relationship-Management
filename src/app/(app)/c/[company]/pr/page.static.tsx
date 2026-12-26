import { DemoCompanyPr } from "@/demo/views";

export default async function StaticCompanyPrPage({ params }: { params: Promise<{ company: string }> }) {
  return <DemoCompanyPr slug={(await params).company} />;
}
