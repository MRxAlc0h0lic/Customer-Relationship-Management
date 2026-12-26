import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { clock } from "@/server/services/attendance";
import { actor, expectStatus, u } from "./helpers";
import { OFFICE, setFence } from "./fence-helpers";


const meta = { origin: null, userAgent: "vitest" };
const inside = { lat: OFFICE.lat + 0.0003, lng: OFFICE.lng, accuracy: 20 }; // ~33 m north
const farAway = { lat: OFFICE.lat + 0.009, lng: OFFICE.lng, accuracy: 20 }; // ~1 km north

const pin = (action: "in" | "out", geo?: unknown, company: string | null = null) => ({ action, method: "DEVICE_PIN", deviceId: "test-device-123", geo, company });

describe("attendance geofence", () => {
  const email = u("sales", "vibes");
  beforeAll(() => setFence("vibes"));
  afterAll(() => setFence(null));
  afterEach(async () => {
    const a = await actor(email);
    await db.attendanceLog.deleteMany({ where: { userId: a.id } });
  });

  it("untagged clock-in without geo while a fence exists → 400", async () => {
    await expectStatus(clock(await actor(email), pin("in"), meta, null), 400);
  });

  it("untagged clock-in 1 km away → 403", async () => {
    await expectStatus(clock(await actor(email), pin("in", farAway), meta, null), 403);
  });

  it("untagged clock-in inside the fence → ok, then clock-out inside → ok", async () => {
    const a = await actor(email);
    const r = await clock(a, pin("in", inside), meta, null);
    expect(r.log.clockOutAt ?? null).toBeNull();
    await clock(a, pin("out", inside), meta, null);
  });

  it("tagged clock-in uses that company's fence", async () => {
    await expectStatus(clock(await actor(email), pin("in", farAway, "vibes"), meta, null), 403);
  });

  it("mocked location inside the fence → 403", async () => {
    await expectStatus(clock(await actor(email), pin("in", { ...inside, mocked: true }), meta, null), 403);
  });

  it("a location without an accuracy value is refused while a fence applies", async () => {
    await expectStatus(clock(await actor(email), pin("in", { lat: OFFICE.lat, lng: OFFICE.lng }), meta, null), 400);
  });

  it("accuracy 400 m inside the fence → 403", async () => {
    await expectStatus(clock(await actor(email), pin("in", { ...inside, accuracy: 400 }), meta, null), 403);
  });

  it("with no fences anywhere, an untagged clock-in without geo still works", async () => {
    await setFence(null);
    try {
      const a = await actor(email);
      await clock(a, pin("in"), meta, null);
      await clock(a, pin("out"), meta, null);
    } finally {
      await setFence("vibes");
    }
  });
});
