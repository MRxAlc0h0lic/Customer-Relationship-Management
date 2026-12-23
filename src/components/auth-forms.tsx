"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api-client";
import { emailTypoHint } from "@/lib/email-hints";
import { ErrorNote } from "./ui";

export interface PublicCompany {
  slug: string;
  name: string;
  nameAr: string;
  color: string;
  tagline: string;
}

function CompanyBanner({ company }: { company: PublicCompany | null }) {
  if (!company) {
    return (
      <div>
        <div className="kicker">secure access</div>
        <h1 className="mt-1 text-lg font-semibold text-white">Control Tower</h1>
        <p className="mt-1 text-xs text-slate-400">Plan B · Lead Organization · Pixel Studio · Lead Events · HIS · Vibes</p>
      </div>
    );
  }
  return (
    <div>
      <div className="kicker">sign in to</div>
      <div className="mt-1 flex items-center gap-2">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: company.color, boxShadow: `0 0 12px ${company.color}` }} />
        <h1 className="text-lg font-semibold text-white">{company.name}</h1>
      </div>
      <p className="text-xs text-slate-400" dir="rtl">{company.nameAr}</p>
      <p className="mt-1 text-xs text-slate-500">{company.tagline}</p>
    </div>
  );
}

function EmailField({ value, onChange, id }: { value: string; onChange: (v: string) => void; id: string }) {
  const hint = emailTypoHint(value);
  return (
    <div>
      <label className="label" htmlFor={id}>Email</label>
      <input id={id} className="input" type="email" autoComplete="username" required value={value} onChange={(e) => onChange(e.target.value)} />
      {hint && (
        <p className="mt-1 text-xs text-amber-300" role="status">
          Possible typo: did you mean{" "}
          <button type="button" className="underline" onClick={() => onChange(hint)}>{hint}</button>?
        </p>
      )}
    </div>
  );
}

function safePath(p: string | null): string | null {
  return p && p.startsWith("/") && !p.startsWith("//") ? p : null;
}

/** Where to go after authenticating, given the company picked on the launcher. */
function destination(company: PublicCompany | null, access: string[], next: string | null): string | { denied: string } {
  if (company) return access.includes(company.slug) ? (safePath(next)?.startsWith(`/c/${company.slug}`) ? next! : `/c/${company.slug}`) : { denied: company.name };
  return safePath(next) ?? "/";
}

export function LoginForm({ company, next }: { company: PublicCompany | null; next: string | null }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await apiFetch<{ mustResetPassword: boolean; access: string[] }>("/api/auth/login", { method: "POST", json: { email, password } });
      if (r.mustResetPassword) {
        router.replace("/reset-password");
      } else {
        const to = destination(company, r.access, next);
        if (typeof to === "string") router.replace(to);
        else {
          setError(`Signed in, but this account has no access to ${to.denied}. Ask its admin to add you, or open another company.`);
          router.refresh();
          return;
        }
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="panel w-full max-w-sm space-y-5 p-8 shadow-glow">
      <CompanyBanner company={company} />
      <EmailField id="email" value={email} onChange={setEmail} />
      <div>
        <label className="label" htmlFor="password">Password</label>
        <input id="password" className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <ErrorNote error={error} />
      <button className="btn-primary w-full" disabled={busy}>{busy ? "Authenticating…" : "Sign in"}</button>
      <div className="flex justify-between text-xs">
        <Link href="/" className="text-slate-400 hover:text-white">← All companies</Link>
        <Link href={company ? `/signup?company=${company.slug}` : "/signup"} className="text-accent hover:underline">Create account (invited emails)</Link>
      </div>
    </form>
  );
}

export function SignupForm({ company }: { company: PublicCompany | null }) {
  const router = useRouter();
  const [f, setF] = useState({ email: "", name: "", nameAr: "", password: "", confirm: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await apiFetch<{ access: string[] }>("/api/auth/signup", { method: "POST", json: f });
      const to = destination(company, r.access, null);
      router.replace(typeof to === "string" ? to : r.access[0] ? `/c/${r.access[0]}` : "/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-up failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="panel w-full max-w-sm space-y-4 p-8 shadow-glow">
      <CompanyBanner company={company} />
      <p className="text-xs text-slate-400">Only emails a company admin has added to the access list can create an account. Your role is the one the admin approved.</p>
      <EmailField id="su-email" value={f.email} onChange={set("email")} />
      <div>
        <label className="label" htmlFor="su-name">Full name</label>
        <input id="su-name" className="input" required value={f.name} onChange={(e) => set("name")(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="su-nameAr">Arabic name (optional)</label>
        <input id="su-nameAr" className="input" dir="rtl" value={f.nameAr} onChange={(e) => set("nameAr")(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="su-pw">Password</label>
        <input id="su-pw" className="input" type="password" autoComplete="new-password" required value={f.password} onChange={(e) => set("password")(e.target.value)} />
        <p className="mt-1 text-[11px] text-slate-500">At least 10 characters with upper- and lower-case letters and a digit.</p>
      </div>
      <div>
        <label className="label" htmlFor="su-confirm">Confirm password</label>
        <input id="su-confirm" className="input" type="password" autoComplete="new-password" required value={f.confirm} onChange={(e) => set("confirm")(e.target.value)} />
      </div>
      <ErrorNote error={error} />
      <button className="btn-primary w-full" disabled={busy}>{busy ? "Creating account…" : "Create account"}</button>
      <div className="flex justify-between text-xs">
        <Link href="/" className="text-slate-400 hover:text-white">← All companies</Link>
        <Link href={company ? `/login?company=${company.slug}` : "/login"} className="text-accent hover:underline">Already have an account?</Link>
      </div>
    </form>
  );
}
