import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Control Tower — Multi-Company Operations Platform",
  description: "CRM, contracts, PR and operations control for the group's six companies",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" dir="ltr">
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
