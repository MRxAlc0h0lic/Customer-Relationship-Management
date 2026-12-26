import "server-only";
import { createPublicKey, randomBytes, verify } from "node:crypto";
import { z } from "zod";
import { db } from "../db";
import { audit } from "../audit";
import { badRequest, forbidden } from "../errors";
import type { Actor } from "../context";
import { clockMessage } from "@/lib/attendance-message";
import { APP_TRANSPORT, assertGeofence, recordClock, resolveTag, storeChallenge, takeChallenge } from "./attendance";

/*
 * Attendance from the phone app. The app keeps a P-256 private key in the phone's secure storage,
 * readable only after the phone's own fingerprint / face unlock. Each clock action signs a one-time
 * server challenge together with the location it reports; the server verifies the signature with the
 * enrolled public key, then applies the same geofence and shift rules as the web.
 */

const B64U = /^[A-Za-z0-9_-]+$/;
const fromB64u = (s: string) => new Uint8Array(Buffer.from(s, "base64url"));

/** Imports a raw uncompressed P-256 point (0x04 || x || y); throws 400 when it is not a valid key. */
function publicKeyFromPoint(point: Uint8Array) {
  if (point.length !== 65 || point[0] !== 4) throw badRequest("Invalid device key");
  try {
    return createPublicKey({
      key: { kty: "EC", crv: "P-256", x: Buffer.from(point.subarray(1, 33)).toString("base64url"), y: Buffer.from(point.subarray(33)).toString("base64url") },
      format: "jwk",
    });
  } catch {
    throw badRequest("Invalid device key");
  }
}

const enrolSchema = z.object({
  credentialId: z.string().min(16).max(200).regex(B64U),
  publicKey: z.string().min(80).max(100).regex(B64U),
  deviceName: z.string().trim().min(1).max(80),
});

export async function appEnrol(actor: Actor, input: unknown) {
  const data = enrolSchema.parse(input);
  const point = fromB64u(data.publicKey);
  publicKeyFromPoint(point);
  return db.$transaction(async (tx) => {
    if (await tx.attendanceCredential.findUnique({ where: { credentialId: data.credentialId } })) throw badRequest("This device is already enrolled");
    // One phone per account: a new phone replaces the previous one (the old phone stops working, so
    // the owner notices if someone else enrolled with their password).
    const previous = await tx.attendanceCredential.findMany({ where: { userId: actor.id, transports: { has: APP_TRANSPORT } } });
    for (const p of previous) {
      await tx.attendanceCredential.delete({ where: { id: p.id } });
      await audit(tx, { actorId: actor.id, companyId: null, action: "attendance_unenroll", entity: "attendance_credentials", entityId: p.id, before: { deviceName: p.deviceName, transports: p.transports }, after: { reason: "replaced by a new phone" }, ip: actor.ip });
    }
    const row = await tx.attendanceCredential.create({
      data: { userId: actor.id, credentialId: data.credentialId, publicKey: point, transports: [APP_TRANSPORT], deviceName: data.deviceName },
    });
    await audit(tx, { actorId: actor.id, companyId: null, action: "attendance_enroll", entity: "attendance_credentials", entityId: row.id, after: { deviceName: row.deviceName, transports: row.transports }, ip: actor.ip });
    return { id: row.id, deviceName: row.deviceName };
  });
}

export async function appChallenge(actor: Actor) {
  const challenge = randomBytes(32).toString("base64url");
  await storeChallenge(actor.id, "app", challenge);
  return { challenge };
}

const clockSchema = z.object({
  action: z.enum(["in", "out"]),
  credentialId: z.string().min(16).max(200),
  signature: z.string().min(80).max(100).regex(B64U),
  geo: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    accuracy: z.number().min(0).max(100_000),
    mocked: z.boolean(),
  }),
  company: z.string().trim().min(1).max(80).nullable().optional(),
});

export async function appClock(actor: Actor, input: unknown, meta: { userAgent: string | null }) {
  const data = clockSchema.parse(input);
  // Single use, consumed before anything else can fail: a replayed request never verifies twice.
  const challenge = await takeChallenge(actor.id, "app");
  const cred = await db.attendanceCredential.findFirst({ where: { credentialId: data.credentialId, userId: actor.id } });
  if (!cred || !cred.transports.includes(APP_TRANSPORT)) throw forbidden("This device is not enrolled for your account");
  const msg = Buffer.from(clockMessage({ challenge, action: data.action, ...data.geo }), "utf8");
  const ok = verify("sha256", msg, { key: publicKeyFromPoint(new Uint8Array(cred.publicKey)), dsaEncoding: "ieee-p1363" }, fromB64u(data.signature));
  if (!ok) throw forbidden("Fingerprint verification failed");

  const tag = await resolveTag(actor, { action: data.action, company: data.company === undefined ? null : data.company }, null);
  await assertGeofence(tag, data.geo);
  await db.attendanceCredential.update({ where: { id: cred.id }, data: { lastUsedAt: new Date() } });
  return recordClock(actor, { action: data.action, method: "PASSKEY_BIOMETRIC", geo: data.geo, company: data.company }, meta, tag, cred.id);
}
