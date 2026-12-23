"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api-client";
import { ErrorNote } from "./ui";

export function ChangePasswordForm() {
  const router = useRouter();
  const [v, setV] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/api/auth/change-password", { method: "POST", json: v });
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }
  const field = (k: keyof typeof v, label: string, ac: string) => (
    <div>
      <label className="label" htmlFor={k}>{label}</label>
      <input id={k} className="input" type="password" autoComplete={ac} required value={v[k]} onChange={(e) => setV((p) => ({ ...p, [k]: e.target.value }))} />
    </div>
  );
  return (
    <form onSubmit={submit} className="space-y-4">
      {field("currentPassword", "Current / temporary password", "current-password")}
      {field("newPassword", "New password", "new-password")}
      {field("confirm", "Confirm new password", "new-password")}
      <p className="text-xs text-slate-500">At least 10 characters with upper- and lowercase letters and a digit.</p>
      <ErrorNote error={error} />
      <button className="btn-primary w-full" disabled={busy}>{busy ? "Saving…" : "Update password"}</button>
    </form>
  );
}
