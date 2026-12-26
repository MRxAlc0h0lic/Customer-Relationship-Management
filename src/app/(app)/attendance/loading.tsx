import { CompanyLogoLoader } from "@/components/company-logo-loader";

// Route transition: the workspace's own logo inside /c/<slug>, the six logos elsewhere.
export default function Loading() {
  return <CompanyLogoLoader className="min-h-[50vh]" />;
}
