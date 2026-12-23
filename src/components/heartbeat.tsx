"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** Reports presence (route + active company) every 30s; also triggers session rotation server-side. */
export function Heartbeat({ companyIds }: { companyIds: Record<string, string> }) {
  const pathname = usePathname();
  useEffect(() => {
    const slug = /^\/c\/([^/]+)/.exec(pathname)?.[1];
    const beat = () =>
      fetch("/api/presence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ route: pathname, companyId: slug ? (companyIds[slug] ?? null) : null }),
      }).then((r) => {
        if (r.status === 401) window.location.href = "/login";
      }).catch(() => {});
    beat();
    const t = setInterval(beat, 30_000);
    return () => clearInterval(t);
  }, [pathname, companyIds]);
  return null;
}
