"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api-client";
import { ErrorNote } from "./ui";
import { usePrefs } from "./prefs";

export function ChangePasswordForm() {
  const router = useRouter();
  const { t } = usePrefs();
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
      setError(err instanceof Error ? err.message : t("f.failed"));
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
      {field("currentPassword", t("reset.current"), "current-password")}
      {field("newPassword", t("reset.new"), "new-password")}
      {field("confirm", t("reset.confirm"), "new-password")}
      <p className="text-xs text-slate-500">{t("auth.passwordRule")}</p>
      <ErrorNote error={error} />
      <button className="btn-primary w-full" disabled={busy}>{busy ? t("f.saving") : t("reset.submit")}</button>
    </form>
  );
}
