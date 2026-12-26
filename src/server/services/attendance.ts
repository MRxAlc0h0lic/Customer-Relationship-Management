import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { AttendanceLog, Company } from "@prisma/client";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransportFuture,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { db, type Tx } from "../db";
import { audit } from "../audit";
import { badRequest, forbidden, locked, notFound } from "../errors";
import { companyCtx, type Actor, type CompanyCtx } from "../context";
import { APP_TIME_ZONE } from "@/lib/format";

/*
 * Attendance: one global system for all six companies. Biometric (WebAuthn platform authenticator)
 * or verified-device clock-in / clock-out.
 *
 * Rules
 *  - A person has ONE set of enrolled fingerprints and ONE attendance record across all companies:
 *    at most one open shift at a time, whichever workspace it was started from. Clocking in again
 *    requires clocking out first (serialised with a per-user transaction-scoped advisory lock, so
 *    double taps or two tabs in two companies cannot create two shifts).
 *  - A shift may carry an optional company tag (the workspace the person is working from). The
 *    tagged company's rules apply: workStartTime + graceMinutes decide LATE, requireBiometric refuses
 *    the DEVICE_PIN fallback, and a geofence needs a location inside allowedGeoRadiusM. Clock-out
 *    uses the rules of the shift being closed. An untagged shift has no lateness rule.
 *  - Clock-out closes the open shift and stores the duration in minutes.
 *  - Clocking in under a company is refused while operations there are paused for the person;
 *    clocking out is always allowed so nobody is stuck on an open shift.
 *  - Enrolment, removal, clock-in, clock-out, rule changes, exports and founder overrides are audited.
 */

export const METHODS = ["PASSKEY_BIOMETRIC", "DEVICE_PIN"] as const;
export type Method = (typeof METHODS)[number];
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const RP_NAME = "Control Tower CRM";

// ───────────── Time helpers (business time zone) ─────────────

const partsFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Local business date (YYYY-MM-DD) and minutes after local midnight. */
export function localParts(d: Date): { ymd: string; minutes: number } {
  const p = Object.fromEntries(partsFmt.formatToParts(d).map((x) => [x.type, x.value]));
  return { ymd: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}
export const todayYmd = () => localParts(new Date()).ymd;
const asDate = (ymd: string) => new Date(`${ymd}T00:00:00.000Z`);
const ymdOf = (d: Date) => d.toISOString().slice(0, 10);
const YMD = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

function startMinutes(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** Minutes late (0 when within the grace period). */
export function lateness(clockIn: Date, workStartTime: string, graceMinutes: number) {
  const { minutes } = localParts(clockIn);
  const late = minutes - startMinutes(workStartTime);
  return late > graceMinutes ? late : 0;
}

const durationOf = (from: Date, to: Date) => Math.max(0, Math.round((to.getTime() - from.getTime()) / 60000));

function distanceM(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371000;
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// ───────────── Access helpers ─────────────

export const isCompanyAdmin = (ctx: CompanyCtx) => ctx.role === "FOUNDER_ADMIN" || ctx.role === "COMPANY_ADMIN";

function assertCanClock(ctx: CompanyCtx) {
  if (ctx.paused && ctx.role !== "FOUNDER_ADMIN") throw locked(`Operations are paused for you in ${ctx.company.name}`);
}

/** Companies the actor may tag a shift with: every company for founders, else active memberships. */
async function taggableCompanies(actor: Actor) {
  const all = await db.company.findMany({ orderBy: { createdAt: "asc" } });
  if (actor.isFounder) return all.map((c) => ({ company: c, paused: false }));
  return all.flatMap((c) => {
    const m = actor.memberships.find((x) => x.companyId === c.id && !x.isSuspended);
    return m ? [{ company: c, paused: c.operationsPaused || m.pausedOperations }] : [];
  });
}

function assertFounder(actor: Actor) {
  if (!actor.isFounder) throw forbidden("Founder access required");
}

/** WebAuthn relying party from the request origin (already checked to match the host). */
export function relyingParty(origin: string | null) {
  if (!origin) throw badRequest("Missing Origin header");
  const url = new URL(origin);
  return { origin: url.origin, rpID: url.hostname };
}

// ───────────── Challenges ─────────────

/** "app" = the phone app's signed clock (attendance-app.ts). */
type ChallengePurpose = "register" | "authenticate" | "app";
/** Credentials made by the phone app (a device key, not a WebAuthn passkey). */
export const APP_TRANSPORT = "app";

export async function storeChallenge(userId: string, purpose: ChallengePurpose, challenge: string) {
  await db.attendanceChallenge.deleteMany({ where: { OR: [{ userId, purpose }, { expiresAt: { lt: new Date() } }] } });
  await db.attendanceChallenge.create({ data: { userId, purpose, challenge, expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS) } });
}

/** Single use: the challenge is deleted whether or not verification succeeds. */
export async function takeChallenge(userId: string, purpose: ChallengePurpose) {
  const row = await db.attendanceChallenge.findFirst({ where: { userId, purpose }, orderBy: { createdAt: "desc" } });
  if (row) await db.attendanceChallenge.deleteMany({ where: { userId, purpose } });
  if (!row || row.expiresAt < new Date()) throw badRequest("The verification request expired. Try again.");
  return row.challenge;
}

// ───────────── Enrolment (WebAuthn registration) ─────────────

export async function listCredentials(userId: string) {
  const rows = await db.attendanceCredential.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
  // kind "app" = the phone app's device key (cannot be used by the browser fingerprint flow).
  return rows.map((c) => ({ id: c.id, kind: c.transports.includes(APP_TRANSPORT) ? ("app" as const) : ("passkey" as const), deviceName: c.deviceName, createdAt: c.createdAt, lastUsedAt: c.lastUsedAt }));
}

export async function registrationOptions(actor: Actor, origin: string | null) {
  const { rpID } = relyingParty(origin);
  const existing = await db.attendanceCredential.findMany({ where: { userId: actor.id }, select: { credentialId: true, transports: true } });
  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID,
    userName: actor.email,
    userDisplayName: actor.name,
    userID: new TextEncoder().encode(actor.id),
    attestationType: "none",
    excludeCredentials: existing.map((c) => ({ id: c.credentialId, transports: c.transports as AuthenticatorTransportFuture[] })),
    authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "preferred", userVerification: "required" },
  });
  await storeChallenge(actor.id, "register", options.challenge);
  return options;
}

const enrolSchema = z.object({
  deviceName: z.string().trim().min(1).max(80),
  response: z.custom<RegistrationResponseJSON>((v) => !!v && typeof v === "object" && "id" in (v as object) && "response" in (v as object)),
});

/** Enrolment is per person, not per company: one fingerprint works in every workspace. */
export async function verifyRegistration(actor: Actor, origin: string | null, input: unknown, fromCompanyId: string | null = null) {
  const { rpID, origin: expectedOrigin } = relyingParty(origin);
  const data = enrolSchema.parse(input);
  const expectedChallenge = await takeChallenge(actor.id, "register");
  let result;
  try {
    result = await verifyRegistrationResponse({ response: data.response, expectedChallenge, expectedOrigin, expectedRPID: rpID, requireUserVerification: true });
  } catch (e) {
    throw badRequest(`Fingerprint enrolment failed: ${e instanceof Error ? e.message : "invalid response"}`);
  }
  if (!result.verified || !result.registrationInfo) throw badRequest("Fingerprint enrolment could not be verified");
  const { credential } = result.registrationInfo;
  return db.$transaction(async (tx) => {
    const row = await tx.attendanceCredential.create({
      data: {
        userId: actor.id,
        credentialId: credential.id,
        publicKey: new Uint8Array(credential.publicKey),
        counter: BigInt(credential.counter),
        transports: credential.transports ?? [],
        deviceName: data.deviceName,
      },
    });
    await audit(tx, {
      actorId: actor.id,
      companyId: fromCompanyId,
      action: "attendance_enroll",
      entity: "attendance_credentials",
      entityId: row.id,
      after: { deviceName: row.deviceName, transports: row.transports, deviceType: result.registrationInfo!.credentialDeviceType },
      ip: actor.ip,
    });
    return { id: row.id, deviceName: row.deviceName, createdAt: row.createdAt, lastUsedAt: null };
  });
}

export async function removeCredential(actor: Actor, id: string, fromCompanyId: string | null = null) {
  await db.$transaction(async (tx) => {
    const before = await tx.attendanceCredential.findFirst({ where: { id, userId: actor.id } });
    if (!before) throw notFound();
    await tx.attendanceCredential.delete({ where: { id } });
    await audit(tx, { actorId: actor.id, companyId: fromCompanyId, action: "attendance_unenroll", entity: "attendance_credentials", entityId: id, before: { deviceName: before.deviceName }, ip: actor.ip });
  });
  return { ok: true };
}

// ───────────── Clock in / out ─────────────

export async function authenticationOptions(actor: Actor, origin: string | null) {
  const { rpID } = relyingParty(origin);
  const creds = await db.attendanceCredential.findMany({ where: { userId: actor.id, NOT: { transports: { has: APP_TRANSPORT } } }, select: { credentialId: true, transports: true } });
  if (!creds.length) throw badRequest("Enroll a fingerprint on this device first");
  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: "required",
    allowCredentials: creds.map((c) => ({ id: c.credentialId, transports: c.transports as AuthenticatorTransportFuture[] })),
  });
  await storeChallenge(actor.id, "authenticate", options.challenge);
  return options;
}

const geoSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  /** Reported accuracy radius in metres (browser / phone). */
  accuracy: z.number().min(0).max(100_000).optional(),
  /** Android reports locations from mock-location apps. */
  mocked: z.boolean().optional(),
});
export type Geo = z.infer<typeof geoSchema>;

const clockSchema = z.object({
  action: z.enum(["in", "out"]),
  method: z.enum(METHODS),
  response: z.custom<AuthenticationResponseJSON>((v) => !!v && typeof v === "object" && "id" in (v as object)).optional(),
  deviceId: z.string().trim().min(8).max(200).optional(),
  geo: geoSchema.nullable().optional(),
  notes: z.string().trim().max(500).optional(),
  /** Workspace tag for a clock-in: company id or slug, null for none, omitted for the current workspace. */
  company: z.string().trim().min(1).max(80).nullable().optional(),
});

interface RequestMeta {
  origin: string | null;
  userAgent: string | null;
}

/** Verifies the WebAuthn assertion; returns the credential row id used. */
async function verifyPasskey(actor: Actor, origin: string | null, response: AuthenticationResponseJSON | undefined) {
  if (!response) throw badRequest("Fingerprint verification is missing");
  const { rpID, origin: expectedOrigin } = relyingParty(origin);
  const expectedChallenge = await takeChallenge(actor.id, "authenticate");
  const cred = await db.attendanceCredential.findFirst({ where: { credentialId: response.id, userId: actor.id } });
  if (!cred || cred.transports.includes(APP_TRANSPORT)) throw forbidden("This fingerprint is not enrolled for your account");
  let result;
  try {
    result = await verifyAuthenticationResponse({
      response,
      expectedChallenge,
      expectedOrigin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: { id: cred.credentialId, publicKey: new Uint8Array(cred.publicKey), counter: Number(cred.counter), transports: cred.transports as AuthenticatorTransportFuture[] },
    });
  } catch (e) {
    throw forbidden(`Fingerprint verification failed: ${e instanceof Error ? e.message : "invalid response"}`);
  }
  if (!result.verified) throw forbidden("Fingerprint verification failed");
  await db.attendanceCredential.update({ where: { id: cred.id }, data: { counter: BigInt(result.authenticationInfo.newCounter), lastUsedAt: new Date() } });
  return cred.id;
}

/** One lock per person (not per company): serialises every clock-in / clock-out / manual entry. */
async function lockUser(tx: Tx, userId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`attendance:${userId}`}))`;
}

/** Fingerprint-only rule of the company a shift is tagged with. */
function enforceMethod(c: Company | null, method: Method, deviceId: string | undefined) {
  if (method === "DEVICE_PIN") {
    if (c?.requireBiometric) throw forbidden(`${c.name} requires fingerprint verification`);
    if (!deviceId) throw badRequest("Device verification is missing");
  }
}

type Fence = { name: string; lat: number; lng: number; radius: number };
const fenceOf = (c: Company): Fence | null =>
  c.allowedGeoRadiusM && c.officeLat != null && c.officeLng != null ? { name: c.name, lat: c.officeLat, lng: c.officeLng, radius: c.allowedGeoRadiusM } : null;

/** Every configured office fence (used by untagged shifts and shown by the phone app). */
export async function officeFences(): Promise<Fence[]> {
  const rows = await db.company.findMany({ where: { allowedGeoRadiusM: { not: null }, officeLat: { not: null }, officeLng: { not: null } }, orderBy: { createdAt: "asc" } });
  return rows.map(fenceOf).filter((f): f is Fence => !!f);
}

/**
 * Geofence: a tagged shift must be inside its company's fence; an untagged shift must be inside at
 * least one fence whenever any company has one. Mocked or too-imprecise locations never count.
 */
export async function assertGeofence(tag: Company | null, geo: Geo | null | undefined) {
  const fences = tag ? [fenceOf(tag)].filter((f): f is Fence => !!f) : await officeFences();
  if (!fences.length) return;
  const where = tag ? `for ${tag.name}` : "at the office";
  if (!geo) throw badRequest(`Location is required to clock in or out ${where}`);
  // Without an accuracy value a far-off guess could pass as a precise fix.
  if (geo.accuracy == null) throw badRequest("Location accuracy is missing. Update the app or allow precise location.");
  if (geo.mocked) throw forbidden("A simulated (mock) location was detected. Turn off fake-GPS apps and try again.");
  let best: { f: Fence; d: number } | null = null;
  for (const f of fences) {
    const d = distanceM(f.lat, f.lng, geo.lat, geo.lng);
    if (!best || d - f.radius < best.d - best.f.radius) best = { f, d };
  }
  const { f, d } = best!;
  if (d > f.radius) throw forbidden(`You are ${Math.round(d)} m from the ${f.name} office (allowed ${f.radius} m)`);
  if (geo.accuracy != null && geo.accuracy > f.radius) throw forbidden(`Your location is too imprecise (±${Math.round(geo.accuracy)} m). Move near a window or turn on precise location.`);
}

const openShiftOf = (client: Tx, userId: string) =>
  client.attendanceLog.findFirst({ where: { userId, clockOutAt: null }, orderBy: { clockInAt: "desc" }, include: { company: true } });

/**
 * Clock in or out. `current` is the workspace the request came from (null on the global page); it is
 * the default tag for a clock-in unless the body names another company (or null for none).
 */
export async function clock(actor: Actor, input: unknown, meta: RequestMeta, current: CompanyCtx | null = null) {
  const data = clockSchema.parse(input);
  const tag = await resolveTag(actor, data, current);
  enforceMethod(tag, data.method, data.deviceId);
  await assertGeofence(tag, data.geo);
  const credentialRef = data.method === "PASSKEY_BIOMETRIC" ? await verifyPasskey(actor, meta.origin, data.response) : null;
  return recordClock(actor, data, meta, tag, credentialRef);
}

export type ClockData = z.infer<typeof clockSchema>;

/** The company whose rules apply: the requested tag for a clock-in, the open shift's tag for a clock-out. */
export async function resolveTag(actor: Actor, data: Pick<ClockData, "action" | "company">, current: CompanyCtx | null): Promise<Company | null> {
  let tag: Company | null;
  if (data.action === "in") {
    const ctx = data.company === undefined ? current : data.company === null ? null : await companyCtx(actor, data.company);
    if (ctx) assertCanClock(ctx);
    tag = ctx?.company ?? null;
  } else {
    const open = await openShiftOf(db, actor.id);
    if (!open) throw badRequest("You are not clocked in");
    tag = open.company; // closing a shift follows the rules of the company it was started under
  }
  return tag;
}

/** Writes the clock-in / clock-out once every check (method, geofence, signature) has passed. */
export async function recordClock(actor: Actor, data: ClockData, meta: { userAgent: string | null }, tag: Company | null, credentialRef: string | null) {
  const deviceHash = data.deviceId ? createHash("sha256").update(`${data.deviceId}|${meta.userAgent ?? ""}`).digest("hex").slice(0, 32) : null;
  const now = new Date();

  return db.$transaction(async (tx) => {
    await lockUser(tx, actor.id);
    if (data.action === "in") {
      const open = await openShiftOf(tx, actor.id);
      if (open) {
        const where = open.company ? ` at ${open.company.name}` : "";
        throw badRequest(`You are already clocked in${where} since ${fmtLocal(open.clockInAt)}. Clock out first.`);
      }
      const late = tag ? lateness(now, tag.workStartTime, tag.graceMinutes) : 0;
      const row = await tx.attendanceLog.create({
        data: {
          companyId: tag?.id ?? null,
          userId: actor.id,
          date: asDate(localParts(now).ymd),
          clockInAt: now,
          method: data.method,
          credentialRef,
          deviceHash,
          ipAddress: actor.ip ?? null,
          userAgent: meta.userAgent?.slice(0, 300) ?? null,
          geoLat: data.geo?.lat ?? null,
          geoLng: data.geo?.lng ?? null,
          status: late ? "LATE" : "ON_TIME",
          lateMinutes: late,
          notes: data.notes || null,
        },
        include: LOG_INCLUDE,
      });
      await audit(tx, { actorId: actor.id, companyId: row.companyId, action: "clock_in", entity: "attendance_logs", entityId: row.id, after: pickLog(row), ip: actor.ip });
      return { log: logView(row) };
    }
    // Close every open shift (normally exactly one; older data from per-company attendance may hold more).
    const opens = await tx.attendanceLog.findMany({ where: { userId: actor.id, clockOutAt: null }, orderBy: { clockInAt: "desc" } });
    if (!opens.length) throw badRequest("You are not clocked in");
    let latest = null;
    for (const open of opens) {
      const row = await tx.attendanceLog.update({
        where: { id: open.id },
        data: {
          clockOutAt: now,
          durationMinutes: durationOf(open.clockInAt, now),
          clockOutMethod: data.method,
          status: "CHECKED_OUT",
          notes: data.notes ? [open.notes, data.notes].filter(Boolean).join(" · ") : open.notes,
        },
        include: LOG_INCLUDE,
      });
      await audit(tx, { actorId: actor.id, companyId: row.companyId, action: "clock_out", entity: "attendance_logs", entityId: row.id, before: pickLog(open), after: pickLog(row), ip: actor.ip });
      latest ??= row;
    }
    return { log: logView(latest!) };
  });
}

function pickLog(l: AttendanceLog) {
  return {
    userId: l.userId,
    companyId: l.companyId,
    date: ymdOf(l.date),
    clockInAt: l.clockInAt,
    clockOutAt: l.clockOutAt,
    durationMinutes: l.durationMinutes,
    method: l.method,
    clockOutMethod: l.clockOutMethod,
    status: l.status,
    lateMinutes: l.lateMinutes,
    ipAddress: l.ipAddress,
    geoLat: l.geoLat,
    geoLng: l.geoLng,
    notes: l.notes,
  };
}

// ───────────── Reads ─────────────

const LOG_INCLUDE = {
  user: { select: { name: true, nameAr: true, email: true } },
  company: { select: { id: true, slug: true, name: true, color: true } },
} as const;
type LogRow = AttendanceLog & {
  user?: { name: string; nameAr: string | null; email: string };
  company?: { id: string; slug: string; name: string; color: string } | null;
};

const logView = (l: LogRow) => ({
  id: l.id,
  userId: l.userId,
  user: l.user ? { name: l.user.name, nameAr: l.user.nameAr, email: l.user.email } : undefined,
  company: l.company ? { id: l.company.id, slug: l.company.slug, name: l.company.name, color: l.company.color } : null,
  date: ymdOf(l.date),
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
});
export type LogView = ReturnType<typeof logView>;

export function rulesOf(c: Company) {
  return {
    workStartTime: c.workStartTime,
    graceMinutes: c.graceMinutes,
    requireBiometric: c.requireBiometric,
    allowedGeoRadiusM: c.allowedGeoRadiusM,
    officeLat: c.officeLat,
    officeLng: c.officeLng,
  };
}

/**
 * The signed-in person's attendance, the same from every workspace: the one open shift, the last 30
 * days across all companies, enrolled fingerprints, and the companies a clock-in can be tagged with
 * (each with its rules). `current` is the workspace the page was opened from, if any.
 */
export async function myAttendance(actor: Actor, current: CompanyCtx | null = null) {
  const since = asDate(localParts(new Date(Date.now() - 30 * 86400_000)).ymd);
  const [open, history, credentials, companies] = await Promise.all([
    db.attendanceLog.findFirst({ where: { userId: actor.id, clockOutAt: null }, orderBy: { clockInAt: "desc" }, include: LOG_INCLUDE }),
    db.attendanceLog.findMany({ where: { userId: actor.id, date: { gte: since } }, orderBy: { clockInAt: "desc" }, take: 100, include: LOG_INCLUDE }),
    listCredentials(actor.id),
    taggableCompanies(actor),
  ]);
  return {
    open: open ? logView(open) : null,
    history: history.map(logView),
    credentials,
    current: current?.company.slug ?? null,
    companies: companies.map(({ company: c, paused }) => ({ id: c.id, slug: c.slug, name: c.name, color: c.color, paused, rules: rulesOf(c) })),
    today: todayYmd(),
    timeZone: APP_TIME_ZONE,
  };
}

type Member = { id: string; name: string; nameAr: string | null; email: string; role: string; companyIds?: string[] };

async function companyMembers(companyId: string): Promise<Member[]> {
  const rows = await db.userCompanyMembership.findMany({
    where: { companyId, isSuspended: false, user: { deletedAt: null, isSuspended: false } },
    include: { user: { select: { id: true, name: true, nameAr: true, email: true } } },
    orderBy: { user: { name: "asc" } },
  });
  return rows.map((m) => ({ ...m.user, role: m.role }));
}

export type DayStatus = "ON_SHIFT" | "DONE" | "ABSENT";

/** Per-person summary for one day: first clock-in, last clock-out, total minutes, where they worked. */
function summarise(members: Member[], logs: (LogRow & { user: { name: string; nameAr: string | null; email: string } })[]) {
  const byUser = new Map<string, typeof logs>();
  for (const l of logs) byUser.set(l.userId, [...(byUser.get(l.userId) ?? []), l]);
  const people = new Map<string, Member>(members.map((m) => [m.id, m]));
  // Anyone who clocked in without (or after losing) a membership — e.g. a founder — still appears.
  for (const l of logs) if (!people.has(l.userId)) people.set(l.userId, { id: l.userId, name: l.user.name, nameAr: l.user.nameAr, email: l.user.email, role: "—", companyIds: [] });
  return [...people.values()].map((m) => {
    const ls = (byUser.get(m.id) ?? []).sort((a, b) => a.clockInAt.getTime() - b.clockInAt.getTime());
    const first = ls[0];
    const open = ls.find((l) => !l.clockOutAt);
    const status: DayStatus = !first ? "ABSENT" : open ? "ON_SHIFT" : "DONE";
    const where = (open ?? ls[ls.length - 1])?.company ?? null;
    return {
      user: m,
      status,
      late: first ? first.lateMinutes > 0 : false,
      lateMinutes: first?.lateMinutes ?? 0,
      firstIn: first?.clockInAt ?? null,
      lastOut: ls.length && !open ? ls[ls.length - 1].clockOutAt : null,
      totalMinutes: ls.reduce((n, l) => n + (l.durationMinutes ?? (l.clockOutAt ? 0 : durationOf(l.clockInAt, new Date()))), 0),
      method: first?.method ?? null,
      overridden: ls.some((l) => l.status === "MANUAL_OVERRIDE"),
      /** Company of the open shift, else of the last shift of the day. */
      workingAt: where ? { id: where.id, slug: where.slug, name: where.name, color: where.color } : null,
      logs: ls.map(logView),
    };
  });
}

function countsOf(rows: ReturnType<typeof summarise>, memberCount: number) {
  const present = rows.filter((r) => r.status !== "ABSENT").length;
  return {
    members: memberCount,
    present,
    onShift: rows.filter((r) => r.status === "ON_SHIFT").length,
    late: rows.filter((r) => r.late).length,
    absent: rows.filter((r) => r.status === "ABSENT").length,
    biometric: rows.filter((r) => r.method === "PASSKEY_BIOMETRIC").length,
    fallback: rows.filter((r) => r.method === "DEVICE_PIN").length,
  };
}

/** Shifts that belong on a company's board: its members' shifts (wherever tagged) plus any shift tagged with it. */
const boardWhere = (companyId: string, memberIds: string[]) => ({ OR: [{ companyId }, { userId: { in: memberIds } }] });

/** Company-wide board for one day (company admins and founders). Attendance is global, so a member's shift counts wherever it was tagged. */
export async function dailyBoard(ctx: CompanyCtx, ymd?: string) {
  if (!isCompanyAdmin(ctx)) throw forbidden();
  const day = YMD.parse(ymd ?? todayYmd());
  const members = await companyMembers(ctx.company.id);
  const logs = await db.attendanceLog.findMany({ where: { date: asDate(day), ...boardWhere(ctx.company.id, members.map((m) => m.id)) }, include: LOG_INCLUDE });
  const rows = summarise(members, logs);
  return { date: day, rows, counts: countsOf(rows, members.length) };
}

// ───────────── CSV export ─────────────

function fmtLocal(d: Date | null) {
  return d ? fmtLocalDate(d) : "";
}
const fmtLocalDate = (d: Date) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: APP_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);

function csvCell(v: unknown) {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheet formula injection guard
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function exportCsv(ctx: CompanyCtx, from?: string, to?: string) {
  if (!isCompanyAdmin(ctx)) throw forbidden();
  const end = YMD.parse(to ?? todayYmd());
  const start = YMD.parse(from ?? end);
  if (start > end) throw badRequest("The start date is after the end date");
  const members = await companyMembers(ctx.company.id);
  const logs = await db.attendanceLog.findMany({
    where: { date: { gte: asDate(start), lte: asDate(end) }, ...boardWhere(ctx.company.id, members.map((m) => m.id)) },
    include: { user: { select: { name: true, email: true } }, company: { select: { name: true } } },
    orderBy: [{ date: "asc" }, { clockInAt: "asc" }],
    take: 50_000,
  });
  const header = ["date", "employee", "email", "company", "clock_in", "clock_out", "duration_minutes", "method", "clock_out_method", "status", "late_minutes", "ip_address", "geo_lat", "geo_lng", "notes"];
  const lines = logs.map((l) =>
    [ymdOf(l.date), l.user.name, l.user.email, l.company?.name ?? "", fmtLocal(l.clockInAt), fmtLocal(l.clockOutAt), l.durationMinutes ?? "", l.method, l.clockOutMethod ?? "", l.status, l.lateMinutes, l.ipAddress ?? "", l.geoLat ?? "", l.geoLng ?? "", l.notes ?? ""].map(csvCell).join(","),
  );
  await db.auditLog.create({ data: { actorId: ctx.actor.id, companyId: ctx.company.id, action: "export", entity: "attendance_logs", after: { from: start, to: end, rows: logs.length }, ip: ctx.actor.ip ?? null } });
  return { filename: `attendance-${ctx.company.slug}-${start}_${end}.csv`, body: "\uFEFF" + [header.join(","), ...lines].join("\r\n") + "\r\n" };
}

// ───────────── Company rules ─────────────

export const rulesSchema = z.object({
  workStartTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM (24-hour)"),
  graceMinutes: z.coerce.number().int().min(0).max(240),
  requireBiometric: z.boolean(),
  allowedGeoRadiusM: z.coerce.number().int().min(10).max(100_000).nullable(),
  officeLat: z.coerce.number().min(-90).max(90).nullable(),
  officeLng: z.coerce.number().min(-180).max(180).nullable(),
});

export async function updateRules(ctx: CompanyCtx, input: unknown) {
  if (!isCompanyAdmin(ctx)) throw forbidden();
  const data = rulesSchema.parse(input);
  if (data.allowedGeoRadiusM && (data.officeLat == null || data.officeLng == null)) throw badRequest("Set the office location to use a geofence");
  return db.$transaction(async (tx) => {
    const before = rulesOf(ctx.company);
    const after = await tx.company.update({ where: { id: ctx.company.id }, data });
    await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: "attendance_rules", entity: "companies", entityId: ctx.company.id, before, after: rulesOf(after), ip: ctx.actor.ip });
    return rulesOf(after);
  });
}

// ───────────── Founder: cross-company monitor and overrides ─────────────

/**
 * Founder view: one row per person across the whole group (each person appears once, whichever
 * company they work from), plus a per-company breakdown of members and of shifts tagged there.
 */
export async function founderMonitor(actor: Actor, ymd?: string) {
  assertFounder(actor);
  const day = YMD.parse(ymd ?? todayYmd());
  const [companies, users, logs] = await Promise.all([
    db.company.findMany({ orderBy: { createdAt: "asc" } }),
    db.user.findMany({
      where: { deletedAt: null, isSuspended: false, OR: [{ systemRole: "FOUNDER_ADMIN" }, { memberships: { some: { isSuspended: false } } }] },
      select: { id: true, name: true, nameAr: true, email: true, systemRole: true, memberships: { where: { isSuspended: false }, select: { companyId: true, role: true } } },
      orderBy: { name: "asc" },
    }),
    db.attendanceLog.findMany({ where: { date: asDate(day) }, include: LOG_INCLUDE }),
  ]);
  const people: Member[] = users.map((u) => ({
    id: u.id,
    name: u.name,
    nameAr: u.nameAr,
    email: u.email,
    role: u.systemRole === "FOUNDER_ADMIN" ? "FOUNDER_ADMIN" : (u.memberships[0]?.role ?? "—"),
    companyIds: u.systemRole === "FOUNDER_ADMIN" ? companies.map((c) => c.id) : u.memberships.map((m) => m.companyId),
  }));
  const rows = summarise(people, logs);
  const nonFounders = rows.filter((r) => r.user.role !== "FOUNDER_ADMIN");
  const byCompany = companies.map((c) => {
    // Founders belong to every company, so they are left out of per-company member counts.
    const memberRows = nonFounders.filter((r) => r.user.companyIds?.includes(c.id));
    const tagged = logs.filter((l) => l.companyId === c.id);
    return {
      company: { id: c.id, slug: c.slug, name: c.name, color: c.color, rules: rulesOf(c) },
      counts: countsOf(memberRows, memberRows.length),
      /** Shifts tagged with this company today, and how many of them are still open. */
      shiftsHere: tagged.length,
      workingHereNow: tagged.filter((l) => !l.clockOutAt).length,
    };
  });
  return {
    date: day,
    totals: countsOf(rows, rows.length),
    people: rows,
    companies: byCompany,
    tags: companies.map((c) => ({ id: c.id, slug: c.slug, name: c.name, color: c.color })),
    timeZone: APP_TIME_ZONE,
  };
}

const isoOrNull = z.union([z.string().datetime({ offset: true }), z.null()]);
const overrideSchema = z.object({
  clockInAt: z.string().datetime({ offset: true }).optional(),
  clockOutAt: isoOrNull.optional(),
  notes: z.string().trim().max(500).optional(),
});

export async function overrideLog(actor: Actor, id: string, input: unknown) {
  assertFounder(actor);
  const data = overrideSchema.parse(input);
  return db.$transaction(async (tx) => {
    const before = await tx.attendanceLog.findUnique({ where: { id }, include: { company: true } });
    if (!before) throw notFound();
    await lockUser(tx, before.userId);
    const clockInAt = data.clockInAt ? new Date(data.clockInAt) : before.clockInAt;
    const clockOutAt = data.clockOutAt === undefined ? before.clockOutAt : data.clockOutAt ? new Date(data.clockOutAt) : null;
    if (clockOutAt && clockOutAt < clockInAt) throw badRequest("Clock-out must be after clock-in");
    if (!clockOutAt && before.clockOutAt) {
      const otherOpen = await tx.attendanceLog.findFirst({ where: { userId: before.userId, clockOutAt: null, id: { not: id } } });
      if (otherOpen) throw badRequest("This person already has an open shift (attendance is shared across all companies)");
    }
    const after = await tx.attendanceLog.update({
      where: { id },
      data: {
        clockInAt,
        clockOutAt,
        date: asDate(localParts(clockInAt).ymd),
        durationMinutes: clockOutAt ? durationOf(clockInAt, clockOutAt) : null,
        lateMinutes: before.company ? lateness(clockInAt, before.company.workStartTime, before.company.graceMinutes) : 0,
        status: "MANUAL_OVERRIDE",
        notes: data.notes !== undefined ? data.notes || null : before.notes,
      },
      include: LOG_INCLUDE,
    });
    await audit(tx, { actorId: actor.id, companyId: before.companyId, action: "attendance_override", entity: "attendance_logs", entityId: id, before: pickLog(before), after: pickLog(after), ip: actor.ip });
    return logView(after);
  });
}

const manualSchema = z.object({
  /** Optional workspace tag; null / omitted = not tied to a company. */
  companyId: z.string().min(1).nullable().optional(),
  userId: z.string().min(1),
  clockInAt: z.string().datetime({ offset: true }),
  clockOutAt: isoOrNull.optional(),
  notes: z.string().trim().min(1, "Give a reason for the manual entry").max(500),
});

/** Founder adds a shift for someone who could not clock in (e.g. a broken device). */
export async function manualEntry(actor: Actor, input: unknown) {
  assertFounder(actor);
  const data = manualSchema.parse(input);
  const clockInAt = new Date(data.clockInAt);
  const clockOutAt = data.clockOutAt ? new Date(data.clockOutAt) : null;
  if (clockOutAt && clockOutAt < clockInAt) throw badRequest("Clock-out must be after clock-in");
  return db.$transaction(async (tx) => {
    const person = await tx.user.findFirst({ where: { id: data.userId, deletedAt: null }, select: { id: true, systemRole: true } });
    if (!person) throw notFound("Person not found");
    let company: Company | null = null;
    if (data.companyId) {
      company = await tx.company.findUnique({ where: { id: data.companyId } });
      if (!company) throw notFound("Company not found");
      if (person.systemRole !== "FOUNDER_ADMIN") {
        const member = await tx.userCompanyMembership.findFirst({ where: { companyId: company.id, userId: person.id } });
        if (!member) throw badRequest("That person is not a member of this company");
      }
    }
    await lockUser(tx, person.id);
    if (!clockOutAt) {
      const open = await tx.attendanceLog.findFirst({ where: { userId: person.id, clockOutAt: null } });
      if (open) throw badRequest("This person already has an open shift (attendance is shared across all companies)");
    }
    const row = await tx.attendanceLog.create({
      data: {
        companyId: company?.id ?? null,
        userId: person.id,
        date: asDate(localParts(clockInAt).ymd),
        clockInAt,
        clockOutAt,
        durationMinutes: clockOutAt ? durationOf(clockInAt, clockOutAt) : null,
        method: "DEVICE_PIN",
        status: "MANUAL_OVERRIDE",
        lateMinutes: company ? lateness(clockInAt, company.workStartTime, company.graceMinutes) : 0,
        ipAddress: actor.ip ?? null,
        notes: data.notes,
      },
      include: LOG_INCLUDE,
    });
    await audit(tx, { actorId: actor.id, companyId: row.companyId, action: "attendance_manual_entry", entity: "attendance_logs", entityId: row.id, after: pickLog(row), ip: actor.ip });
    return logView(row);
  });
}

// ───────────── Founder: group-wide shift log, export and fingerprint review ─────────────

const SHIFT_FILTERS = ["OPEN", "ON_TIME", "LATE", "CHECKED_OUT", "MANUAL_OVERRIDE"] as const;
const logQuerySchema = z.object({
  from: YMD.optional(),
  to: YMD.optional(),
  /** Company id, or "none" for untagged shifts. */
  company: z.string().trim().min(1).max(60).optional(),
  /** Employee name / Arabic name / email contains. */
  q: z.string().trim().max(100).optional(),
  status: z.enum(SHIFT_FILTERS).optional(),
  method: z.enum(METHODS).optional(),
});
export type FounderLogQuery = z.infer<typeof logQuerySchema>;
const MAX_LOG_DAYS = 366;
const MAX_LOG_ROWS = 2000;

function logFilter(input: unknown) {
  const raw = Object.fromEntries(Object.entries((input ?? {}) as Record<string, unknown>).filter(([, v]) => v !== "" && v != null));
  const q = logQuerySchema.parse(raw);
  const to = q.to ?? todayYmd();
  const from = q.from ?? to;
  if (from > to) throw badRequest("The start date is after the end date");
  if ((asDate(to).getTime() - asDate(from).getTime()) / 86400_000 > MAX_LOG_DAYS) throw badRequest(`Choose a range of at most ${MAX_LOG_DAYS} days`);
  const and: Record<string, unknown>[] = [{ date: { gte: asDate(from), lte: asDate(to) } }];
  if (q.company === "none") and.push({ companyId: null });
  else if (q.company) and.push({ companyId: q.company });
  if (q.q) and.push({ user: { OR: [{ name: { contains: q.q, mode: "insensitive" } }, { nameAr: { contains: q.q, mode: "insensitive" } }, { email: { contains: q.q, mode: "insensitive" } }] } });
  if (q.status === "OPEN") and.push({ clockOutAt: null });
  else if (q.status === "LATE") and.push({ lateMinutes: { gt: 0 } });
  else if (q.status) and.push({ status: q.status });
  if (q.method) and.push({ method: q.method });
  return { query: q, from, to, where: { AND: and } };
}

/** Name of the enrolled device behind each fingerprint shift (or a short device-hash for the fallback). */
async function deviceLabels(logs: AttendanceLog[]) {
  const ids = [...new Set(logs.map((l) => l.credentialRef).filter((x): x is string => !!x))];
  const creds = ids.length ? await db.attendanceCredential.findMany({ where: { id: { in: ids } }, select: { id: true, deviceName: true } }) : [];
  const names = new Map(creds.map((c) => [c.id, c.deviceName]));
  return (l: AttendanceLog) => (l.credentialRef ? (names.get(l.credentialRef) ?? "removed fingerprint") : l.deviceHash ? `device ${l.deviceHash.slice(0, 8)}` : null);
}

/**
 * Every shift in the group for a date range, filtered by company, employee, status and verification
 * method — the founders' single place to review attendance without opening each workspace.
 */
export async function founderLogs(actor: Actor, input: unknown) {
  assertFounder(actor);
  const { query, from, to, where } = logFilter(input);
  const [rows, total] = await Promise.all([
    db.attendanceLog.findMany({ where, include: LOG_INCLUDE, orderBy: [{ date: "desc" }, { clockInAt: "desc" }], take: MAX_LOG_ROWS }),
    db.attendanceLog.count({ where }),
  ]);
  const device = await deviceLabels(rows);
  const now = new Date();
  return {
    from,
    to,
    query,
    total,
    truncated: total > rows.length,
    rows: rows.map((l) => ({ ...logView(l), device: device(l) })),
    summary: {
      shifts: total,
      people: new Set(rows.map((l) => l.userId)).size,
      minutes: rows.reduce((n, l) => n + (l.durationMinutes ?? (l.clockOutAt ? 0 : durationOf(l.clockInAt, now))), 0),
      open: rows.filter((l) => !l.clockOutAt).length,
      late: rows.filter((l) => l.lateMinutes > 0).length,
      biometric: rows.filter((l) => l.method === "PASSKEY_BIOMETRIC").length,
      fallback: rows.filter((l) => l.method === "DEVICE_PIN").length,
      overridden: rows.filter((l) => l.status === "MANUAL_OVERRIDE").length,
    },
  };
}

/** CSV of the same filtered shift log across all companies (audited as an export). */
export async function founderLogsCsv(actor: Actor, input: unknown) {
  assertFounder(actor);
  const { query, from, to, where } = logFilter(input);
  const logs = await db.attendanceLog.findMany({
    where,
    include: { user: { select: { name: true, email: true } }, company: { select: { name: true } } },
    orderBy: [{ date: "asc" }, { clockInAt: "asc" }],
    take: 50_000,
  });
  const device = await deviceLabels(logs);
  const header = ["date", "employee", "email", "company", "clock_in", "clock_out", "duration_minutes", "method", "device", "clock_out_method", "status", "late_minutes", "ip_address", "geo_lat", "geo_lng", "notes"];
  const lines = logs.map((l) =>
    [ymdOf(l.date), l.user.name, l.user.email, l.company?.name ?? "", fmtLocal(l.clockInAt), fmtLocal(l.clockOutAt), l.durationMinutes ?? "", l.method, device(l) ?? "", l.clockOutMethod ?? "", l.status, l.lateMinutes, l.ipAddress ?? "", l.geoLat ?? "", l.geoLng ?? "", l.notes ?? ""].map(csvCell).join(","),
  );
  await db.auditLog.create({ data: { actorId: actor.id, companyId: query.company && query.company !== "none" ? query.company : null, action: "export", entity: "attendance_logs", after: { scope: "all-companies", from, to, filters: query, rows: logs.length }, ip: actor.ip ?? null } });
  return { filename: `attendance-all-companies-${from}_${to}.csv`, body: "\uFEFF" + [header.join(","), ...lines].join("\r\n") + "\r\n" };
}

/** Everyone in the group with their enrolled fingerprints (devices), for founder review. */
export async function founderDevices(actor: Actor) {
  assertFounder(actor);
  const since = new Date(Date.now() - 30 * 86400_000);
  const [users, creds, uses] = await Promise.all([
    db.user.findMany({
      where: { deletedAt: null, isSuspended: false, OR: [{ systemRole: "FOUNDER_ADMIN" }, { memberships: { some: { isSuspended: false } } }] },
      select: { id: true, name: true, nameAr: true, email: true, systemRole: true, memberships: { where: { isSuspended: false }, select: { company: { select: { id: true, slug: true, name: true, color: true } } } } },
      orderBy: { name: "asc" },
    }),
    db.attendanceCredential.findMany({ orderBy: { createdAt: "asc" } }),
    db.attendanceLog.groupBy({ by: ["credentialRef"], where: { credentialRef: { not: null }, clockInAt: { gte: since } }, _count: true }),
  ]);
  const used = new Map(uses.map((u) => [u.credentialRef!, u._count]));
  const byUser = new Map<string, typeof creds>();
  for (const c of creds) byUser.set(c.userId, [...(byUser.get(c.userId) ?? []), c]);
  const people = users.map((u) => ({
    user: { id: u.id, name: u.name, nameAr: u.nameAr, email: u.email, isFounder: u.systemRole === "FOUNDER_ADMIN" },
    companies: u.systemRole === "FOUNDER_ADMIN" ? [] : u.memberships.map((m) => m.company),
    devices: (byUser.get(u.id) ?? []).map((c) => ({ id: c.id, deviceName: c.deviceName, createdAt: c.createdAt, lastUsedAt: c.lastUsedAt, transports: c.transports, uses30d: used.get(c.id) ?? 0 })),
  }));
  return {
    people,
    counts: { people: people.length, enrolled: people.filter((p) => p.devices.length).length, devices: creds.length },
  };
}
