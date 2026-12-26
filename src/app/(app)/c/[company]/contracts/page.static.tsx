import { DemoCompanyContracts } from "@/demo/views";

export default async function StaticCompanyContractsPage({ params }: { params: Promise<{ company: string }> }) {
  return <DemoCompanyContracts slug={(await params).company} />;
}
