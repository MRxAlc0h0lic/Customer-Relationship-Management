import { COMPANY_KINDS, COMPANY_META } from "@/lib/companies";
import { DemoCompanyLayout } from "@/demo/views";

/** The six workspaces are pre-rendered; any other slug is a 404 on the static host. */
export const dynamicParams = false;
export function generateStaticParams() {
  return COMPANY_KINDS.map((k) => ({ company: COMPANY_META[k].slug }));
}

export default async function StaticCompanyLayout({ children, params }: { children: React.ReactNode; params: Promise<{ company: string }> }) {
  return <DemoCompanyLayout slug={(await params).company}>{children}</DemoCompanyLayout>;
}
