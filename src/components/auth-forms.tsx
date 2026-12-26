"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api-client";
import { emailTypoHint } from "@/lib/email-hints";
import { ErrorNote } from "./ui";
import { usePrefs } from "./prefs";
import { taglineFor } from "@/lib/i18n";

export interface PublicCompany {
  slug: string;
  name: string;
  shortName: string;
  kind: string;
  color: string;
  tagline: string;
}

function CompanyBanner({ company }: { company: PublicCompany | null }) {
  const { lang, t } = usePrefs();
  if (!company) {
    return (
      <div className="text-center">
        <div className="kicker">{t("auth.secure")}</div>
        <h1 className="mt-1 text-[22px] font-bold text-white">{t("brand")}</h1>
        <p className="mt-1 text-xs text-slate-400">Plan B · Lead Organization · Pixel Studio · Lead Events · HIS · Vibes</p>
      </div>
    );
  }
  return (
    <div className="text-center">
      <div className="kicker">{t("auth.signInTo")}</div>
      <div className="mt-1 flex items-center justify-center gap-2">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: company.color, boxShadow: `0 0 12px ${company.color}` }} />
        <h1 className="text-[22px] font-bold text-white" dir="ltr">{company.name}</h1>
      </div>
      <p className="mt-1 text-xs text-slate-400">{taglineFor(lang, company.kind, company.tagline)}</p>
    </div>
  );
}

function EmailField({ value, onChange, id }: { value: string; onChange: (v: string) => void; id: string }) {
  const hint = emailTypoHint(value);
  const { t } = usePrefs();
  const [before, after] = t("auth.typo", { email: "\u0000" }).split("\u0000");
  return (
    <div>
      <label className="label" htmlFor={id}>{t("auth.email")}</label>
      <input id={id} className="input" dir="ltr" type="email" autoComplete="username" required value={value} onChange={(e) => onChange(e.target.value)} />
      {hint && (
        <p className="mt-1 text-xs text-amber-300" role="status">
          {before}
          <button type="button" className="underline" dir="ltr" onClick={() => onChange(hint)}>{hint}</button>
          {after}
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
  const { lang, t } = usePrefs();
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
          setError(t("auth.noAccessTo", { name: to.denied }));
          router.refresh();
          return;
        }
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("auth.loginFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="glass auth-card space-y-5">
      <CompanyBanner company={company} />
      <EmailField id="email" value={email} onChange={setEmail} />
      <div>
        <label className="label" htmlFor="password">{t("auth.password")}</label>
        <input id="password" className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <ErrorNote error={error} />
      <button className="btn-accent w-full" disabled={busy}>{busy ? t("auth.authenticating") : t("auth.signIn")}</button>
      <div className="flex justify-between text-xs">
        <Link href="/" className="text-slate-400 hover:text-white">{lang === "ar" ? "→" : "←"} {t("auth.allCompanies")}</Link>
        <Link href={company ? `/signup?company=${company.slug}` : "/signup"} className="text-accent hover:underline">{t("auth.createAccount")}</Link>
      </div>
    </form>
  );
}

export function SignupForm({ company }: { company: PublicCompany | null }) {
  const router = useRouter();
  const { lang, t } = usePrefs();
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
      setError(err instanceof Error ? err.message : t("auth.signupFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="glass auth-card space-y-4">
      <CompanyBanner company={company} />
      <p className="text-xs text-slate-400">{t("auth.signupIntro")}</p>
      <EmailField id="su-email" value={f.email} onChange={set("email")} />
      <div>
        <label className="label" htmlFor="su-name">{t("auth.fullName")}</label>
        <input id="su-name" className="input" required value={f.name} onChange={(e) => set("name")(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="su-nameAr">{t("auth.nameAr")}</label>
        <input id="su-nameAr" className="input" dir="rtl" value={f.nameAr} onChange={(e) => set("nameAr")(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="su-pw">{t("auth.password")}</label>
        <input id="su-pw" className="input" type="password" autoComplete="new-password" required value={f.password} onChange={(e) => set("password")(e.target.value)} />
        <p className="mt-1 text-[11px] text-slate-500">{t("auth.passwordRule")}</p>
      </div>
      <div>
        <label className="label" htmlFor="su-confirm">{t("auth.confirm")}</label>
        <input id="su-confirm" className="input" type="password" autoComplete="new-password" required value={f.confirm} onChange={(e) => set("confirm")(e.target.value)} />
      </div>
      <ErrorNote error={error} />
      <button className="btn-primary w-full" disabled={busy}>{busy ? t("auth.creating") : t("ctx.signUp")}</button>
      <div className="flex justify-between text-xs">
        <Link href="/" className="text-slate-400 hover:text-white">{lang === "ar" ? "→" : "←"} {t("auth.allCompanies")}</Link>
        <Link href={company ? `/login?company=${company.slug}` : "/login"} className="text-accent hover:underline">{t("auth.haveAccount")}</Link>
      </div>
    </form>
  );
}
