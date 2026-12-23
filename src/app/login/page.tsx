"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/api-client";
import { ErrorNote } from "@/components/ui";

function LoginForm() {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await apiFetch<{ mustResetPassword: boolean }>("/api/auth/login", { method: "POST", json: { email, password } });
      const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
      router.replace(r.mustResetPassword ? "/reset-password" : safeNext);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="panel w-full max-w-sm space-y-5 p-8 shadow-glow">
      <div>
        <div className="kicker">secure access</div>
        <h1 className="mt-1 text-lg font-semibold text-white">Control Tower</h1>
        <p className="mt-1 text-xs text-slate-400">Plan B · Lead Organization · Pixel Studio · Lead Events · HIS · Vibes</p>
        <p className="mt-1 text-xs text-slate-500">After sign-in you choose which company workspace to enter.</p>
      </div>
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="password">Password</label>
        <input id="password" className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <ErrorNote error={error} />
      <button className="btn-primary w-full" disabled={busy}>{busy ? "Authenticating…" : "Sign in"}</button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
