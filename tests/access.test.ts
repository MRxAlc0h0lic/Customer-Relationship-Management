import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { companyCtx } from "@/server/context";
import { accessibleSlugs, login, signup } from "@/server/auth/service";
import { grantAccess, listCompanyAccess, revokeInvite, revokeMember, setMemberPassword, updateMember } from "@/server/services/company-access";
import { seed } from "../prisma/seed-data";
import { emailTypoHint } from "@/lib/email-hints";
import { actor, ctx, expectStatus, FOUNDER, u } from "./helpers";

let ipSeq = 0;
const meta = () => ({ ip: `10.9.0.${++ipSeq}`, userAgent: "vitest" });
const PW = "TestPassw0rd!";
const NEW_PW = "Welcome2027Pass";

describe("allowlist and self-service sign-up", () => {
  it("rejects emails that are not on any access list, and audits the attempt", async () => {
    await expectStatus(signup({ email: "stranger@example.com", name: "Stranger", password: NEW_PW, confirm: NEW_PW }, meta()), 403);
    expect(await db.user.count({ where: { email: "stranger@example.com" } })).toBe(0);
    expect(await db.auditLog.count({ where: { entity: "auth", action: "signup_denied" } })).toBeGreaterThan(0);
  });

  it("an allowlisted email signs up with the approved role and is signed in", async () => {
    const admin = await ctx(u("admin", "plan-b"), "plan-b");
    const r = await grantAccess(admin, { email: "  New.Trainer@Example.com ", role: "ORGANIZER", note: "Q1 cohort trainer" });
    expect(r).toEqual({ kind: "invite", email: "new.trainer@example.com" });
    const res = await signup({ email: "new.trainer@example.com", name: "New Trainer", password: NEW_PW, confirm: NEW_PW }, meta());
    expect(res.token).toBeTruthy();
    expect(res.access).toEqual(["plan-b"]);
    const user = await db.user.findUniqueOrThrow({ where: { email: "new.trainer@example.com" }, include: { memberships: true } });
    expect(user.systemRole).toBe("USER");
    expect(user.memberships.map((m) => m.role)).toEqual(["ORGANIZER"]);
    expect((await db.accessInvite.findFirstOrThrow({ where: { email: "new.trainer@example.com" } })).status).toBe("ACCEPTED");
    const actions = (await db.auditLog.findMany({ where: { OR: [{ entity: "access-invites" }, { entity: "memberships", action: "signup" }, { entity: "auth", actorId: user.id }] }, select: { action: true } })).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["invite", "signup", "login"]));
    // A second sign-up for the same email is refused.
    await expectStatus(signup({ email: "new.trainer@example.com", name: "Again", password: NEW_PW, confirm: NEW_PW }, meta()), 403);
  });

  it("passwords must meet the policy at sign-up", async () => {
    const admin = await ctx(u("admin", "vibes"), "vibes");
    await grantAccess(admin, { email: "weak.pw@example.com", role: "SALES" });
    await expect(signup({ email: "weak.pw@example.com", name: "Weak", password: "135791", confirm: "135791" }, meta())).rejects.toThrow();
  });

  it("revoked and expired invites cannot be used", async () => {
    const admin = await ctx(u("admin", "pixel-studio"), "pixel-studio");
    await grantAccess(admin, { email: "revoked.person@example.com", role: "VIEWER" });
    const inv = await db.accessInvite.findFirstOrThrow({ where: { email: "revoked.person@example.com" } });
    await revokeInvite(admin, inv.id);
    await expectStatus(revokeInvite(admin, inv.id), 400);
    await expectStatus(signup({ email: "revoked.person@example.com", name: "Revoked Person", password: NEW_PW, confirm: NEW_PW }, meta()), 403);

    await grantAccess(admin, { email: "expired.person@example.com", role: "VIEWER", expiresInDays: 1 });
    await db.accessInvite.updateMany({ where: { email: "expired.person@example.com" }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await expectStatus(signup({ email: "expired.person@example.com", name: "Expired Person", password: NEW_PW, confirm: NEW_PW }, meta()), 403);
  });

  it("an existing account gets the membership immediately", async () => {
    const admin = await ctx(u("admin", "lead-events"), "lead-events");
    const r = await grantAccess(admin, { email: u("sales", "vibes"), role: "VIEWER" });
    expect(r.kind).toBe("membership");
    await expectStatus(grantAccess(admin, { email: u("sales", "vibes"), role: "VIEWER" }), 409);
    await expectStatus(grantAccess(admin, { email: FOUNDER, role: "VIEWER" }), 400);
    expect(await accessibleSlugs((await actor(u("sales", "vibes"))).id)).toEqual(expect.arrayContaining(["vibes", "lead-events"]));
  });

  it("an invite is scoped to its company: other tenants cannot revoke it", async () => {
    const pb = await ctx(u("admin", "plan-b"), "plan-b");
    await grantAccess(pb, { email: "scoped.invite@example.com", role: "SALES" });
    const inv = await db.accessInvite.findFirstOrThrow({ where: { email: "scoped.invite@example.com" } });
    const vb = await ctx(u("admin", "vibes"), "vibes");
    await expectStatus(revokeInvite(vb, inv.id), 404);
    expect((await listCompanyAccess(vb)).invites.some((i) => (i as { email: string }).email === "scoped.invite@example.com")).toBe(false);
  });
});

describe("company access administration", () => {
  it("only company admins and the Founder can manage access", async () => {
    for (const role of ["leader", "sales", "organizer", "viewer"] as const) {
      await expectStatus(listCompanyAccess(await ctx(u(role, "his"), "his")), 403);
    }
    const f = await ctx(FOUNDER, "his");
    expect((await listCompanyAccess(f)).members.length).toBeGreaterThan(0);
  });

  it("disable, enable, change role and revoke are enforced and audited", async () => {
    const admin = await ctx(u("admin", "his"), "his");
    const target = await actor(u("viewer", "his"));
    await updateMember(admin, target.id, { isSuspended: true });
    await expectStatus(companyCtx(await actor(u("viewer", "his")), "his"), 403);
    await updateMember(admin, target.id, { isSuspended: false, role: "SALES" });
    expect((await companyCtx(await actor(u("viewer", "his")), "his")).role).toBe("SALES");
    const actions = (await db.auditLog.findMany({ where: { entity: "memberships", companyId: admin.company.id }, select: { action: true } })).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["disable_access", "enable_access"]));
    await updateMember(admin, target.id, { role: "VIEWER" });

    const temp = await db.user.create({ data: { email: "temp.member@example.com", name: "Temp", passwordHash: "x" } });
    await db.userCompanyMembership.create({ data: { userId: temp.id, companyId: admin.company.id, role: "VIEWER" } });
    await revokeMember(admin, temp.id);
    expect(await db.userCompanyMembership.count({ where: { userId: temp.id } })).toBe(0);
    expect(await db.auditLog.count({ where: { action: "revoke_access", companyId: admin.company.id } })).toBe(1);
  });

  it("company admins cannot change themselves, other admins, promote to admin or pause ops", async () => {
    const admin = await ctx(u("admin", "his"), "his");
    await expectStatus(updateMember(admin, admin.actor.id, { role: "VIEWER" }), 403);
    const leader = await actor(u("leader", "his"));
    await expectStatus(updateMember(admin, leader.id, { role: "COMPANY_ADMIN" }), 403);
    await expectStatus(updateMember(admin, leader.id, { pausedOperations: true }), 403);
    const other = await db.user.create({ data: { email: "second.admin@example.com", name: "Second admin", passwordHash: "x" } });
    await db.userCompanyMembership.create({ data: { userId: other.id, companyId: admin.company.id, role: "COMPANY_ADMIN" } });
    await expectStatus(updateMember(admin, other.id, { isSuspended: true }), 403);
    await expectStatus(revokeMember(admin, other.id), 403);
    // The Founder can.
    const f = await ctx(FOUNDER, "his");
    await updateMember(f, other.id, { isSuspended: true });
    await revokeMember(f, other.id);
  });

  it("password resets: own-company accounts only for company admins; sessions end", async () => {
    const admin = await ctx(u("admin", "plan-b"), "plan-b");
    // sara.multi is a Plan B viewer but also belongs to Vibes and Pixel Studio.
    const sara = await actor("sara.multi@group.example");
    await expectStatus(setMemberPassword(admin, sara.id, {}), 403);

    const sales = await actor(u("sales", "plan-b"));
    const s = await login({ email: u("sales", "plan-b"), password: PW }, meta());
    const r = await setMemberPassword(admin, sales.id, {});
    expect(r.temporaryPassword).toMatch(/.{12,}/);
    const user = await db.user.findUniqueOrThrow({ where: { id: sales.id } });
    expect(user.mustResetPassword).toBe(true);
    expect(await db.session.count({ where: { userId: sales.id, revokedAt: null } })).toBe(0);
    expect(s.token).toBeTruthy();
    expect(await db.auditLog.count({ where: { action: "reset_password", entity: "users", entityId: sales.id } })).toBeGreaterThan(0);
    await expect(setMemberPassword(admin, sales.id, { password: "short" })).rejects.toThrow(/at least 10/);
    // Restore the seeded password so other suites can sign in.
    const f = await ctx(FOUNDER, "plan-b");
    await setMemberPassword(f, sales.id, { password: PW });
    await db.user.update({ where: { id: sales.id }, data: { mustResetPassword: false } });
  });
});

describe("login auditing and the seeded super admin", () => {
  it("logins and failed logins are written to audit_logs", async () => {
    const before = await db.auditLog.count({ where: { entity: "auth", action: "login" } });
    await login({ email: u("leader", "vibes"), password: PW }, meta());
    await expectStatus(login({ email: u("leader", "vibes"), password: "nope" }, meta()), 401);
    expect(await db.auditLog.count({ where: { entity: "auth", action: "login" } })).toBe(before + 1);
    expect(await db.auditLog.count({ where: { entity: "auth", action: "login_failed" } })).toBeGreaterThan(0);
  });

  it("SEED_ADMIN_* creates a super admin who can open all six companies", async () => {
    await seed(db, { password: PW, admin: { email: "Super.Admin@Example.com", password: "135791", name: "Super Admin" } });
    const admin = await db.user.findUniqueOrThrow({ where: { email: "super.admin@example.com" } });
    expect(admin.systemRole).toBe("FOUNDER_ADMIN");
    expect(admin.passwordHash).not.toContain("135791");
    const s = await login({ email: "super.admin@example.com", password: "135791" }, meta());
    expect(s.access).toHaveLength(6);
    for (const slug of s.access) expect((await companyCtx(await actor("super.admin@example.com"), slug)).role).toBe("FOUNDER_ADMIN");
  }, 180_000);

  it("flags likely email domain typos", () => {
    expect(emailTypoHint("someone@gmil.com")).toBe("someone@gmail.com");
    expect(emailTypoHint("someone@gmai.com")).toBe("someone@gmail.com");
    expect(emailTypoHint("someone@gmail.com")).toBeNull();
    expect(emailTypoHint("dr@group.example")).toBeNull();
  });
});
