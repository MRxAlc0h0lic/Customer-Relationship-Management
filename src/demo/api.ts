// In-browser stand-in for the API routes, used only by the static GitHub Pages preview. It answers
// the same URLs with the same JSON shapes as src/app/api/**, over the synthetic data in ./data.ts,
// so the real client components run unchanged. Rules mirror the server services: one open shift per
// person across all companies, the tagged company's attendance rules, audited changes.
import { RESOURCES } from "@/lib/resources";
import { APP_TIME_ZONE } from "@/lib/format";
import { localParts, roleIn, type DemoAudit, type DemoCompany, type DemoDB, type DemoLog, type Row } from "./data";
import { loadDemo, saveDemo } from "./store";

export interface DemoResponse {
  status: number;
  json?: unknown;
  text?: string;
  contentType?: string;
  filename?: string;
}

class DemoError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
const bad = (m: string) => new DemoError(400, m);
const forbidden = (m = "You do not have permission for this action") => new DemoError(403, m);
const notFound = (m = "Not found") => new DemoError(404, m);

type Q = URLSearchParams;
type Body = Record<string, unknown>;

// ───────────── shared helpers ─────────────

const nowIso = () => new Date().toISOString();
const todayYmd = () => localParts(new Date()).ymd;
const durationOf = (a: string, b: string | Date) => Math.max(0, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60_000));
const YMD = /^\d{4}-\d{2}-\d{2}$/;

function me(db: DemoDB) {
  return db.users.find((u) => u.id === db.meId)!;
}
function company(db: DemoDB, slugOrId: string) {
  const c = db.companies.find((x) => x.slug === slugOrId || x.id === slugOrId);
  if (!c) throw notFound("Company not found");
  return c;
}
function nextId(db: DemoDB, p: string) {
  db.seq += 1;
  return `${p}_${db.seq.toString(36).padStart(4, "0")}`;
}
function audit(db: DemoDB, a: Omit<DemoAudit, "id" | "createdAt" | "ip" | "actorId"> & { actorId?: string | null }) {
  db.audit.unshift({ id: nextId(db, "au"), createdAt: nowIso(), ip: "demo", actorId: a.actorId ?? db.meId, ...a });
}
function diffOf(before: Record<string, unknown>, after: Record<string, unknown>) {
  const d: Record<string, { from: unknown; to: unknown }> = {};
  for (const k of Object.keys(after)) if (JSON.stringify(before[k]) !== JSON.stringify(after[k]) && !["updatedAt"].includes(k)) d[k] = { from: before[k] ?? null, to: after[k] ?? null };
  return Object.keys(d).length ? d : null;
}
const userName = (db: DemoDB, id: unknown) => db.users.find((u) => u.id === id)?.name;

function csv(header: string[], rows: unknown[][]) {
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "\uFEFF" + [header.join(","), ...rows.map((r) => r.map(cell).join(","))].join("\r\n") + "\r\n";
}
const fmtLocal = (d: string | null) =>
  d ? new Intl.DateTimeFormat("en-GB", { timeZone: APP_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(d)) : "";

// ───────────── generic resources ─────────────

function rowsOf(db: DemoDB, key: string) {
  return (db.records[key] ??= []);
}
function titleOf(db: DemoDB, key: string, id: string) {
  const row = rowsOf(db, key).find((r) => r.id === id);
  if (!row) return undefined;
  if (key === "contacts") return [row.firstName, row.lastName].filter(Boolean).join(" ");
  const def = RESOURCES[key];
  return String(row[def?.titleField ?? "name"] ?? row.id);
}
function labelsFor(db: DemoDB, key: string, rows: Row[]) {
  const def = RESOURCES[key];
  const labels: Record<string, Record<string, string>> = {};
  if (!def) return labels;
  for (const f of def.fields) {
    if (f.type !== "user" && f.type !== "ref") continue;
    for (const r of rows) {
      const v = r[f.name];
      if (typeof v !== "string" || !v) continue;
      const label = f.type === "user" ? userName(db, v) : titleOf(db, f.ref!, v);
      if (label) (labels[f.name] ??= {})[v] = label;
    }
  }
  return labels;
}
function findRow(db: DemoDB, key: string, cid: string, id: string) {
  const row = rowsOf(db, key).find((r) => r.id === id && r.companyId === cid);
  if (!row) throw notFound();
  return row;
}

function listResource(db: DemoDB, c: DemoCompany, key: string, q: Q) {
  const def = RESOURCES[key];
  if (!def) throw notFound("Unknown resource");
  let rows = rowsOf(db, key).filter((r) => r.companyId === c.id && (q.get("deleted") === "1" ? !!r.deletedAt : !r.deletedAt));
  const text = q.get("q")?.trim().toLowerCase();
  if (text) rows = rows.filter((r) => def.searchFields.some((f) => String(r[f] ?? "").toLowerCase().includes(text)));
  for (const [k, v] of q) if (k.startsWith("f.") && v) rows = rows.filter((r) => String(r[k.slice(2)] ?? "") === v);
  const from = q.get("from");
  const to = q.get("to");
  if (from) rows = rows.filter((r) => String(r.createdAt).slice(0, 10) >= from);
  if (to) rows = rows.filter((r) => String(r.createdAt).slice(0, 10) <= to);
  const [sortKey, dir] = Object.entries(def.orderBy ?? { createdAt: "desc" })[0];
  rows = [...rows].sort((a, b) => {
    const x = String(a[sortKey] ?? "");
    const y = String(b[sortKey] ?? "");
    if (!x && y) return 1;
    if (x && !y) return -1;
    return dir === "asc" ? x.localeCompare(y) : y.localeCompare(x);
  });
  const pageSize = Math.min(500, Number(q.get("pageSize") ?? 50) || 50);
  const page = Math.max(1, Number(q.get("page") ?? 1) || 1);
  const slice = rows.slice((page - 1) * pageSize, page * pageSize);
  return { rows: slice, total: rows.length, page, pageSize, labels: labelsFor(db, key, slice), nextCursor: null, scaleTier: "STANDARD" };
}

function cleanInput(key: string, body: Body) {
  const def = RESOURCES[key];
  const out: Body = {};
  for (const f of def.fields) {
    if (f.readOnly || !(f.name in body)) continue;
    let v = body[f.name];
    if (v === "") v = null;
    if (v != null && (f.type === "int" || f.type === "money" || f.type === "percent")) v = Number(v);
    if (v != null && f.type === "datetime") v = new Date(String(v)).toISOString();
    if (v != null && f.type === "select" && f.options && !f.options.includes(String(v))) throw bad(`${f.label}: choose one of ${f.options.join(", ")}`);
    out[f.name] = v;
  }
  return out;
}

function createResource(db: DemoDB, c: DemoCompany, key: string, body: Body) {
  const def = RESOURCES[key];
  if (!def) throw notFound("Unknown resource");
  const data = cleanInput(key, body);
  for (const f of def.fields) {
    if (!(f.name in data) && f.default !== undefined) data[f.name] = f.default;
    if (f.required && (data[f.name] == null || data[f.name] === "")) throw bad(`Validation failed: ${f.name} Required`);
  }
  if (def.fields.some((f) => f.name === "approvalStatus")) data.approvalStatus = "PENDING";
  const row: Row = { id: nextId(db, key.slice(0, 2)), companyId: c.id, createdById: db.meId, createdAt: nowIso(), updatedAt: nowIso(), deletedAt: null, frozen: false, ...data };
  if (key === "activities" && row.status === "DONE") row.completedAt = nowIso();
  rowsOf(db, key).push(row);
  audit(db, { companyId: c.id, action: "create", entity: key, entityId: row.id, diff: diffOf({}, data) });
  return row;
}

function patchResource(db: DemoDB, c: DemoCompany, key: string, id: string, body: Body) {
  const row = findRow(db, key, c.id, id);
  if (row.frozen) throw new DemoError(423, "This record is frozen by the Founder");
  const before = { ...row };
  const data = cleanInput(key, body);
  Object.assign(row, data, { updatedAt: nowIso() });
  if (key === "activities" && "status" in data) row.completedAt = data.status === "DONE" ? nowIso() : null;
  audit(db, { companyId: c.id, action: "update", entity: key, entityId: id, diff: diffOf(before, row) });
  return row;
}

// ───────────── tasks ─────────────

type Bucket = "overdue" | "today" | "upcoming" | "completed";
const BUCKETS: Bucket[] = ["overdue", "today", "upcoming", "completed"];
function dayWindow(tz: number) {
  const now = new Date();
  const off = Number.isFinite(tz) && Math.abs(tz) <= 14 * 60 ? tz : 0;
  const local = new Date(now.getTime() - off * 60_000);
  const start = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + off * 60_000);
  return { now, end: new Date(start.getTime() + 86_400_000) };
}
function inBucket(r: Row, b: Bucket, w: ReturnType<typeof dayWindow>) {
  const due = r.dueAt ? new Date(String(r.dueAt)).getTime() : null;
  if (b === "completed") return r.status === "DONE" || r.status === "CANCELLED";
  if (r.status !== "OPEN") return false;
  if (b === "overdue") return due !== null && due < w.now.getTime();
  if (b === "today") return due !== null && due >= w.now.getTime() && due < w.end.getTime();
  return due === null || due >= w.end.getTime();
}
function sortBucket(rows: Row[], b: Bucket) {
  const key = (r: Row) => (b === "completed" ? -Date.parse(String(r.completedAt ?? r.updatedAt)) : r.dueAt ? Date.parse(String(r.dueAt)) : Number.MAX_SAFE_INTEGER);
  return [...rows].sort((a, c) => key(a) - key(c));
}

function companyTasks(db: DemoDB, c: DemoCompany, q: Q) {
  const bucket = (BUCKETS.includes(q.get("bucket") as Bucket) ? q.get("bucket") : "today") as Bucket;
  const w = dayWindow(Number(q.get("tz") ?? 0));
  let rows = rowsOf(db, "activities").filter((r) => r.companyId === c.id && !r.deletedAt);
  const assignee = q.get("assignee");
  if (assignee === "me") rows = rows.filter((r) => r.assigneeId === db.meId);
  else if (assignee === "unassigned") rows = rows.filter((r) => !r.assigneeId);
  else if (assignee) rows = rows.filter((r) => r.assigneeId === assignee);
  const pr = q.get("priority");
  if (pr) rows = rows.filter((r) => r.priority === pr);
  const text = q.get("q")?.toLowerCase();
  if (text) rows = rows.filter((r) => `${r.subject} ${r.body ?? ""}`.toLowerCase().includes(text));
  const link = q.get("link");
  if (link) {
    const [field, id] = link.split(":");
    rows = rows.filter((r) => r[field] === id);
  }
  const shown = sortBucket(rows.filter((r) => inBucket(r, bucket, w)), bucket).slice(0, Number(q.get("limit") ?? 200) || 200);
  return { bucket, rows: shown, labels: labelsFor(db, "activities", shown), counts: Object.fromEntries(BUCKETS.map((b) => [b, rows.filter((r) => inBucket(r, b, w)).length])), canViewContracts: true };
}

function myTasks(db: DemoDB, q: Q) {
  const bucket = (BUCKETS.includes(q.get("bucket") as Bucket) ? q.get("bucket") : "today") as Bucket;
  const w = dayWindow(Number(q.get("tz") ?? 0));
  const mine = (r: Row) => r.assigneeId === db.meId || (!r.assigneeId && r.createdById === db.meId);
  const per = db.companies.map((c) => {
    const rows = rowsOf(db, "activities").filter((r) => r.companyId === c.id && !r.deletedAt && mine(r));
    const shown = q.get("limit") === "0" ? [] : rows.filter((r) => inBucket(r, bucket, w));
    return { c, rows: shown.map((r) => ({ ...r, _company: c.slug })), labels: labelsFor(db, "activities", shown), counts: Object.fromEntries(BUCKETS.map((b) => [b, rows.filter((r) => inBucket(r, b, w)).length])) as Record<Bucket, number> };
  });
  return {
    bucket,
    rows: sortBucket(per.flatMap((p) => p.rows), bucket),
    labels: Object.fromEntries(per.map((p) => [p.c.slug, p.labels])),
    companies: Object.fromEntries(per.map((p) => [p.c.slug, { slug: p.c.slug, name: p.c.name, color: p.c.color }])),
    counts: Object.fromEntries(BUCKETS.map((b) => [b, per.reduce((n, p) => n + p.counts[b], 0)])),
  };
}

function members(db: DemoDB, c: DemoCompany) {
  const ids = new Set([...db.memberships.filter((m) => m.companyId === c.id).map((m) => m.userId), ...db.users.filter((u) => u.systemRole === "FOUNDER_ADMIN").map((u) => u.id)]);
  return db.users.filter((u) => ids.has(u.id)).map((u) => ({ id: u.id, name: u.name, email: u.email, role: roleIn(db, u.id, c.id) }));
}

// ───────────── attendance ─────────────

const tagOf = (c: DemoCompany | null | undefined) => (c ? { id: c.id, slug: c.slug, name: c.name, color: c.color } : null);
const rulesOf = (c: DemoCompany) => ({ workStartTime: c.workStartTime, graceMinutes: c.graceMinutes, requireBiometric: c.requireBiometric, allowedGeoRadiusM: c.allowedGeoRadiusM, officeLat: c.officeLat, officeLng: c.officeLng });
function logView(db: DemoDB, l: DemoLog) {
  const u = db.users.find((x) => x.id === l.userId)!;
  return {
    id: l.id,
    userId: l.userId,
    user: { name: u.name, nameAr: u.nameAr, email: u.email },
    company: tagOf(db.companies.find((c) => c.id === l.companyId)),
    date: l.date,
    clockInAt: l.clockInAt,
    clockOutAt: l.clockOutAt,
    durationMinutes: l.durationMinutes,
    method: l.method,
    clockOutMethod: l.clockOutMethod,
    status: l.status,
    lateMinutes: l.lateMinutes,
    ipAddress: l.ipAddress,
    hasGeo: l.geoLat != null,
    notes: l.notes,
  };
}
function lateness(c: DemoCompany | null, at: Date) {
  if (!c) return 0;
  const start = Number(c.workStartTime.slice(0, 2)) * 60 + Number(c.workStartTime.slice(3));
  const late = localParts(at).minutes - start;
  return late > c.graceMinutes ? late : 0;
}
const isFounder = (db: DemoDB, uid = db.meId) => db.users.find((u) => u.id === uid)?.systemRole === "FOUNDER_ADMIN";
function taggable(db: DemoDB) {
  return isFounder(db) ? db.companies : db.companies.filter((c) => db.memberships.some((m) => m.userId === db.meId && m.companyId === c.id));
}
const openShift = (db: DemoDB, uid: string) => db.logs.filter((l) => l.userId === uid && !l.clockOutAt).sort((a, b) => b.clockInAt.localeCompare(a.clockInAt))[0];
function credentialsOf(db: DemoDB, uid: string) {
  return db.credentials.filter((c) => c.userId === uid).map((c) => ({ id: c.id, kind: (c.transports.includes("app") ? "app" : "passkey") as "app" | "passkey", deviceName: c.deviceName, createdAt: c.createdAt, lastUsedAt: c.lastUsedAt }));
}

function myAttendance(db: DemoDB, current: DemoCompany | null) {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const open = openShift(db, db.meId);
  return {
    open: open ? logView(db, open) : null,
    history: db.logs.filter((l) => l.userId === db.meId && l.date >= since).sort((a, b) => b.clockInAt.localeCompare(a.clockInAt)).slice(0, 100).map((l) => logView(db, l)),
    credentials: credentialsOf(db, db.meId),
    current: current?.slug ?? null,
    companies: taggable(db).map((c) => ({ id: c.id, slug: c.slug, name: c.name, color: c.color, paused: false, rules: rulesOf(c) })),
    today: todayYmd(),
    timeZone: APP_TIME_ZONE,
  };
}

function b64url(bytes: Uint8Array) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const challenge = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

/** WebAuthn options valid for this site, so the browser shows its real fingerprint / Face ID prompt. */
function registrationOptions(db: DemoDB) {
  const u = me(db);
  return {
    challenge: challenge(),
    rp: { name: "Control Tower CRM (demo)", id: location.hostname },
    user: { id: b64url(new TextEncoder().encode(u.id)), name: u.email, displayName: u.name },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
    timeout: 60_000,
    attestation: "none",
    excludeCredentials: db.credentials.filter((c) => c.userId === u.id && !c.credentialId.startsWith("demo-")).map((c) => ({ id: c.credentialId, type: "public-key", transports: c.transports })),
    authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "preferred", userVerification: "required" },
  };
}
function authenticationOptions(db: DemoDB) {
  const creds = db.credentials.filter((c) => c.userId === db.meId && !c.credentialId.startsWith("demo-"));
  if (!creds.length) throw bad("Enroll a fingerprint on this device first");
  return { challenge: challenge(), rpId: location.hostname, allowCredentials: creds.map((c) => ({ id: c.credentialId, type: "public-key", transports: c.transports })), userVerification: "required", timeout: 60_000 };
}

function enforceRules(c: DemoCompany | null, method: string, body: Body) {
  if (method === "DEVICE_PIN") {
    if (c?.requireBiometric) throw forbidden(`${c.name} requires fingerprint verification`);
    if (!body.deviceId) throw bad("Device verification is missing");
  }
  if (c?.allowedGeoRadiusM && c.officeLat != null && c.officeLng != null) {
    const g = body.geo as { lat: number; lng: number } | null | undefined;
    if (!g) throw bad(`Location is required to clock in or out for ${c.name}`);
    const rad = (x: number) => (x * Math.PI) / 180;
    const h = Math.sin(rad(g.lat - c.officeLat) / 2) ** 2 + Math.cos(rad(c.officeLat)) * Math.cos(rad(g.lat)) * Math.sin(rad(g.lng - c.officeLng) / 2) ** 2;
    const d = 2 * 6371000 * Math.asin(Math.sqrt(h));
    if (d > c.allowedGeoRadiusM) throw forbidden(`You are ${Math.round(d)} m from the ${c.name} office (allowed ${c.allowedGeoRadiusM} m)`);
  }
}

function clock(db: DemoDB, body: Body, current: DemoCompany | null) {
  const action = body.action;
  const method = body.method as DemoLog["method"];
  if (action !== "in" && action !== "out") throw bad("Validation failed: action");
  if (method !== "PASSKEY_BIOMETRIC" && method !== "DEVICE_PIN") throw bad("Validation failed: method");
  let tag: DemoCompany | null;
  const open = openShift(db, db.meId);
  if (action === "in") {
    tag = body.company === undefined ? current : body.company === null ? null : company(db, String(body.company));
    if (tag && !taggable(db).some((c) => c.id === tag!.id)) throw notFound("Company not found");
  } else {
    if (!open) throw bad("You are not clocked in");
    tag = db.companies.find((c) => c.id === open.companyId) ?? null;
  }
  enforceRules(tag, method, body);
  let credentialRef: string | null = null;
  if (method === "PASSKEY_BIOMETRIC") {
    const resp = body.response as { id?: string } | undefined;
    const cred = db.credentials.find((c) => c.userId === db.meId && c.credentialId === resp?.id);
    if (!cred) throw forbidden("This fingerprint is not enrolled for your account");
    cred.lastUsedAt = nowIso();
    credentialRef = cred.id;
  }
  const now = new Date();
  if (action === "in") {
    if (open) {
      const where = db.companies.find((c) => c.id === open.companyId);
      throw bad(`You are already clocked in${where ? ` at ${where.name}` : ""} since ${fmtLocal(open.clockInAt)}. Clock out first.`);
    }
    const late = lateness(tag, now);
    const log: DemoLog = {
      id: nextId(db, "al"),
      companyId: tag?.id ?? null,
      userId: db.meId,
      date: localParts(now).ymd,
      clockInAt: now.toISOString(),
      clockOutAt: null,
      durationMinutes: null,
      method,
      clockOutMethod: null,
      credentialRef,
      deviceHash: credentialRef ? null : String(body.deviceId ?? "").replace(/[^a-z0-9]/gi, "").slice(0, 32) || null,
      ipAddress: "demo",
      geoLat: (body.geo as { lat?: number } | null)?.lat ?? null,
      geoLng: (body.geo as { lng?: number } | null)?.lng ?? null,
      status: late ? "LATE" : "ON_TIME",
      lateMinutes: late,
      notes: (body.notes as string) || null,
    };
    db.logs.push(log);
    audit(db, { companyId: log.companyId, action: "clock_in", entity: "attendance_logs", entityId: log.id, diff: { status: { from: null, to: log.status }, method: { from: null, to: method } } });
    return { log: logView(db, log) };
  }
  let latest: DemoLog | null = null;
  for (const l of db.logs.filter((x) => x.userId === db.meId && !x.clockOutAt)) {
    l.clockOutAt = now.toISOString();
    l.durationMinutes = durationOf(l.clockInAt, now);
    l.clockOutMethod = method;
    l.status = "CHECKED_OUT";
    audit(db, { companyId: l.companyId, action: "clock_out", entity: "attendance_logs", entityId: l.id, diff: { clockOutAt: { from: null, to: l.clockOutAt }, durationMinutes: { from: null, to: l.durationMinutes } } });
    latest ??= l;
  }
  return { log: logView(db, latest!) };
}

type Member = { id: string; name: string; nameAr: string | null; email: string; role: string; companyIds?: string[] };
function summarise(db: DemoDB, people: Member[], logs: DemoLog[]) {
  const map = new Map(people.map((p) => [p.id, p]));
  for (const l of logs)
    if (!map.has(l.userId)) {
      const u = db.users.find((x) => x.id === l.userId)!;
      map.set(u.id, { id: u.id, name: u.name, nameAr: u.nameAr, email: u.email, role: "—", companyIds: [] });
    }
  return [...map.values()].map((m) => {
    const ls = logs.filter((l) => l.userId === m.id).sort((a, b) => a.clockInAt.localeCompare(b.clockInAt));
    const first = ls[0];
    const open = ls.find((l) => !l.clockOutAt);
    const where = db.companies.find((c) => c.id === (open ?? ls[ls.length - 1])?.companyId);
    return {
      user: m,
      status: !first ? "ABSENT" : open ? "ON_SHIFT" : "DONE",
      late: first ? first.lateMinutes > 0 : false,
      lateMinutes: first?.lateMinutes ?? 0,
      firstIn: first?.clockInAt ?? null,
      lastOut: ls.length && !open ? ls[ls.length - 1].clockOutAt : null,
      totalMinutes: ls.reduce((n, l) => n + (l.durationMinutes ?? (l.clockOutAt ? 0 : durationOf(l.clockInAt, new Date()))), 0),
      method: first?.method ?? null,
      overridden: ls.some((l) => l.status === "MANUAL_OVERRIDE"),
      workingAt: tagOf(where),
      logs: ls.map((l) => logView(db, l)),
    };
  });
}
function countsOf(rows: ReturnType<typeof summarise>, members: number) {
  return {
    members,
    present: rows.filter((r) => r.status !== "ABSENT").length,
    onShift: rows.filter((r) => r.status === "ON_SHIFT").length,
    late: rows.filter((r) => r.late).length,
    absent: rows.filter((r) => r.status === "ABSENT").length,
    biometric: rows.filter((r) => r.method === "PASSKEY_BIOMETRIC").length,
    fallback: rows.filter((r) => r.method === "DEVICE_PIN").length,
  };
}
function companyMembers(db: DemoDB, c: DemoCompany): Member[] {
  return db.memberships
    .filter((m) => m.companyId === c.id)
    .map((m) => {
      const u = db.users.find((x) => x.id === m.userId)!;
      return { id: u.id, name: u.name, nameAr: u.nameAr, email: u.email, role: m.role };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
function boardLogs(db: DemoDB, c: DemoCompany, ids: string[], from: string, to: string) {
  return db.logs.filter((l) => l.date >= from && l.date <= to && (l.companyId === c.id || ids.includes(l.userId)));
}
function dailyBoard(db: DemoDB, c: DemoCompany, q: Q) {
  const day = q.get("date") && YMD.test(q.get("date")!) ? q.get("date")! : todayYmd();
  const people = companyMembers(db, c);
  const rows = summarise(db, people, boardLogs(db, c, people.map((p) => p.id), day, day));
  return { date: day, rows, counts: countsOf(rows, people.length) };
}
function companyCsv(db: DemoDB, c: DemoCompany, q: Q): DemoResponse {
  const to = q.get("to") ?? todayYmd();
  const from = q.get("from") ?? to;
  const people = companyMembers(db, c);
  const logs = boardLogs(db, c, people.map((p) => p.id), from, to).sort((a, b) => a.clockInAt.localeCompare(b.clockInAt));
  audit(db, { companyId: c.id, action: "export", entity: "attendance_logs", entityId: null, diff: { rows: { from: null, to: logs.length } } });
  const header = ["date", "employee", "email", "company", "clock_in", "clock_out", "duration_minutes", "method", "clock_out_method", "status", "late_minutes", "ip_address", "geo_lat", "geo_lng", "notes"];
  const body = csv(header, logs.map((l) => { const v = logView(db, l); return [l.date, v.user.name, v.user.email, v.company?.name ?? "", fmtLocal(l.clockInAt), fmtLocal(l.clockOutAt), l.durationMinutes ?? "", l.method, l.clockOutMethod ?? "", l.status, l.lateMinutes, l.ipAddress ?? "", l.geoLat ?? "", l.geoLng ?? "", l.notes ?? ""]; }));
  return { status: 200, text: body, contentType: "text/csv; charset=utf-8", filename: `attendance-${c.slug}-${from}_${to}.csv` };
}

function founderPeople(db: DemoDB): Member[] {
  return db.users
    .map((u) => ({
      id: u.id,
      name: u.name,
      nameAr: u.nameAr,
      email: u.email,
      role: u.systemRole === "FOUNDER_ADMIN" ? "FOUNDER_ADMIN" : (db.memberships.find((m) => m.userId === u.id)?.role ?? "—"),
      companyIds: u.systemRole === "FOUNDER_ADMIN" ? db.companies.map((c) => c.id) : db.memberships.filter((m) => m.userId === u.id).map((m) => m.companyId),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
function founderMonitor(db: DemoDB, q: Q) {
  const day = q.get("date") && YMD.test(q.get("date")!) ? q.get("date")! : todayYmd();
  const logs = db.logs.filter((l) => l.date === day);
  const rows = summarise(db, founderPeople(db), logs);
  const nonFounders = rows.filter((r) => r.user.role !== "FOUNDER_ADMIN");
  return {
    date: day,
    totals: countsOf(rows, rows.length),
    people: rows,
    companies: db.companies.map((c) => {
      const memberRows = nonFounders.filter((r) => r.user.companyIds?.includes(c.id));
      const tagged = logs.filter((l) => l.companyId === c.id);
      return { company: { ...tagOf(c)!, rules: rulesOf(c) }, counts: countsOf(memberRows, memberRows.length), shiftsHere: tagged.length, workingHereNow: tagged.filter((l) => !l.clockOutAt).length };
    }),
    tags: db.companies.map((c) => tagOf(c)!),
    timeZone: APP_TIME_ZONE,
  };
}
function filteredLogs(db: DemoDB, q: Q) {
  const to = q.get("to") ?? todayYmd();
  const from = q.get("from") ?? to;
  if (from > to) throw bad("The start date is after the end date");
  const text = q.get("q")?.trim().toLowerCase();
  const co = q.get("company");
  const st = q.get("status");
  const me = q.get("method");
  const logs = db.logs
    .filter((l) => l.date >= from && l.date <= to)
    .filter((l) => (co === "none" ? !l.companyId : co ? l.companyId === co : true))
    .filter((l) => {
      if (!text) return true;
      const u = db.users.find((x) => x.id === l.userId)!;
      return `${u.name} ${u.nameAr} ${u.email}`.toLowerCase().includes(text);
    })
    .filter((l) => (st === "OPEN" ? !l.clockOutAt : st === "LATE" ? l.lateMinutes > 0 : st ? l.status === st : true))
    .filter((l) => (me ? l.method === me : true));
  return { from, to, logs };
}
const deviceOf = (db: DemoDB, l: DemoLog) => (l.credentialRef ? (db.credentials.find((c) => c.id === l.credentialRef)?.deviceName ?? "removed fingerprint") : l.deviceHash ? `device ${l.deviceHash.slice(0, 8)}` : null);
function founderLogs(db: DemoDB, q: Q) {
  const { from, to, logs } = filteredLogs(db, q);
  const sorted = [...logs].sort((a, b) => b.date.localeCompare(a.date) || b.clockInAt.localeCompare(a.clockInAt));
  const rows = sorted.slice(0, 2000);
  return {
    from,
    to,
    query: Object.fromEntries(q),
    total: logs.length,
    truncated: logs.length > rows.length,
    rows: rows.map((l) => ({ ...logView(db, l), device: deviceOf(db, l) })),
    summary: {
      shifts: logs.length,
      people: new Set(logs.map((l) => l.userId)).size,
      minutes: logs.reduce((n, l) => n + (l.durationMinutes ?? (l.clockOutAt ? 0 : durationOf(l.clockInAt, new Date()))), 0),
      open: logs.filter((l) => !l.clockOutAt).length,
      late: logs.filter((l) => l.lateMinutes > 0).length,
      biometric: logs.filter((l) => l.method === "PASSKEY_BIOMETRIC").length,
      fallback: logs.filter((l) => l.method === "DEVICE_PIN").length,
      overridden: logs.filter((l) => l.status === "MANUAL_OVERRIDE").length,
    },
  };
}
function founderCsv(db: DemoDB, q: Q): DemoResponse {
  const { from, to, logs } = filteredLogs(db, q);
  const sorted = [...logs].sort((a, b) => a.clockInAt.localeCompare(b.clockInAt));
  audit(db, { companyId: null, action: "export", entity: "attendance_logs", entityId: null, diff: { scope: { from: null, to: "all-companies" }, rows: { from: null, to: logs.length } } });
  const header = ["date", "employee", "email", "company", "clock_in", "clock_out", "duration_minutes", "method", "device", "clock_out_method", "status", "late_minutes", "ip_address", "geo_lat", "geo_lng", "notes"];
  const body = csv(header, sorted.map((l) => { const v = logView(db, l); return [l.date, v.user.name, v.user.email, v.company?.name ?? "", fmtLocal(l.clockInAt), fmtLocal(l.clockOutAt), l.durationMinutes ?? "", l.method, deviceOf(db, l) ?? "", l.clockOutMethod ?? "", l.status, l.lateMinutes, l.ipAddress ?? "", l.geoLat ?? "", l.geoLng ?? "", l.notes ?? ""]; }));
  return { status: 200, text: body, contentType: "text/csv; charset=utf-8", filename: `attendance-all-companies-${from}_${to}.csv` };
}
function founderDevices(db: DemoDB) {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const people = founderPeople(db).map((p) => {
    const u = db.users.find((x) => x.id === p.id)!;
    const founder = u.systemRole === "FOUNDER_ADMIN";
    return {
      user: { id: u.id, name: u.name, nameAr: u.nameAr, email: u.email, isFounder: founder },
      companies: founder ? [] : db.companies.filter((c) => p.companyIds?.includes(c.id)).map((c) => tagOf(c)!),
      devices: db.credentials.filter((c) => c.userId === u.id).map((c) => ({ id: c.id, deviceName: c.deviceName, createdAt: c.createdAt, lastUsedAt: c.lastUsedAt, transports: c.transports, uses30d: db.logs.filter((l) => l.credentialRef === c.id && l.clockInAt >= since).length })),
    };
  });
  return { people, counts: { people: people.length, enrolled: people.filter((p) => p.devices.length).length, devices: db.credentials.length } };
}
function overrideLog(db: DemoDB, id: string, body: Body) {
  const l = db.logs.find((x) => x.id === id);
  if (!l) throw notFound();
  const before = { ...l };
  const clockInAt = body.clockInAt ? new Date(String(body.clockInAt)) : new Date(l.clockInAt);
  const clockOutAt = body.clockOutAt === undefined ? (l.clockOutAt ? new Date(l.clockOutAt) : null) : body.clockOutAt ? new Date(String(body.clockOutAt)) : null;
  if (clockOutAt && clockOutAt < clockInAt) throw bad("Clock-out must be after clock-in");
  if (!clockOutAt && l.clockOutAt && db.logs.some((x) => x.userId === l.userId && !x.clockOutAt && x.id !== id)) throw bad("This person already has an open shift (attendance is shared across all companies)");
  Object.assign(l, {
    clockInAt: clockInAt.toISOString(),
    clockOutAt: clockOutAt?.toISOString() ?? null,
    date: localParts(clockInAt).ymd,
    durationMinutes: clockOutAt ? durationOf(clockInAt.toISOString(), clockOutAt) : null,
    lateMinutes: lateness(db.companies.find((c) => c.id === l.companyId) ?? null, clockInAt),
    status: "MANUAL_OVERRIDE",
    notes: body.notes !== undefined ? (String(body.notes) || null) : l.notes,
  });
  audit(db, { companyId: l.companyId, action: "attendance_override", entity: "attendance_logs", entityId: id, diff: diffOf(before, l as unknown as Record<string, unknown>) });
  return logView(db, l);
}
function manualEntry(db: DemoDB, body: Body) {
  const user = db.users.find((u) => u.id === body.userId);
  if (!user) throw notFound("Person not found");
  if (!String(body.notes ?? "").trim()) throw bad("Validation failed: notes Give a reason for the manual entry");
  const c = body.companyId ? company(db, String(body.companyId)) : null;
  if (c && user.systemRole !== "FOUNDER_ADMIN" && !db.memberships.some((m) => m.userId === user.id && m.companyId === c.id)) throw bad("That person is not a member of this company");
  const clockInAt = new Date(String(body.clockInAt));
  if (Number.isNaN(clockInAt.getTime())) throw bad("Validation failed: clockInAt");
  const clockOutAt = body.clockOutAt ? new Date(String(body.clockOutAt)) : null;
  if (clockOutAt && clockOutAt < clockInAt) throw bad("Clock-out must be after clock-in");
  if (!clockOutAt && openShift(db, user.id)) throw bad("This person already has an open shift (attendance is shared across all companies)");
  const log: DemoLog = {
    id: nextId(db, "al"),
    companyId: c?.id ?? null,
    userId: user.id,
    date: localParts(clockInAt).ymd,
    clockInAt: clockInAt.toISOString(),
    clockOutAt: clockOutAt?.toISOString() ?? null,
    durationMinutes: clockOutAt ? durationOf(clockInAt.toISOString(), clockOutAt) : null,
    method: "DEVICE_PIN",
    clockOutMethod: null,
    credentialRef: null,
    deviceHash: null,
    ipAddress: "demo",
    geoLat: null,
    geoLng: null,
    status: "MANUAL_OVERRIDE",
    lateMinutes: lateness(c, clockInAt),
    notes: String(body.notes),
  };
  db.logs.push(log);
  audit(db, { companyId: log.companyId, action: "attendance_manual_entry", entity: "attendance_logs", entityId: log.id, diff: { userId: { from: null, to: user.name } } });
  return logView(db, log);
}

// ───────────── founder overview and audit ─────────────

function overview(db: DemoDB) {
  const w = dayWindow(new Date().getTimezoneOffset());
  const live = db.users.filter((u) => u.lastSeenAt && Date.now() - Date.parse(u.lastSeenAt) < 10 * 60_000);
  const companies = db.companies.map((c) => {
    const tasks = rowsOf(db, "activities").filter((r) => r.companyId === c.id && !r.deletedAt);
    return {
      id: c.id, slug: c.slug, name: c.name, nameAr: c.nameAr, color: c.color, operationsPaused: c.operationsPaused, pausedReason: c.pausedReason,
      pipelineValue: c.stats.pipelineValue, openDeals: c.stats.openDeals, wonValue: c.stats.wonValue, wonDeals: c.stats.wonDeals, activeLeads: c.stats.activeLeads,
      overdueTasks: tasks.filter((r) => inBucket(r, "overdue", w)).length,
      activePrCampaigns: rowsOf(db, "pr-campaigns").filter((r) => r.companyId === c.id && r.status === "ACTIVE" && !r.deletedAt).length,
      coverageItems: rowsOf(db, "pr-coverage").filter((r) => r.companyId === c.id && !r.deletedAt).length,
      coverageReach: rowsOf(db, "pr-coverage").filter((r) => r.companyId === c.id && !r.deletedAt).reduce((n, r) => n + Number(r.reach ?? 0), 0),
      members: db.memberships.filter((m) => m.companyId === c.id).length,
      liveUsers: live.filter((u) => db.memberships.some((m) => m.userId === u.id && m.companyId === c.id)).length,
    };
  });
  const soon = Date.now() + 30 * 86_400_000;
  const alerts: { level: "critical" | "warning" | "info"; message: string; href?: string }[] = [];
  for (const k of rowsOf(db, "contracts").filter((r) => !r.deletedAt && r.status === "ACTIVE" && [r.endDate, r.renewalDate].some((d) => d && Date.parse(String(d)) < soon))) {
    const c = db.companies.find((x) => x.id === k.companyId)!;
    const d = String(k.endDate ?? k.renewalDate);
    alerts.push({ level: Date.parse(d) < Date.now() ? "critical" : "warning", message: `${String(k.type).toLowerCase()} contract "${k.title}" (${c.name}) ${Date.parse(d) < Date.now() ? "has passed its end date" : "renews/ends"} ${d.slice(0, 10)}`, href: `/c/${c.slug}/contracts` });
  }
  for (const c of companies) {
    if (c.operationsPaused) alerts.push({ level: "warning", message: `${c.name} operations are paused${c.pausedReason ? ` — ${c.pausedReason}` : ""}` });
    if (c.overdueTasks > 0) alerts.push({ level: c.overdueTasks > 5 ? "critical" : "info", message: `${c.name}: ${c.overdueTasks} overdue task(s)`, href: `/c/${c.slug}/tasks?bucket=overdue` });
  }
  return {
    totals: {
      pipelineValue: companies.reduce((a, c) => a + c.pipelineValue, 0),
      wonValue: companies.reduce((a, c) => a + c.wonValue, 0),
      activeLeads: companies.reduce((a, c) => a + c.activeLeads, 0),
      overdueTasks: companies.reduce((a, c) => a + c.overdueTasks, 0),
      liveUsers: live.length,
      suspendedUsers: 0,
      frozenRecords: Object.values(db.records).flat().filter((r) => r.frozen && !r.deletedAt).length,
      failedLogins24h: 0,
    },
    companies,
    liveUsers: live.map((u) => {
      const m = db.memberships.find((x) => x.userId === u.id);
      return { id: u.id, name: u.name, email: u.email, systemRole: u.systemRole, lastSeenAt: u.lastSeenAt!, currentRoute: u.currentRoute, companyName: m ? db.companies.find((c) => c.id === m.companyId)!.name : null };
    }),
    alerts,
    recentAudit: db.audit.slice(0, 15).map((a) => ({ id: a.id, action: a.action, entity: a.entity, createdAt: a.createdAt, actor: a.actorId ? { name: userName(db, a.actorId) ?? "—" } : null, company: a.companyId ? { name: db.companies.find((c) => c.id === a.companyId)?.name ?? "—" } : null })),
  };
}
function auditList(db: DemoDB, q: Q, companyId?: string) {
  const entity = q.get("entity")?.toLowerCase();
  const action = q.get("action")?.toLowerCase();
  const cid = companyId ?? q.get("companyId");
  const rows = db.audit.filter((a) => (!entity || a.entity.toLowerCase().includes(entity)) && (!action || a.action.toLowerCase().includes(action)) && (!cid || a.companyId === cid));
  const page = Math.max(1, Number(q.get("page") ?? 1) || 1);
  return {
    rows: rows.slice((page - 1) * 50, page * 50).map((a) => {
      const u = db.users.find((x) => x.id === a.actorId);
      return { ...a, actor: u ? { name: u.name, email: u.email } : null, company: a.companyId ? { name: db.companies.find((c) => c.id === a.companyId)?.name ?? "—" } : null };
    }),
    total: rows.length,
    page,
  };
}

// ───────────── router ─────────────

type Handler = (db: DemoDB, m: RegExpMatchArray, q: Q, body: Body) => unknown;
const ROUTES: [string, RegExp, Handler][] = [
  ["GET", /^\/api\/me\/tasks$/, (db, _m, q) => myTasks(db, q)],
  ["POST", /^\/api\/presence$/, () => ({ ok: true })],
  ["POST", /^\/api\/auth\/logout$/, () => ({ ok: true })],
  // founder
  ["GET", /^\/api\/founder\/overview$/, (db) => overview(db)],
  ["POST", /^\/api\/founder\/companies\/([^/]+)\/pause$/, (db, m, _q, b) => {
    const c = company(db, m[1]);
    const before = { operationsPaused: c.operationsPaused, pausedReason: c.pausedReason };
    c.operationsPaused = !!b.paused;
    c.pausedReason = b.paused ? (String(b.reason ?? "") || null) : null;
    audit(db, { companyId: c.id, action: b.paused ? "pause" : "resume", entity: "companies", entityId: c.id, diff: diffOf(before, { operationsPaused: c.operationsPaused, pausedReason: c.pausedReason }) });
    return { ok: true };
  }],
  ["GET", /^\/api\/founder\/audit$/, (db, _m, q) => auditList(db, q)],
  ["GET", /^\/api\/founder\/attendance$/, (db, _m, q) => founderMonitor(db, q)],
  ["POST", /^\/api\/founder\/attendance$/, (db, _m, _q, b) => manualEntry(db, b)],
  ["GET", /^\/api\/founder\/attendance\/logs$/, (db, _m, q) => founderLogs(db, q)],
  ["PATCH", /^\/api\/founder\/attendance\/logs\/([^/]+)$/, (db, m, _q, b) => overrideLog(db, m[1], b)],
  ["GET", /^\/api\/founder\/attendance\/export$/, (db, _m, q) => founderCsv(db, q)],
  ["GET", /^\/api\/founder\/attendance\/devices$/, (db) => founderDevices(db)],
  // global attendance
  ["GET", /^\/api\/attendance$/, (db) => myAttendance(db, null)],
  ["POST", /^\/api\/attendance\/clock$/, (db, _m, _q, b) => clock(db, b, null)],
  ["POST", /^\/api\/(?:attendance|c\/[^/]+\/attendance)\/webauthn\/register$/, (db, _m, _q, b) => {
    if (!b.response) return registrationOptions(db);
    const resp = b.response as { id?: string; response?: { transports?: string[] } };
    if (!resp.id) throw bad("Fingerprint enrolment could not be verified");
    const row = { id: nextId(db, "cr"), userId: db.meId, credentialId: resp.id, deviceName: String(b.deviceName ?? "This device").slice(0, 80), transports: resp.response?.transports ?? ["internal"], createdAt: nowIso(), lastUsedAt: null };
    db.credentials.push(row);
    audit(db, { companyId: null, action: "attendance_enroll", entity: "attendance_credentials", entityId: row.id, diff: { deviceName: { from: null, to: row.deviceName } } });
    return { id: row.id, deviceName: row.deviceName, createdAt: row.createdAt, lastUsedAt: null };
  }],
  ["POST", /^\/api\/(?:attendance|c\/[^/]+\/attendance)\/webauthn\/authenticate$/, (db) => authenticationOptions(db)],
  ["DELETE", /^\/api\/(?:attendance|c\/[^/]+\/attendance)\/credentials\/([^/]+)$/, (db, m) => {
    const i = db.credentials.findIndex((c) => c.id === m[1] && c.userId === db.meId);
    if (i < 0) throw notFound();
    const [gone] = db.credentials.splice(i, 1);
    audit(db, { companyId: null, action: "attendance_unenroll", entity: "attendance_credentials", entityId: gone.id, diff: { deviceName: { from: gone.deviceName, to: null } } });
    return { ok: true };
  }],
  // company attendance
  ["GET", /^\/api\/c\/([^/]+)\/attendance$/, (db, m) => myAttendance(db, company(db, m[1]))],
  ["POST", /^\/api\/c\/([^/]+)\/attendance\/clock$/, (db, m, _q, b) => clock(db, b, company(db, m[1]))],
  ["GET", /^\/api\/c\/([^/]+)\/attendance\/board$/, (db, m, q) => dailyBoard(db, company(db, m[1]), q)],
  ["GET", /^\/api\/c\/([^/]+)\/attendance\/export$/, (db, m, q) => companyCsv(db, company(db, m[1]), q)],
  ["PUT", /^\/api\/c\/([^/]+)\/attendance\/rules$/, (db, m, _q, b) => {
    const c = company(db, m[1]);
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(b.workStartTime))) throw bad("Validation failed: workStartTime Use HH:MM (24-hour)");
    if (b.allowedGeoRadiusM && (b.officeLat == null || b.officeLng == null)) throw bad("Set the office location to use a geofence");
    const before = rulesOf(c);
    Object.assign(c, { workStartTime: String(b.workStartTime), graceMinutes: Number(b.graceMinutes ?? 0), requireBiometric: !!b.requireBiometric, allowedGeoRadiusM: b.allowedGeoRadiusM == null ? null : Number(b.allowedGeoRadiusM), officeLat: b.officeLat == null ? null : Number(b.officeLat), officeLng: b.officeLng == null ? null : Number(b.officeLng) });
    audit(db, { companyId: c.id, action: "attendance_rules", entity: "companies", entityId: c.id, diff: diffOf(before, rulesOf(c)) });
    return rulesOf(c);
  }],
  // company workspace
  ["GET", /^\/api\/c\/([^/]+)\/tasks$/, (db, m, q) => companyTasks(db, company(db, m[1]), q)],
  ["GET", /^\/api\/c\/([^/]+)\/members$/, (db, m) => members(db, company(db, m[1]))],
  ["GET", /^\/api\/c\/([^/]+)\/contacts$/, (db, m) => {
    const c = company(db, m[1]);
    const rows = rowsOf(db, "contacts").filter((r) => r.companyId === c.id && !r.deletedAt);
    return { rows, total: rows.length, page: 1, pageSize: rows.length };
  }],
  ["GET", /^\/api\/c\/([^/]+)\/board$/, () => ({ pipelines: [], pipeline: null, stages: [], deals: [] })],
  ["GET", /^\/api\/c\/([^/]+)\/audit$/, (db, m, q) => auditList(db, q, company(db, m[1]).id)],
  ["GET", /^\/api\/c\/([^/]+)\/export\/([^/]+)$/, (db, m) => {
    const c = company(db, m[1]);
    const def = RESOURCES[m[2]];
    if (!def) throw notFound();
    const rows = rowsOf(db, def.key).filter((r) => r.companyId === c.id && !r.deletedAt);
    const fields = def.fields.filter((f) => !f.hidden);
    const labels = labelsFor(db, def.key, rows);
    const out: DemoResponse = { status: 200, text: csv(fields.map((f) => f.name), rows.map((r) => fields.map((f) => (f.type === "user" || f.type === "ref" ? (labels[f.name]?.[String(r[f.name])] ?? r[f.name]) : r[f.name])))), contentType: "text/csv; charset=utf-8", filename: `${c.slug}-${def.key}.csv` };
    audit(db, { companyId: c.id, action: "export", entity: def.key, entityId: null, diff: { rows: { from: null, to: rows.length } } });
    return out;
  }],
  ["POST", /^\/api\/c\/([^/]+)\/contracts\/([^/]+)\/terminate$/, (db, m, _q, b) => {
    const c = company(db, m[1]);
    const row = findRow(db, "contracts", c.id, m[2]);
    if (!String(b.reason ?? "").trim()) throw bad("Validation failed: reason Required");
    const before = { ...row };
    const when = b.effectiveDate ? String(b.effectiveDate) : todayYmd();
    Object.assign(row, { status: "TERMINATED", terminatedAt: new Date(when).toISOString(), terminationReason: String(b.reason), endDate: row.endDate && String(row.endDate) < when ? row.endDate : when, renewalDate: null, updatedAt: nowIso() });
    audit(db, { companyId: c.id, action: "terminate", entity: "contracts", entityId: row.id, diff: diffOf(before, row) });
    return row;
  }],
  ["POST", /^\/api\/c\/([^/]+)\/contracts\/([^/]+)\/renew$/, (db, m, _q, b) => {
    const c = company(db, m[1]);
    const row = findRow(db, "contracts", c.id, m[2]);
    if (!b.newEndDate) throw bad("Validation failed: newEndDate Required");
    const before = { ...row };
    Object.assign(row, { status: "ACTIVE", endDate: String(b.newEndDate), renewalDate: b.newRenewalDate ? String(b.newRenewalDate) : null, updatedAt: nowIso() });
    audit(db, { companyId: c.id, action: "renew", entity: "contracts", entityId: row.id, diff: diffOf(before, row) });
    return row;
  }],
  ["GET", /^\/api\/c\/([^/]+)\/r\/([^/]+)$/, (db, m, q) => listResource(db, company(db, m[1]), m[2], q)],
  ["POST", /^\/api\/c\/([^/]+)\/r\/([^/]+)$/, (db, m, _q, b) => createResource(db, company(db, m[1]), m[2], b)],
  ["GET", /^\/api\/c\/([^/]+)\/r\/([^/]+)\/([^/]+)$/, (db, m) => {
    const row = findRow(db, m[2], company(db, m[1]).id, m[3]);
    return { row, labels: labelsFor(db, m[2], [row]) };
  }],
  ["PATCH", /^\/api\/c\/([^/]+)\/r\/([^/]+)\/([^/]+)$/, (db, m, _q, b) => patchResource(db, company(db, m[1]), m[2], m[3], b)],
  ["DELETE", /^\/api\/c\/([^/]+)\/r\/([^/]+)\/([^/]+)$/, (db, m) => {
    const c = company(db, m[1]);
    const row = findRow(db, m[2], c.id, m[3]);
    row.deletedAt = nowIso();
    audit(db, { companyId: c.id, action: "delete", entity: m[2], entityId: row.id, diff: null });
    return { ok: true };
  }],
  ["POST", /^\/api\/c\/([^/]+)\/r\/([^/]+)\/([^/]+)\/restore$/, (db, m) => {
    const c = company(db, m[1]);
    const row = rowsOf(db, m[2]).find((r) => r.id === m[3] && r.companyId === c.id);
    if (!row) throw notFound();
    row.deletedAt = null;
    audit(db, { companyId: c.id, action: "restore", entity: m[2], entityId: row.id, diff: null });
    return { ok: true };
  }],
  ["POST", /^\/api\/c\/([^/]+)\/r\/([^/]+)\/([^/]+)\/freeze$/, (db, m, _q, b) => {
    const c = company(db, m[1]);
    const row = findRow(db, m[2], c.id, m[3]);
    row.frozen = !!b.frozen;
    audit(db, { companyId: c.id, action: b.frozen ? "freeze" : "unfreeze", entity: m[2], entityId: row.id, diff: null });
    return { ok: true };
  }],
  ["POST", /^\/api\/c\/([^/]+)\/r\/([^/]+)\/([^/]+)\/approve$/, (db, m, _q, b) => {
    const c = company(db, m[1]);
    const row = findRow(db, m[2], c.id, m[3]);
    const before = { ...row };
    if (b.status !== "APPROVED" && b.status !== "REJECTED") throw bad("Validation failed: status");
    row.approvalStatus = b.status;
    audit(db, { companyId: c.id, action: String(b.status).toLowerCase(), entity: m[2], entityId: row.id, diff: diffOf(before, row) });
    return row;
  }],
];

/** Answer one API request from the demo database (persisting any change). */
export function handleDemo(method: string, url: URL, body: unknown): DemoResponse {
  const db = loadDemo();
  for (const [verb, re, fn] of ROUTES) {
    if (verb !== method) continue;
    const m = url.pathname.match(re);
    if (!m) continue;
    try {
      const out = fn(db, m, url.searchParams, (body ?? {}) as Body);
      if (method !== "GET" || url.pathname.endsWith("/export") || /\/export\//.test(url.pathname)) saveDemo(db);
      if (out && typeof out === "object" && "status" in out && ("text" in out || "json" in out)) return out as DemoResponse;
      return { status: 200, json: out ?? { ok: true } };
    } catch (e) {
      if (e instanceof DemoError) return { status: e.status, json: { error: e.message } };
      return { status: 500, json: { error: e instanceof Error ? e.message : "Demo error" } };
    }
  }
  return { status: 404, json: { error: "This action is not part of the static preview. Use the full app on Vercel for it." } };
}
