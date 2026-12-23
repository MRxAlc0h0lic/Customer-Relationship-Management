"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiFetch } from "@/lib/api-client";

export function UnfreezeButton({ company, resource, id }: { company: string; resource: string; id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="btn-ghost !py-0.5 text-xs"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await apiFetch(`/api/c/${company}/r/${resource}/${id}/freeze`, { method: "POST", json: { frozen: false } });
          router.refresh();
        } finally {
          setBusy(false);
        }
      }}
    >
      Unfreeze
    </button>
  );
}
