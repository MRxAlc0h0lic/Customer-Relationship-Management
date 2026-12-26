import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST as login } from "@/app/api/mobile/login/route";
import { POST as logout } from "@/app/api/mobile/logout/route";
import { GET as me } from "@/app/api/mobile/me/route";
import { GET as webAttendance } from "@/app/api/attendance/route";
import { createSession, SESSION_COOKIE } from "@/server/auth/session";
import { middleware } from "@/middleware";
import { setFence } from "./fence-helpers";
import { actor, u } from "./helpers";

const BASE = "http://192.168.1.54:3000";
const noParams = { params: Promise.resolve({}) };
const req = (path: string, init: { method?: string; token?: string; cookie?: string; body?: unknown } = {}) =>
  new NextRequest(`${BASE}${path}`, {
    method: init.method ?? "GET",
    headers: {
      "content-type": "application/json",
      "user-agent": "PlanB-Attendance/test",
      ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
      ...(init.cookie ? { cookie: `${SESSION_COOKIE}=${init.cookie}` } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });

async function mobileLogin() {
  const res = await login(req("/api/mobile/login", { method: "POST", body: { email: u("sales", "vibes"), password: "TestPassw0rd!" } }));
  return { res, body: (await res.json()) as { token: string; expiresAt: string; name: string } };
}

describe("mobile API (bearer sessions)", () => {
  beforeAll(() => setFence("vibes"));
  afterAll(() => setFence(null));

  it("mobile login returns a token and sets no cookie", async () => {
    const { res, body } = await mobileLogin();
    expect(res.status).toBe(200);
    expect(body.token.length).toBeGreaterThan(20);
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("GET /api/mobile/me with the bearer token → 200 with fences", async () => {
    const { body } = await mobileLogin();
    const res = await me(req("/api/mobile/me", { token: body.token }), noParams);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.fences).toEqual([expect.objectContaining({ radius: 150 })]);
    expect(Array.isArray(data.history)).toBe(true);
    expect(data.enrolled).toEqual([]);
  });

  it("after mobile logout the same token → 401", async () => {
    const { body } = await mobileLogin();
    expect((await logout(req("/api/mobile/logout", { method: "POST", token: body.token }))).status).toBe(200);
    expect((await me(req("/api/mobile/me", { token: body.token }), noParams)).status).toBe(401);
  });

  it("a bad bearer token → 401", async () => {
    expect((await me(req("/api/mobile/me", { token: "not-a-real-token-at-all-000000" }), noParams)).status).toBe(401);
  });

  it("a cookie request still works and the cookie wins over a bearer header", async () => {
    const a = await actor(u("admin", "vibes"));
    const s = await createSession(a.id, { ip: null, userAgent: "vitest" });
    const res = await webAttendance(req("/api/attendance", { cookie: s.token, token: "not-a-real-token-at-all-000000" }), noParams);
    expect(res.status).toBe(200);
  });

  it("middleware lets bearer API requests through to the real check, and keeps mobile login public", () => {
    expect(middleware(req("/api/mobile/me", { token: "x" })).status).not.toBe(401);
    expect(middleware(req("/api/mobile/login", { method: "POST" })).status).not.toBe(401);
    expect(middleware(req("/api/mobile/me")).status).toBe(401);
  });

  it("company logos are public (the launcher and sign-in pages show them before sign-in)", () => {
    expect(middleware(req("/brands/plan-b.png")).status).toBe(200);
    expect(middleware(req("/icon.png")).status).toBe(200);
    expect(middleware(req("/apple-icon.png")).status).toBe(200);
  });
});
