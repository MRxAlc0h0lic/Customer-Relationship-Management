// Synthetic, deterministic demo data for the static GitHub Pages preview (STATIC_EXPORT=true).
// Nothing here comes from a real database: names are invented, e-mail addresses use the reserved
// demo.example domain, and every figure is generated from a fixed seed. Dates are generated relative
// to the visitor's "today" so the live attendance board always has a current day to show.
import { COMPANY_KINDS, COMPANY_META, type CompanyKind } from "@/lib/companies";
import type { EffectiveRole, Role } from "@/lib/rbac";
import { APP_TIME_ZONE } from "@/lib/format";

export const DEMO_VERSION = 3;

export type Row = Record<string, unknown> & { id: string; companyId: string };

export interface DemoCompany {
  id: string;
  kind: CompanyKind;
  slug: string;
  name: string;
  nameAr: string;
  legalName: string;
  color: string;
  tagline: string;
  targetSegment: string;
  foundedYear: number | null;
  scaleTier: string;
  lifecycleStatus: string;
  scope: string;
  scopeAr: string;
  launchDate: string | null;
  operationsPaused: boolean;
  pausedReason: string | null;
  workStartTime: string;
  graceMinutes: number;
  requireBiometric: boolean;
  allowedGeoRadiusM: number | null;
  officeLat: number | null;
  officeLng: number | null;
  /** Headline CRM figures shown on the launcher and dashboards (the preview has no deal records). */
  stats: { pipelineValue: number; openDeals: number; wonValue: number; wonDeals: number; contacts: number; activeLeads: number; byStage: { stage: string; value: number; count: number }[] };
}

export interface DemoUser {
  id: string;
  name: string;
  nameAr: string;
  email: string;
  systemRole: "FOUNDER_ADMIN" | "USER";
  lastSeenAt: string | null;
  currentRoute: string | null;
}

export interface DemoMembership {
  userId: string;
  companyId: string;
  role: Role;
}

export interface DemoLog {
  id: string;
  companyId: string | null;
  userId: string;
  date: string;
  clockInAt: string;
  clockOutAt: string | null;
  durationMinutes: number | null;
  method: "PASSKEY_BIOMETRIC" | "DEVICE_PIN";
  clockOutMethod: "PASSKEY_BIOMETRIC" | "DEVICE_PIN" | null;
  credentialRef: string | null;
  deviceHash: string | null;
  ipAddress: string | null;
  geoLat: number | null;
  geoLng: number | null;
  status: "ON_TIME" | "LATE" | "CHECKED_OUT" | "MANUAL_OVERRIDE";
  lateMinutes: number;
  notes: string | null;
}

export interface DemoCredential {
  id: string;
  userId: string;
  credentialId: string;
  deviceName: string;
  transports: string[];
  createdAt: string;
  lastUsedAt: string | null;
}

export interface DemoAudit {
  id: string;
  actorId: string | null;
  companyId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  createdAt: string;
  ip: string | null;
  diff: Record<string, { from: unknown; to: unknown }> | null;
}

export interface DemoDB {
  version: number;
  /** Business date the data was generated for; a new day regenerates it. */
  day: string;
  meId: string;
  companies: DemoCompany[];
  users: DemoUser[];
  memberships: DemoMembership[];
  /** Resource rows keyed by resource key (activities, contracts, pr-*, contacts …). */
  records: Record<string, Row[]>;
  logs: DemoLog[];
  credentials: DemoCredential[];
  audit: DemoAudit[];
  seq: number;
}

// ───────────── helpers ─────────────

/** mulberry32: small, fast, deterministic PRNG. */
function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const partsFmt = new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** Local business date (YYYY-MM-DD) and minutes after local midnight, in the app time zone. */
export function localParts(d: Date) {
  const p = Object.fromEntries(partsFmt.formatToParts(d).map((x) => [x.type, x.value]));
  return { ymd: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

/** The instant at `minutes` after local midnight of business date `ymd` (app time zone). */
export function atLocal(ymd: string, minutes: number) {
  // Start from UTC midnight and correct by the zone offset observed at that instant.
  const guess = new Date(`${ymd}T00:00:00.000Z`).getTime() + minutes * 60_000;
  const seen = localParts(new Date(guess));
  const seenMinutes = (Date.parse(`${seen.ymd}T00:00:00Z`) - Date.parse(`${ymd}T00:00:00Z`)) / 60_000 + seen.minutes;
  return new Date(guess - (seenMinutes - minutes) * 60_000);
}

const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const weekday = (ymd: string) => new Date(`${ymd}T12:00:00Z`).getUTCDay(); // 5 = Friday, 6 = Saturday

const FIRST: [string, string][] = [
  ["Omar", "عمر"], ["Mariam", "مريم"], ["Karim", "كريم"], ["Nour", "نور"], ["Ahmed", "أحمد"], ["Salma", "سلمى"],
  ["Youssef", "يوسف"], ["Hana", "هنا"], ["Mostafa", "مصطفى"], ["Laila", "ليلى"], ["Tarek", "طارق"], ["Farida", "فريدة"],
  ["Hassan", "حسن"], ["Dina", "دينا"], ["Amr", "عمرو"], ["Rana", "رنا"], ["Khaled", "خالد"], ["Yasmin", "ياسمين"],
  ["Mahmoud", "محمود"], ["Aya", "آية"], ["Ziad", "زياد"], ["Habiba", "حبيبة"], ["Adham", "أدهم"], ["Malak", "ملك"],
  ["Seif", "سيف"], ["Jana", "جنى"], ["Hazem", "حازم"], ["Reem", "ريم"], ["Bassel", "باسل"], ["Nada", "ندى"],
];
const LAST: [string, string][] = [
  ["Hassan", "حسن"], ["Fathy", "فتحي"], ["Saeed", "سعيد"], ["Ibrahim", "إبراهيم"], ["Adel", "عادل"], ["Nabil", "نبيل"],
  ["Samir", "سمير"], ["Fouad", "فؤاد"], ["Kamal", "كمال"], ["Ragab", "رجب"], ["Shawky", "شوقي"], ["Zaki", "زكي"],
];
const ROLE_PLAN: Role[] = ["COMPANY_ADMIN", "LEADER", "SALES", "SALES", "ORGANIZER", "VIEWER"];
const DEVICES = ["iPhone · Safari", "Android · Chrome", "Windows · Edge", "Mac · Chrome", "iPad · Safari", "Windows · Chrome"];
const STAGES = ["Qualification", "Proposal", "Negotiation", "Verbal yes"];

const CONTRACT_PARTIES: Record<string, string[]> = {
  EMPLOYEE: ["Employment — Senior trainer", "Employment — Account manager", "Employment — Designer"],
  PARTNER: ["Venue partnership", "Content partnership", "Referral partnership"],
  VENDOR: ["Catering services", "AV & sound equipment", "Printing & merchandise"],
  SPONSOR: ["Gold sponsorship", "Media sponsorship"],
};
const OUTLETS = ["Al-Ahram", "Enterprise", "Wamda", "Egypt Today", "Masrawy", "Daily News Egypt", "Youm7", "Ahram Online"];
const BEATS = ["Business", "Tech & startups", "Education", "Lifestyle", "Events"];
const TASKS: [string, string][] = [
  ["Call back the HR director", "CALL"], ["Send revised proposal", "EMAIL"], ["Prepare kickoff deck", "TASK"], ["Site visit at the client office", "VISIT"],
  ["Follow up on the signed quote", "FOLLOW_UP"], ["Weekly pipeline review", "MEETING"], ["Confirm venue booking", "TASK"], ["Check in with the sponsor", "CHECK_IN"],
  ["Collect testimonials", "TASK"], ["Draft press release", "TASK"], ["Renewal reminder to the partner", "EMAIL"], ["Plan the social calendar", "TASK"],
  ["Onboard the new trainer", "MEETING"], ["Invoice follow-up", "FOLLOW_UP"],
];

/** A fresh demo database for the business date `today` (generated in the visitor's browser). */
export function generateDemo(now = new Date()): DemoDB {
  const r = prng(20261224);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const between = (a: number, b: number) => Math.floor(a + r() * (b - a + 1));
  const today = localParts(now).ymd;
  let seq = 0;
  const id = (p: string) => `${p}_${(++seq).toString(36).padStart(4, "0")}`;

  // Companies
  const companies: DemoCompany[] = COMPANY_KINDS.map((kind, i) => {
    const m = COMPANY_META[kind];
    const pipeline = [1_850_000, 420_000, 960_000, 1_240_000, 2_600_000, 310_000][i];
    const byStage = STAGES.map((stage, s) => ({ stage, value: Math.round((pipeline * [0.35, 0.3, 0.22, 0.13][s]) / 1000) * 1000, count: between(2, 9) }));
    return {
      id: `co_${m.slug}`,
      kind,
      slug: m.slug,
      name: m.name,
      nameAr: m.nameAr,
      legalName: m.legalName,
      color: m.color,
      tagline: m.tagline,
      targetSegment: m.targetSegment,
      foundedYear: m.foundedYear,
      scaleTier: m.scaleTier,
      lifecycleStatus: m.lifecycleStatus,
      scope: m.scope,
      scopeAr: m.scopeAr,
      launchDate: m.lifecycleStatus === "PRE_LAUNCH" ? addDays(today, 60) : null,
      operationsPaused: false,
      pausedReason: null,
      workStartTime: i === 0 ? "08:30" : i === 4 ? "09:30" : "09:00",
      graceMinutes: i === 2 ? 10 : 15,
      requireBiometric: i === 0,
      allowedGeoRadiusM: null,
      officeLat: null,
      officeLng: null,
      stats: {
        pipelineValue: pipeline,
        openDeals: byStage.reduce((n, s) => n + s.count, 0),
        wonValue: Math.round(pipeline * (0.4 + r() * 0.5)),
        wonDeals: between(4, 22),
        contacts: [12_480, 860, 1_320, 2_150, 3_900, 640][i],
        activeLeads: between(18, 140),
        byStage,
      },
    };
  });

  // People: two founders, five or six members per company, one person in three companies.
  const users: DemoUser[] = [
    { id: "u_founder", name: "Youssif Ahmed", nameAr: "يوسف أحمد", email: "youssif@demo.example", systemRole: "FOUNDER_ADMIN", lastSeenAt: now.toISOString(), currentRoute: "/control-tower" },
    { id: "u_cofounder", name: "Dr. Yomna Youssef", nameAr: "دكتورة يمني يوسف", email: "yomna@demo.example", systemRole: "FOUNDER_ADMIN", lastSeenAt: new Date(now.getTime() - 4 * 60_000).toISOString(), currentRoute: "/control-tower/attendance" },
  ];
  const memberships: DemoMembership[] = [];
  let n = 0;
  for (const c of companies) {
    const size = c.kind === "PLAN_B" ? 6 : 5;
    for (let k = 0; k < size; k++) {
      const [fe, fa] = FIRST[n % FIRST.length];
      const [le, la] = LAST[(n * 7 + 3) % LAST.length];
      n++;
      const role = ROLE_PLAN[k];
      const u: DemoUser = {
        id: `u_${c.slug}_${k}`,
        name: `${fe} ${le}`,
        nameAr: `${fa} ${la}`,
        email: `${role.toLowerCase().replace("company_", "")}.${c.slug}@demo.example`,
        systemRole: "USER",
        lastSeenAt: r() < 0.35 ? new Date(now.getTime() - between(0, 9) * 60_000).toISOString() : null,
        currentRoute: null,
      };
      if (u.lastSeenAt) u.currentRoute = `/c/${c.slug}${pick(["", "/tasks", "/attendance", "/pr"])}`;
      users.push(u);
      memberships.push({ userId: u.id, companyId: c.id, role });
    }
  }
  const sara: DemoUser = { id: "u_multi", name: "Sara Abdelrahman", nameAr: "سارة عبد الرحمن", email: "sara.multi@demo.example", systemRole: "USER", lastSeenAt: null, currentRoute: null };
  users.push(sara);
  for (const [slug, role] of [["vibes", "COMPANY_ADMIN"], ["pixel-studio", "SALES"], ["plan-b", "VIEWER"]] as [string, Role][]) memberships.push({ userId: sara.id, companyId: `co_${slug}`, role });

  const membersOf = (cid: string) => memberships.filter((m) => m.companyId === cid).map((m) => m.userId);
  const iso = (d: Date) => d.toISOString();
  const stamp = (daysAgo: number) => iso(new Date(now.getTime() - daysAgo * 86_400_000));

  // Records
  const records: Record<string, Row[]> = {};
  const add = (key: string, row: Row) => (records[key] ??= []).push(row);
  const base = (cid: string, createdBy: string, daysAgo: number) => ({ companyId: cid, createdById: createdBy, createdAt: stamp(daysAgo), updatedAt: stamp(Math.max(0, daysAgo - 1)), deletedAt: null, frozen: false });

  for (const c of companies) {
    const team = membersOf(c.id);
    const admin = team[0];
    // Contacts (for linked-record pickers)
    for (let k = 0; k < 6; k++) {
      const [fe] = FIRST[(k * 5 + c.slug.length) % FIRST.length];
      const [le] = LAST[(k * 3 + 1) % LAST.length];
      add("contacts", { id: id("ct"), ...base(c.id, admin, 40 - k), firstName: fe, lastName: le, organization: pick(["Vodafone Egypt", "CIB", "Orange", "Talaat Moustafa", "Fawry", "Swvl", "Edita", "Juhayna"]), email: `${fe.toLowerCase()}.${le.toLowerCase()}@client.demo.example` });
    }
    // Tasks: overdue, today, upcoming, completed — some assigned to the founder so "My tasks" has work.
    TASKS.forEach(([subject, type], k) => {
      const bucket = k % 4;
      const due = bucket === 0 ? new Date(now.getTime() - between(1, 5) * 86_400_000) : bucket === 1 ? atLocal(today, between(16, 21) * 60) : new Date(now.getTime() + between(1, 12) * 86_400_000);
      const assignee = k % 5 === 0 ? "u_founder" : k % 7 === 0 ? null : team[k % team.length];
      const done = bucket === 3 && k % 2 === 1;
      add("activities", {
        id: id("ac"),
        ...base(c.id, k % 5 === 0 ? "u_founder" : admin, 10 + k),
        subject,
        type,
        status: done ? "DONE" : "OPEN",
        priority: pick(["LOW", "MEDIUM", "MEDIUM", "HIGH", "URGENT"]),
        dueAt: iso(due),
        body: k % 3 === 0 ? "Agreed on the call — keep the tone friendly and confirm the date in writing." : null,
        contactId: k % 4 === 1 ? records.contacts.filter((x) => x.companyId === c.id)[k % 6].id : null,
        dealId: null,
        leadId: null,
        eventId: null,
        contractId: null,
        assigneeId: assignee,
        completedAt: done ? stamp(between(0, 3)) : null,
      });
    });
    // Contracts
    (["EMPLOYEE", "PARTNER", "VENDOR", "SPONSOR", "EMPLOYEE"] as const).forEach((type, k) => {
      const start = addDays(today, -between(60, 400));
      const end = k === 1 ? addDays(today, between(5, 25)) : addDays(today, between(60, 300));
      const status = k === 4 ? "DRAFT" : k === 3 && c.kind === "LEAD_ORG" ? "EXPIRED" : "ACTIVE";
      add("contracts", {
        id: id("cn"),
        ...base(c.id, "u_founder", 90 - k),
        title: pick(CONTRACT_PARTIES[type]),
        type,
        partyName: type === "EMPLOYEE" ? users.find((u) => u.id === team[(k + 1) % team.length])!.name : pick(["Nile Venues", "Cairo Catering Co.", "Delta Print", "MediaHub Egypt", "Sahel Events", "Pyramid AV"]),
        userId: type === "EMPLOYEE" ? team[(k + 1) % team.length] : null,
        contactId: null,
        startDate: start,
        endDate: end,
        renewalDate: addDays(end, -14),
        terms: "Standard group terms: 30-day notice, monthly invoicing, confidentiality and non-solicitation apply.",
        value: between(12, 480) * 1000,
        currency: "EGP",
        status,
        documentUrl: null,
        terminatedAt: null,
        terminationReason: null,
      });
    });
    // PR
    const camps: Row[] = [];
    ["Brand relaunch", "Founders' story", "Season opening"].forEach((name, k) => {
      const row: Row = { id: id("pc"), ...base(c.id, admin, 50 - k * 9), name: `${c.name} — ${name}`, objective: "Earn tier-1 coverage and grow qualified inbound interest.", status: ["ACTIVE", "COMPLETED", "DRAFT"][k], approvalStatus: ["APPROVED", "APPROVED", "PENDING"][k], startDate: addDays(today, -40 + k * 20), endDate: addDays(today, 20 + k * 20), budget: between(20, 150) * 1000, pressKitUrl: null, ownerId: team[k % team.length] };
      camps.push(row);
      add("pr-campaigns", row);
    });
    const media: Row[] = [];
    for (let k = 0; k < 5; k++) {
      const [fe] = FIRST[(k * 7 + 2) % FIRST.length];
      const [le] = LAST[(k * 5 + 2) % LAST.length];
      const row: Row = { id: id("pm"), ...base(c.id, admin, 60 - k), name: `${fe} ${le}`, outlet: OUTLETS[(k + c.slug.length) % OUTLETS.length], beat: pick(BEATS), email: `${fe.toLowerCase()}@press.demo.example`, phone: null, tier: (k % 3) + 1, contactId: null };
      media.push(row);
      add("pr-media", row);
    }
    for (let k = 0; k < 4; k++) add("pr-pitches", { id: id("pp"), ...base(c.id, admin, 30 - k), subject: ["Exclusive: behind the scenes", "Data story: what clients ask for", "Interview with the founders", "Event preview"][k], campaignId: camps[k % 2].id, mediaContactId: media[k].id, body: null, status: ["SENT", "ACCEPTED", "FOLLOWED_UP", "DRAFT"][k], approvalStatus: k === 3 ? "PENDING" : "APPROVED", sentAt: k === 3 ? null : stamp(20 - k * 3), ownerId: admin });
    for (let k = 0; k < 5; k++) add("pr-coverage", { id: id("pv"), ...base(c.id, admin, 25 - k * 4), headline: [`${c.name} expands its programs`, `How ${c.name} works with corporates`, `${c.name} in numbers`, `Meet the team behind ${c.name}`, `${c.name} announces a new season`][k], outlet: media[k].outlet, campaignId: camps[k % 2].id, mediaContactId: media[k].id, url: null, publishedAt: addDays(today, -(25 - k * 4)), reach: between(8, 420) * 1000, sentiment: k === 2 ? "NEUTRAL" : "POSITIVE", adValue: between(10, 120) * 1000 });
    ["Press kit 2026", "Founders' photo pack", "Season announcement"].forEach((title, k) => add("pr-assets", { id: id("pa"), ...base(c.id, admin, 45 - k), title, type: ["PRESS_KIT", "PHOTO", "PRESS_RELEASE"][k], url: `https://example.com/${c.slug}/press/${k + 1}`, campaignId: camps[k % camps.length].id }));
  }

  // Attendance: fingerprints for most people, three weeks of shifts, today's live state.
  const credentials: DemoCredential[] = [];
  const people = users;
  for (const u of people) {
    const count = u.systemRole === "FOUNDER_ADMIN" ? 1 : r() < 0.72 ? (r() < 0.25 ? 2 : 1) : 0;
    for (let k = 0; k < count; k++) credentials.push({ id: id("cr"), userId: u.id, credentialId: `demo-${u.id}-${k}`, deviceName: pick(DEVICES), transports: ["internal"], createdAt: stamp(between(20, 60)), lastUsedAt: null });
  }
  const logs: DemoLog[] = [];
  const homes = (uid: string) => memberships.filter((m) => m.userId === uid).map((m) => m.companyId);
  const nowMin = localParts(now).minutes;
  for (let back = 21; back >= 0; back--) {
    const day = addDays(today, -back);
    const wd = weekday(day);
    if (wd === 5 || wd === 6) continue; // Friday / Saturday weekend
    for (const u of people) {
      const founder = u.systemRole === "FOUNDER_ADMIN";
      if (r() > (founder ? 0.7 : 0.86)) continue; // absent
      const home = homes(u.id);
      const companyId = founder ? (r() < 0.5 ? null : pick(companies).id) : home.length > 1 ? pick(home) : home[0];
      const company = companies.find((c) => c.id === companyId) ?? null;
      const startMin = company ? Number(company.workStartTime.slice(0, 2)) * 60 + Number(company.workStartTime.slice(3)) : 9 * 60;
      const inMin = startMin - 25 + between(0, 70) + (r() < 0.12 ? between(20, 75) : 0);
      if (back === 0 && inMin > nowMin) continue; // not in yet today
      const creds = credentials.filter((c) => c.userId === u.id);
      const method: DemoLog["method"] = creds.length && !(r() < 0.15) ? "PASSKEY_BIOMETRIC" : company?.requireBiometric && creds.length ? "PASSKEY_BIOMETRIC" : "DEVICE_PIN";
      const cred = method === "PASSKEY_BIOMETRIC" ? pick(creds) : null;
      const clockIn = atLocal(day, inMin);
      const late = company ? Math.max(0, inMin - startMin) : 0;
      const isLate = company && late > company.graceMinutes ? late : 0;
      const workMin = between(6 * 60 + 30, 9 * 60 + 30);
      const outMin = inMin + workMin;
      const open = back === 0 && outMin > nowMin;
      const clockOut = open ? null : atLocal(day, Math.min(outMin, 23 * 60 + 50));
      if (cred) cred.lastUsedAt = iso(clockIn);
      logs.push({
        id: id("al"),
        companyId,
        userId: u.id,
        date: day,
        clockInAt: iso(clockIn),
        clockOutAt: clockOut ? iso(clockOut) : null,
        durationMinutes: clockOut ? Math.round((clockOut.getTime() - clockIn.getTime()) / 60_000) : null,
        method: cred ? "PASSKEY_BIOMETRIC" : "DEVICE_PIN",
        clockOutMethod: clockOut ? (cred ? "PASSKEY_BIOMETRIC" : "DEVICE_PIN") : null,
        credentialRef: cred?.id ?? null,
        deviceHash: cred ? null : `${u.id.replace(/[^a-z0-9]/g, "")}a1b2c3d4e5f6`.slice(-32),
        ipAddress: `41.33.${between(1, 254)}.${between(1, 254)}`,
        geoLat: null,
        geoLng: null,
        status: clockOut ? "CHECKED_OUT" : isLate ? "LATE" : "ON_TIME",
        lateMinutes: isLate,
        notes: null,
      });
    }
  }
  // One founder adjustment so the "Adjusted" state is visible.
  const adjustable = logs.find((l) => l.date === addDays(today, -1) && l.clockOutAt);
  if (adjustable) {
    adjustable.status = "MANUAL_OVERRIDE";
    adjustable.notes = "Forgot to clock out — corrected by the founder";
  }

  // Audit trail
  const audit: DemoAudit[] = [];
  const pushAudit = (a: Omit<DemoAudit, "id">) => audit.push({ id: id("au"), ...a });
  for (const l of logs.filter((x) => x.date >= addDays(today, -2))) {
    pushAudit({ actorId: l.userId, companyId: l.companyId, action: "clock_in", entity: "attendance_logs", entityId: l.id, createdAt: l.clockInAt, ip: l.ipAddress, diff: { status: { from: null, to: l.lateMinutes ? "LATE" : "ON_TIME" }, method: { from: null, to: l.method } } });
    if (l.clockOutAt) pushAudit({ actorId: l.userId, companyId: l.companyId, action: "clock_out", entity: "attendance_logs", entityId: l.id, createdAt: l.clockOutAt, ip: l.ipAddress, diff: { clockOutAt: { from: null, to: l.clockOutAt }, durationMinutes: { from: null, to: l.durationMinutes } } });
  }
  for (const c of credentials.slice(0, 12)) pushAudit({ actorId: c.userId, companyId: null, action: "attendance_enroll", entity: "attendance_credentials", entityId: c.id, createdAt: c.createdAt, ip: null, diff: { deviceName: { from: null, to: c.deviceName } } });
  if (adjustable) pushAudit({ actorId: "u_cofounder", companyId: adjustable.companyId, action: "attendance_override", entity: "attendance_logs", entityId: adjustable.id, createdAt: stamp(0.6), ip: null, diff: { status: { from: "CHECKED_OUT", to: "MANUAL_OVERRIDE" } } });
  for (const row of (records.contracts ?? []).slice(0, 6)) pushAudit({ actorId: "u_founder", companyId: row.companyId, action: "update", entity: "contracts", entityId: row.id, createdAt: stamp(between(1, 9)), ip: null, diff: { status: { from: "DRAFT", to: row.status } } });
  audit.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return { version: DEMO_VERSION, day: today, meId: "u_founder", companies, users, memberships, records, logs, credentials, audit, seq };
}

export function roleIn(db: DemoDB, userId: string, companyId: string): EffectiveRole | null {
  const u = db.users.find((x) => x.id === userId);
  if (u?.systemRole === "FOUNDER_ADMIN") return "FOUNDER_ADMIN";
  return db.memberships.find((m) => m.userId === userId && m.companyId === companyId)?.role ?? null;
}
