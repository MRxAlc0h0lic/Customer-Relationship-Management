"use client";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { ROLE_LABELS } from "@/lib/rbac";
import { dateTime } from "@/lib/format";
import { emailTypoHint } from "@/lib/email-hints";
import { Badge, Empty, ErrorNote, Modal } from "./ui";
import { CompanyLogoLoader } from "./company-logo-loader";

const ROLES = ["COMPANY_ADMIN", "LEADER", "SALES", "ORGANIZER", "VIEWER"] as const;
type Role = (typeof ROLES)[number];

interface Member {
  userId: string;
  email: string;
  name: string;
  role: Role;
  isSuspended: boolean;
  pausedOperations: boolean;
  accountSuspended: boolean;
  lastLoginAt: string | null;
  otherCompanies: number;
}
interface Invite {
  id: string;
  email: string;
  role: Role;
  status: "PENDING" | "ACCEPTED" | "REVOKED";
  note: string | null;
  expiresAt: string | null;
  acceptedAt: string | null;
  createdAt: string;
}
interface AccessData { members: Member[]; invites: Invite[]; canPause: boolean }

/**
 * Company-scoped access management: allowlist emails, enable / disable / revoke members,
 * change roles and reset passwords. All rules are enforced server-side; this UI only mirrors them.
 */
export function AccessAdmin({ company, companyName, isFounder, selfId }: { company: string; companyName: string; isFounder: boolean; selfId: string }) {
  const base = `/api/c/${company}/access`;
  const [data, setData] = useState<AccessData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [grant, setGrant] = useState({ email: "", role: "SALES" as Role, note: "", expiresInDays: "" });
  const [temp, setTemp] = useState<{ email: string; password: string } | null>(null);
  const [pwFor, setPwFor] = useState<Member | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await apiFetch<AccessData>(base));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    }
  }, [base]);
  useEffect(() => {
    void load();
  }, [load]);

  async function run(fn: () => Promise<unknown>, ok?: string) {
    setError(null);
    setNotice(null);
    try {
      await fn();
      if (ok) setNotice(ok);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed");
    }
  }

  async function submitGrant(e: React.FormEvent) {
    e.preventDefault();
    await run(async () => {
      const r = await apiFetch<{ kind: "membership" | "invite"; email: string }>(base, {
        method: "POST",
        json: { email: grant.email, role: grant.role, note: grant.note || undefined, expiresInDays: grant.expiresInDays || undefined },
      });
      setNotice(
        r.kind === "membership"
          ? `${r.email} already had an account and now has access to ${companyName}.`
          : `${r.email} is on the access list. They can create their account at /signup?company=${company}.`,
      );
      setGrant((g) => ({ ...g, email: "", note: "" }));
    });
  }

  const editable = (m: Member) => isFounder || (m.userId !== selfId && m.role !== "COMPANY_ADMIN");
  const typo = emailTypoHint(grant.email);
  const pending = data?.invites.filter((i) => i.status === "PENDING") ?? [];
  const history = data?.invites.filter((i) => i.status !== "PENDING") ?? [];

  return (
    <div className="space-y-6">
      <ErrorNote error={error} />
      {notice && <div className="rounded-lg border border-emerald-400/40 bg-emerald-400/10 px-4 py-2 text-sm text-emerald-200" role="status">{notice}</div>}

      <form onSubmit={submitGrant} className="panel grid grid-cols-1 gap-3 p-5 md:grid-cols-[2fr_1fr_1.5fr_auto_auto] md:items-end">
        <div>
          <label className="label" htmlFor="g-email">Allow email</label>
          <input id="g-email" className="input" type="email" required placeholder="name@company.com" value={grant.email} onChange={(e) => setGrant((g) => ({ ...g, email: e.target.value }))} />
          {typo && <p className="mt-1 text-xs text-amber-300">Possible typo: did you mean <button type="button" className="underline" onClick={() => setGrant((g) => ({ ...g, email: typo }))}>{typo}</button>?</p>}
        </div>
        <div>
          <label className="label" htmlFor="g-role">Role</label>
          <select id="g-role" className="input" value={grant.role} onChange={(e) => setGrant((g) => ({ ...g, role: e.target.value as Role }))}>
            {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="g-note">Note (optional)</label>
          <input id="g-note" className="input" value={grant.note} onChange={(e) => setGrant((g) => ({ ...g, note: e.target.value }))} />
        </div>
        <div>
          <label className="label" htmlFor="g-exp">Expires (days)</label>
          <input id="g-exp" className="input !w-24" inputMode="numeric" placeholder="never" value={grant.expiresInDays} onChange={(e) => setGrant((g) => ({ ...g, expiresInDays: e.target.value }))} />
        </div>
        <button className="btn-primary">Grant access</button>
      </form>

      <section>
        <h2 className="kicker mb-2">members · {data?.members.length ?? "…"}</h2>
        <div className="panel overflow-x-auto">
          {!data ? (
            <CompanyLogoLoader label="Loading…" />
          ) : data.members.length === 0 ? (
            <div className="p-4"><Empty>No members yet.</Empty></div>
          ) : (
            <table className="table-base">
              <thead><tr><th>Person</th><th>Role</th><th>Status</th><th>Last sign-in</th><th className="text-end">Actions</th></tr></thead>
              <tbody>
                {data.members.map((m) => (
                  <tr key={m.userId}>
                    <td>
                      <div className="font-medium text-white">{m.name}{m.userId === selfId && <span className="ms-1 text-xs text-slate-500">(you)</span>}</div>
                      <div className="text-xs text-slate-400">{m.email}</div>
                      {emailTypoHint(m.email) && <Badge tone="amber">check email: {emailTypoHint(m.email)}?</Badge>}
                      {m.otherCompanies > 0 && <div className="text-[11px] text-slate-500">also in {m.otherCompanies} other compan{m.otherCompanies === 1 ? "y" : "ies"}</div>}
                    </td>
                    <td>
                      {editable(m) ? (
                        <select
                          className="input !w-auto !py-1"
                          value={m.role}
                          aria-label={`Role for ${m.email}`}
                          onChange={(e) => run(() => apiFetch(`${base}/members/${m.userId}`, { method: "PATCH", json: { role: e.target.value } }), "Role updated")}
                        >
                          {ROLES.filter((r) => isFounder || r !== "COMPANY_ADMIN").map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                        </select>
                      ) : (
                        <Badge tone="sky">{ROLE_LABELS[m.role]}</Badge>
                      )}
                    </td>
                    <td className="space-x-1">
                      {m.accountSuspended ? <Badge tone="rose">account suspended</Badge> : m.isSuspended ? <Badge tone="rose">disabled</Badge> : <Badge tone="green">active</Badge>}
                      {m.pausedOperations && <Badge tone="amber">paused</Badge>}
                    </td>
                    <td className="font-mono text-xs">{m.lastLoginAt ? dateTime(m.lastLoginAt) : "never"}</td>
                    <td className="whitespace-nowrap text-end">
                      {editable(m) && (
                        <div className="flex justify-end gap-1">
                          <button className="btn-ghost !py-0.5 text-xs" onClick={() => run(() => apiFetch(`${base}/members/${m.userId}`, { method: "PATCH", json: { isSuspended: !m.isSuspended } }), m.isSuspended ? "Access enabled" : "Access disabled")}>
                            {m.isSuspended ? "Enable" : "Disable"}
                          </button>
                          {data.canPause && (
                            <button className="btn-ghost !py-0.5 text-xs" onClick={() => run(() => apiFetch(`${base}/members/${m.userId}`, { method: "PATCH", json: { pausedOperations: !m.pausedOperations } }))}>
                              {m.pausedOperations ? "Resume ops" : "Pause ops"}
                            </button>
                          )}
                          {(isFounder || m.otherCompanies === 0) && <button className="btn-ghost !py-0.5 text-xs" onClick={() => setPwFor(m)}>Password</button>}
                          <button
                            className="btn-danger !py-0.5 text-xs"
                            onClick={() => window.confirm(`Remove ${m.email} from ${companyName}?`) && run(() => apiFetch(`${base}/members/${m.userId}`, { method: "DELETE" }), "Access revoked")}
                          >
                            Revoke
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section>
        <h2 className="kicker mb-2">access list · pending invites · {pending.length}</h2>
        <div className="panel overflow-x-auto">
          {pending.length === 0 ? (
            <div className="p-4"><Empty>No pending invites. Allow an email above to let someone create their account.</Empty></div>
          ) : (
            <table className="table-base">
              <thead><tr><th>Email</th><th>Role</th><th>Expires</th><th>Added</th><th className="text-end">Actions</th></tr></thead>
              <tbody>
                {pending.map((i) => (
                  <tr key={i.id}>
                    <td>
                      <div>{i.email}</div>
                      {emailTypoHint(i.email) && <Badge tone="amber">check email: {emailTypoHint(i.email)}?</Badge>}
                      {i.note && <div className="text-xs text-slate-500">{i.note}</div>}
                    </td>
                    <td><Badge tone="sky">{ROLE_LABELS[i.role]}</Badge></td>
                    <td className="font-mono text-xs">{i.expiresAt ? dateTime(i.expiresAt) : "never"}</td>
                    <td className="font-mono text-xs">{dateTime(i.createdAt)}</td>
                    <td className="text-end">
                      <button className="btn-danger !py-0.5 text-xs" onClick={() => run(() => apiFetch(`${base}/invites/${i.id}`, { method: "DELETE" }), "Invite revoked")}>Revoke</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {history.length > 0 && (
          <details className="mt-3 text-sm text-slate-400">
            <summary className="cursor-pointer">Accepted and revoked invites ({history.length})</summary>
            <ul className="mt-2 space-y-1 font-mono text-xs">
              {history.map((i) => (
                <li key={i.id}>{i.status.toLowerCase()} · {i.email} · {ROLE_LABELS[i.role]} · {dateTime(i.acceptedAt ?? i.createdAt)}</li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <Modal open={!!pwFor} onClose={() => setPwFor(null)} title={`Password — ${pwFor?.email ?? ""}`}>
        {pwFor && (
          <PasswordForm
            onSubmit={async (password) => {
              const r = await apiFetch<{ temporaryPassword: string | null }>(`${base}/members/${pwFor.userId}/password`, { method: "POST", json: password ? { password } : {} });
              if (r.temporaryPassword) setTemp({ email: pwFor.email, password: r.temporaryPassword });
              setNotice(`Password ${password ? "set" : "reset"} for ${pwFor.email}. They must choose a new one at next sign-in; their sessions were ended.`);
              setPwFor(null);
            }}
          />
        )}
      </Modal>
      <Modal open={!!temp} onClose={() => setTemp(null)} title="Temporary password">
        {temp && (
          <div className="space-y-3 text-sm">
            <p>Give this to <b>{temp.email}</b> through a private channel. It is shown only once.</p>
            <code className="block rounded border border-ink-600 bg-ink-900 p-3 font-mono text-base text-accent">{temp.password}</code>
          </div>
        )}
      </Modal>
    </div>
  );
}

function PasswordForm({ onSubmit }: { onSubmit: (password: string | null) => Promise<void> }) {
  const [pw, setPw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function go(password: string | null) {
    setBusy(true);
    setError(null);
    try {
      await onSubmit(password);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4 text-sm">
      <button className="btn-primary w-full" disabled={busy} onClick={() => go(null)}>Generate a temporary password</button>
      <div className="text-center text-xs text-slate-500">or set one yourself</div>
      <input className="input" type="password" autoComplete="new-password" placeholder="10+ chars, upper, lower, digit" value={pw} onChange={(e) => setPw(e.target.value)} aria-label="New password" />
      <button className="btn-ghost w-full" disabled={busy || pw.length === 0} onClick={() => go(pw)}>Set password</button>
      <ErrorNote error={error} />
    </div>
  );
}
