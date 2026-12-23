"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { ROLES, ROLE_LABELS, type Role } from "@/lib/rbac";
import { ago } from "@/lib/format";
import { emailTypoHint } from "@/lib/email-hints";
import { Badge, ErrorNote, Modal } from "./ui";

interface Membership { companyId: string; role: Role; isSuspended: boolean; pausedOperations: boolean; canViewContracts: boolean; company: { name: string } }
interface User { id: string; email: string; name: string; systemRole: string; isSuspended: boolean; suspendedReason: string | null; mustResetPassword: boolean; lastLoginAt: string | null; lastSeenAt: string | null; memberships: Membership[] }

export function UsersAdmin({ users, companies, selfId }: { users: User[]; companies: { id: string; name: string }[]; selfId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [managingId, setManagingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [suspending, setSuspending] = useState<User | null>(null);
  const [q, setQ] = useState("");

  async function act(fn: () => Promise<unknown>, msg?: string) {
    setError(null);
    setNotice(null);
    try {
      await fn();
      if (msg) setNotice(msg);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    }
  }

  async function resetPw(u: User) {
    if (!window.confirm(`Issue a temporary password for ${u.name}? All their sessions will be signed out.`)) return;
    setError(null);
    try {
      const r = await apiFetch<{ tempPassword: string }>(`/api/founder/users/${u.id}/reset-password`, { method: "POST", json: {} });
      setNotice(`Temporary password for ${u.email}: ${r.tempPassword} — share it securely; they must change it at next login.`);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    }
  }

  const shown = users.filter((u) => !q || `${u.name} ${u.email}`.toLowerCase().includes(q.toLowerCase()));
  const managing = managingId ? users.find((u) => u.id === managingId) ?? null : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input className="input max-w-xs" placeholder="Search users…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search users" />
        <button className="btn-primary ms-auto" onClick={() => setCreating(true)}>+ New user</button>
      </div>
      <ErrorNote error={error} />
      {notice && <div className="rounded-md border border-emerald-400/40 bg-emerald-400/10 px-3 py-2 font-mono text-sm text-emerald-200" role="status">{notice}</div>}
      <div className="panel overflow-x-auto">
        <table className="table-base">
          <thead><tr><th>User</th><th>Memberships</th><th>Status</th><th>Last seen</th><th className="text-end">Actions</th></tr></thead>
          <tbody>
            {shown.map((u) => (
              <tr key={u.id}>
                <td>
                  <div className="font-medium text-white">{u.name} {u.systemRole === "FOUNDER_ADMIN" && <Badge tone="amber">founder</Badge>}</div>
                  <div className="text-xs text-slate-400">{u.email}</div>
                  {emailTypoHint(u.email) && <Badge tone="amber">possible typo — {emailTypoHint(u.email)}?</Badge>}
                </td>
                <td>
                  <div className="flex flex-wrap gap-1">
                    {u.systemRole === "FOUNDER_ADMIN" ? (
                      <span className="text-xs text-slate-400">all companies</span>
                    ) : (
                      u.memberships.map((m) => (
                        <Badge key={m.companyId} tone={m.isSuspended ? "rose" : m.pausedOperations ? "amber" : "sky"}>
                          {m.company.name}: {ROLE_LABELS[m.role]}{m.canViewContracts ? " +contracts" : ""}
                        </Badge>
                      ))
                    )}
                  </div>
                </td>
                <td className="space-x-1">
                  {u.isSuspended ? <Badge tone="rose">suspended</Badge> : <Badge tone="green">active</Badge>}
                  {u.mustResetPassword && <Badge tone="amber">reset pending</Badge>}
                  {u.isSuspended && u.suspendedReason && <div className="mt-1 text-[11px] text-slate-500">{u.suspendedReason}</div>}
                </td>
                <td className="font-mono text-xs" suppressHydrationWarning>{ago(u.lastSeenAt)}</td>
                <td className="whitespace-nowrap text-end">
                  {u.systemRole !== "FOUNDER_ADMIN" && (
                    <div className="flex justify-end gap-1">
                      <button className="btn-ghost !py-0.5 text-xs" onClick={() => setManagingId(u.id)}>Roles</button>
                      <button className="btn-ghost !py-0.5 text-xs" onClick={() => resetPw(u)}>Reset password</button>
                      {u.isSuspended ? (
                        <button className="btn-ghost !py-0.5 text-xs" onClick={() => act(() => apiFetch(`/api/founder/users/${u.id}`, { method: "PATCH", json: { isSuspended: false, suspendedReason: null } }), `${u.name} reinstated`)}>Unsuspend</button>
                      ) : (
                        <button className="btn-danger !py-0.5 text-xs" onClick={() => setSuspending(u)}>Suspend</button>
                      )}
                      {u.id !== selfId && (
                        <button className="btn-danger !py-0.5 text-xs" onClick={() => window.confirm(`Delete ${u.name}? (soft delete, sessions revoked)`) && act(() => apiFetch(`/api/founder/users/${u.id}`, { method: "DELETE" }), "User deleted")}>Delete</button>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={!!managing} onClose={() => setManagingId(null)} title={`Company access — ${managing?.name ?? ""}`} wide>
        {managing && <MembershipEditor user={managing} companies={companies} act={act} />}
      </Modal>
      <Modal open={creating} onClose={() => setCreating(false)} title="New user" wide>
        <CreateUser companies={companies} onDone={(msg) => { setCreating(false); setNotice(msg); router.refresh(); }} />
      </Modal>
      <SuspendDialog user={suspending} close={() => setSuspending(null)} act={act} />
    </div>
  );
}

function SuspendDialog({ user, close, act }: { user: User | null; close: () => void; act: (fn: () => Promise<unknown>, msg?: string) => Promise<void> }) {
  const [reason, setReason] = useState("");
  if (!user) return null;
  return (
    <Modal open onClose={close} title={`Suspend ${user.name}`}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          await act(() => apiFetch(`/api/founder/users/${user.id}`, { method: "PATCH", json: { isSuspended: true, suspendedReason: reason || null } }), `${user.name} suspended and signed out`);
          setReason("");
          close();
        }}
      >
        <p className="text-sm text-slate-300">The account is blocked on every request immediately and all sessions are revoked.</p>
        <div><label className="label" htmlFor="susp-reason">Reason</label><input id="susp-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={close}>Cancel</button><button className="btn-danger">Suspend</button></div>
      </form>
    </Modal>
  );
}

function MembershipEditor({ user, companies, act }: { user: User; companies: { id: string; name: string }[]; act: (fn: () => Promise<unknown>, msg?: string) => Promise<void> }) {
  const url = (cid: string) => `/api/founder/users/${user.id}/memberships/${cid}`;
  return (
    <table className="table-base">
      <thead><tr><th>Company</th><th>Role</th><th>Contracts view</th><th>Access</th><th>Operations</th><th /></tr></thead>
      <tbody>
        {companies.map((c) => {
          const m = user.memberships.find((x) => x.companyId === c.id);
          return (
            <tr key={c.id}>
              <td>{c.name}</td>
              <td>
                <select className="input !py-1" value={m?.role ?? ""} onChange={(e) => e.target.value && act(() => apiFetch(url(c.id), { method: "PUT", json: { role: e.target.value } }))} aria-label={`Role in ${c.name}`}>
                  <option value="">— no access —</option>
                  {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                </select>
              </td>
              <td>{m && <input type="checkbox" checked={m.canViewContracts} onChange={(e) => act(() => apiFetch(url(c.id), { method: "PUT", json: { role: m.role, canViewContracts: e.target.checked } }))} aria-label="Can view contracts" />}</td>
              <td>{m && <button className="btn-ghost !py-0.5 text-xs" onClick={() => act(() => apiFetch(url(c.id), { method: "PUT", json: { role: m.role, isSuspended: !m.isSuspended } }))}>{m.isSuspended ? "Suspended — restore" : "Active — suspend"}</button>}</td>
              <td>{m && <button className="btn-ghost !py-0.5 text-xs" onClick={() => act(() => apiFetch(url(c.id), { method: "PUT", json: { role: m.role, pausedOperations: !m.pausedOperations } }))}>{m.pausedOperations ? "Paused — resume" : "Running — pause"}</button>}</td>
              <td>{m && <button className="btn-danger !py-0.5 text-xs" onClick={() => act(() => apiFetch(url(c.id), { method: "DELETE" }))}>Remove</button>}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function CreateUser({ companies, onDone }: { companies: { id: string; name: string }[]; onDone: (msg: string) => void }) {
  const [v, setV] = useState({ name: "", email: "", nameAr: "" });
  const [roles, setRoles] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const r = await apiFetch<{ tempPassword: string | null }>("/api/founder/users", {
        method: "POST",
        json: { ...v, nameAr: v.nameAr || undefined, memberships: Object.entries(roles).filter(([, r]) => r).map(([companyId, role]) => ({ companyId, role })) },
      });
      onDone(`User ${v.email} created. Temporary password: ${r.tempPassword} — they must change it at first login.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    }
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div><label className="label" htmlFor="nu-name">Name *</label><input id="nu-name" className="input" required value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></div>
        <div><label className="label" htmlFor="nu-ar">Arabic name</label><input id="nu-ar" className="input" dir="rtl" value={v.nameAr} onChange={(e) => setV({ ...v, nameAr: e.target.value })} /></div>
        <div><label className="label" htmlFor="nu-email">Email *</label><input id="nu-email" className="input" type="email" required value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></div>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {companies.map((c) => (
          <div key={c.id} className="flex items-center justify-between gap-2 rounded border border-ink-600 px-3 py-1.5 text-sm">
            <span>{c.name}</span>
            <select className="input !w-40 !py-1" value={roles[c.id] ?? ""} onChange={(e) => setRoles({ ...roles, [c.id]: e.target.value })} aria-label={`Role in ${c.name}`}>
              <option value="">no access</option>
              {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </select>
          </div>
        ))}
      </div>
      <ErrorNote error={error} />
      <div className="flex justify-end"><button className="btn-primary">Create user</button></div>
    </form>
  );
}
