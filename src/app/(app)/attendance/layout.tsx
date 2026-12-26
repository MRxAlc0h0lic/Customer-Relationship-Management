import { PersonalShell } from "@/components/shell/personal-shell";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <PersonalShell>{children}</PersonalShell>;
}
