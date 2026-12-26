import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { p256 } from "@noble/curves/nist.js";
import { db } from "@/server/db";
import { authenticationOptions, listCredentials } from "@/server/services/attendance";
import { appChallenge, appClock, appEnrol } from "@/server/services/attendance-app";
import { clockMessage } from "@/lib/attendance-message";
import { actor, expectStatus, u } from "./helpers";
import { OFFICE, setFence } from "./fence-helpers";

const b64u = (b: Uint8Array) => Buffer.from(b).toString("base64url");
const inside = { lat: OFFICE.lat + 0.0003, lng: OFFICE.lng, accuracy: 15, mocked: false };
const farAway = { lat: OFFICE.lat + 0.009, lng: OFFICE.lng, accuracy: 15, mocked: false };
const meta = { userAgent: "PlanB-Attendance/test" };

/** A phone: a P-256 key pair, exactly what the app generates and keeps behind the fingerprint. */
function phone() {
  const secret = p256.utils.randomSecretKey();
  const credentialId = b64u(crypto.getRandomValues(new Uint8Array(18)));
  return {
    credentialId,
    enrolBody: { credentialId, publicKey: b64u(p256.getPublicKey(secret, false)), deviceName: "Test phone" },
    sign: (challenge: string, action: "in" | "out", geo: typeof inside) =>
      b64u(p256.sign(new TextEncoder().encode(clockMessage({ challenge, action, ...geo })), secret, { prehash: true, format: "compact" })),
  };
}

async function signedClock(email: string, ph: ReturnType<typeof phone>, action: "in" | "out", geo = inside, sendGeo = geo) {
  const a = await actor(email);
  const { challenge } = await appChallenge(a);
  const body = { action, credentialId: ph.credentialId, signature: ph.sign(challenge, action, geo), geo: sendGeo, company: null };
  return { a, body, run: () => appClock(a, body, meta) };
}

describe("attendance from the phone app", () => {
  const email = u("sales", "vibes");
  const other = u("organizer", "vibes");
  beforeAll(() => setFence("vibes"));
  afterAll(() => setFence(null));
  afterEach(async () => {
    for (const e of [email, other]) {
      const a = await actor(e);
      await db.attendanceLog.deleteMany({ where: { userId: a.id } });
      await db.attendanceCredential.deleteMany({ where: { userId: a.id } });
    }
  });

  it("enrols an app key and clocks in and out with a valid signature", async () => {
    const ph = phone();
    const cred = await appEnrol(await actor(email), ph.enrolBody);
    const inRes = await (await signedClock(email, ph, "in")).run();
    expect(inRes.log.method).toBe("PASSKEY_BIOMETRIC");
    const row = await db.attendanceLog.findUniqueOrThrow({ where: { id: inRes.log.id } });
    expect(row.credentialRef).toBe(cred.id);
    const outRes = await (await signedClock(email, ph, "out")).run();
    expect(outRes.log.clockOutAt).not.toBeNull();
  });

  it("a replayed signature is refused the second time", async () => {
    const ph = phone();
    await appEnrol(await actor(email), ph.enrolBody);
    const c = await signedClock(email, ph, "in");
    await c.run();
    await expectStatus(appClock(c.a, c.body, meta), 400);
  });

  it("a signature over different coordinates is refused", async () => {
    const ph = phone();
    await appEnrol(await actor(email), ph.enrolBody);
    const c = await signedClock(email, ph, "in", farAway, inside); // signed far away, claims inside
    await expectStatus(c.run(), 403);
  });

  it("another user's app key is refused", async () => {
    const ph = phone();
    await appEnrol(await actor(other), ph.enrolBody);
    await expectStatus((await signedClock(email, ph, "in")).run(), 403);
  });

  it("an app credential is not offered by the WebAuthn path", async () => {
    await appEnrol(await actor(email), phone().enrolBody);
    await expectStatus(authenticationOptions(await actor(email), "http://localhost:3000"), 400);
  });

  it("outside the fence → 403 even with a valid signature", async () => {
    const ph = phone();
    await appEnrol(await actor(email), ph.enrolBody);
    await expectStatus((await signedClock(email, ph, "in", farAway)).run(), 403);
  });

  it("one phone per account: enrolling a new phone revokes the previous app key", async () => {
    const first = phone();
    const second = phone();
    await appEnrol(await actor(email), first.enrolBody);
    await appEnrol(await actor(email), second.enrolBody);
    await expectStatus((await signedClock(email, first, "in")).run(), 403);
    await (await signedClock(email, second, "in")).run();
    const a = await actor(email);
    expect(await db.attendanceCredential.count({ where: { userId: a.id } })).toBe(1);
  });

  it("lists app keys as kind app, so the web does not treat them as a browser passkey", async () => {
    const a = await actor(email);
    await appEnrol(a, phone().enrolBody);
    expect((await listCredentials(a.id)).map((c) => c.kind)).toEqual(["app"]);
  });

  it("rejects a public key that is not a P-256 point", async () => {
    const ph = phone();
    await expectStatus(appEnrol(await actor(email), { ...ph.enrolBody, publicKey: b64u(new Uint8Array(65).fill(4)) }), 400);
  });
});
