import { DemoAppFrame } from "@/demo/views";

export default function StaticAppLayout({ children }: { children: React.ReactNode }) {
  return <DemoAppFrame>{children}</DemoAppFrame>;
}
