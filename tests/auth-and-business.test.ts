import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { login, changePassword } from "@/server/auth/service";
import { resolveSession, rotateSessionIfDue, hashToken } from "@/server/auth/session";
import { loadActor } from "@/server/context";
import { resetPassword, updateUser } from "@/server/services/founder";
import { createRecord, deleteRecord, listRecords, restoreRecord, updateRecord } from "@/server/services/resource";
import { convertLead } from "@/server/services/crm";
import { actor, ctx, expectStatus, FOUNDER, u } from "./helpers";

const PW = "TestPassw0rd!";
const meta = { ip: "10.0.0.1", userAgent: "vitest" };

describe("authentication & sessions", () => {
  it("logs in with the right password and rejects the wrong one", async () => {
    const ok = await login({ email: u("leader", "his"), password: PW }, meta);
    expect(ok.token.length).toBeGreaterThan(30);
    expect(await resolveSession(ok.token)).not.toBeNull();
    await expectStatus(login({ email: u("leader", "his"), password: "wrong" }, meta), 401);
    await expectStatus(login({ email: "nobody@group.example", password: "x" }, meta), 401);
  });

  it("stores only hashed passwords and session tokens", async () => {
    const user = await db.user.findUniqueOrThrow({ where: { email: FOUNDER } });
    expect(user.passwordHash.startsWith("$2")).toBe(true);
    const s = await login({ email: FOUNDER, password: PW }, meta);
    expect(await db.session.count({ where: { tokenHash: s.token } })).toBe(0);
    expect(await db.session.count({ where: { tokenHash: hashToken(s.token) } })).toBe(1);
  });

  it("rate limits repeated failures per email", async () => {
    const email = u("viewer", "his");
    for (let i = 0; i < 5; i++) await expectStatus(login({ email, password: "bad" }, { ...meta, ip: `10.1.0.${i}` }), 401);
    await expectStatus(login({ email, password: PW }, { ...meta, ip: "10.1.0.99" }), 429);
    await db.loginAttempt.deleteMany({ where: { key: `email:${email}` } });
    await login({ email, password: PW }, meta);
  });

  it("rotates tokens: the old token dies, the new one works", async () => {
    const s = await login({ email: u("organizer", "his"), password: PW }, meta);
    await db.session.update({ where: { tokenHash: hashToken(s.token) }, data: { rotatedAt: new Date(Date.now() - 60 * 60 * 1000) } });
    const session = (await resolveSession(s.token))!;
    const rotated = await rotateSessionIfDue(session);
    expect(rotated).not.toBeNull();
    expect(await resolveSession(s.token)).toBeNull();
    expect(await resolveSession(rotated!.token)).not.toBeNull();
  });

  it("suspension is enforced on every request and revokes sessions", async () => {
    const email = u("sales", "his");
    const s = await login({ email, password: PW }, meta);
    const f = await actor(FOUNDER);
    const target = await db.user.findUniqueOrThrow({ where: { email } });
    await updateUser(f, target.id, { isSuspended: true, suspendedReason: "test" });
    expect(await resolveSession(s.token)).toBeNull();
    expect(await loadActor(target.id)).toBeNull();
    await expectStatus(login({ email, password: PW }, meta), 401);
    await updateUser(f, target.id, { isSuspended: false });
    await db.loginAttempt.deleteMany({ where: { key: `email:${email}` } });
    expect(await resolveSession((await login({ email, password: PW }, meta)).token)).not.toBeNull();
  });

  it("the seeded suspended account cannot log in", async () => {
    await expectStatus(login({ email: "suspended.user@group.example", password: PW }, meta), 401);
  });

  it("founder password reset forces a change and kills sessions", async () => {
    const email = u("viewer", "pixel-studio");
    const s = await login({ email, password: PW }, meta);
    const f = await actor(FOUNDER);
    const target = await db.user.findUniqueOrThrow({ where: { email } });
    const { tempPassword } = await resetPassword(f, target.id, {});
    expect(await resolveSession(s.token)).toBeNull();
    const s2 = await login({ email, password: tempPassword }, meta);
    expect(s2.mustResetPassword).toBe(true);
    const a = (await loadActor(target.id))!;
    await expectStatus(ctx(email, "pixel-studio"), 403);
    await changePassword({ ...a, sessionId: (await resolveSession(s2.token))!.id }, { currentPassword: tempPassword, newPassword: PW.replace("!", "9"), confirm: PW.replace("!", "9") });
    expect((await db.user.findUniqueOrThrow({ where: { email } })).mustResetPassword).toBe(false);
    expect(await resolveSession(s2.token)).not.toBeNull();
  });
});

describe("business rules", () => {
  it("a conversion generates multi-level referral commissions", async () => {
    // Conversions are "ops" records: SALES may read them but only admins, leaders and organizers create them.
    await expectStatus(createRecord(await ctx(u("sales", "lead-organization"), "lead-organization"), "conversions", { customerName: "X", affiliateId: "seed_aff_3", course: "Python", amount: 1 }), 403);
    const c = await ctx(u("leader", "lead-organization"), "lead-organization");
    // seed_aff_3 (10%) -> upline seed_aff_2 (5%) -> seed_aff_1 (2%)
    const conv = await createRecord(c, "conversions", { customerName: "Test Buyer", affiliateId: "seed_aff_3", course: "Python", amount: 1000 });
    const comms = await db.commission.findMany({ where: { conversionId: conv.id as string }, orderBy: { level: "asc" } });
    expect(comms.map((x) => [x.affiliateId, x.level, Number(x.amount)])).toEqual([
      ["seed_aff_3", 1, 100],
      ["seed_aff_2", 2, 50],
      ["seed_aff_1", 3, 20],
    ]);
    const admin = await ctx(u("admin", "lead-organization"), "lead-organization");
    await deleteRecord(admin, "conversions", conv.id as string);
    const after = await db.commission.findMany({ where: { conversionId: conv.id as string } });
    expect(after.every((x) => x.status === "REJECTED")).toBe(true);
  });

  it("referral trees cannot contain cycles", async () => {
    const c = await ctx(u("admin", "lead-organization"), "lead-organization");
    await expectStatus(updateRecord(c, "affiliates", "seed_aff_0", { parentId: "seed_aff_3" }), 400);
  });

  it("moving a deal to the won stage marks it WON; converting a lead creates a deal", async () => {
    const c = await ctx(u("admin", "vibes"), "vibes");
    const deal = await createRecord(c, "deals", { title: "Stage test", value: 5000 });
    expect(deal.status).toBe("OPEN");
    const won = await db.pipelineStage.findFirstOrThrow({ where: { pipelineId: deal.pipelineId as string, isWon: true } });
    const updated = await updateRecord(c, "deals", deal.id as string, { stageId: won.id });
    expect(updated.status).toBe("WON");
    const lead = await createRecord(c, "leads", { title: "Convert me", contactId: "seed_ct_heba" });
    const res = await convertLead(c, lead.id as string, { value: 12345 });
    expect(res.lead.status).toBe("CONVERTED");
    expect(Number(res.deal.value)).toBe(12345);
    await expectStatus(convertLead(c, lead.id as string, {}), 400);
  });

  it("revisions bump the deliverable's revision count", async () => {
    const c = await ctx(u("organizer", "pixel-studio"), "pixel-studio");
    const before = await db.deliverable.findUniqueOrThrow({ where: { id: "seed_dv_0_1" } });
    const rev = await createRecord(c, "revisions", { deliverableId: before.id, notes: "Tighter crop" });
    const after = await db.deliverable.findUniqueOrThrow({ where: { id: before.id } });
    expect(after.revisionCount).toBe(before.revisionCount + 1);
    expect(after.status).toBe("REVISION");
    expect(rev.version).toBe(after.revisionCount);
  });

  it("custom fields are validated per company (HIS)", async () => {
    const c = await ctx(u("sales", "his"), "his");
    await expectStatus(createRecord(c, "leads", { title: "No track" }), 400); // interest_track is required
    await expectStatus(createRecord(c, "leads", { title: "Bad", customFields: { interest_track: "Astrology" } }), 400);
    const ok = await createRecord(c, "leads", { title: "Good", segment: "b2c", customFields: { interest_track: "integrated administrative identity", budget_range: "< 50K" } });
    expect(ok.customFields).toEqual({ interest_track: "Integrated Administrative Identity", budget_range: "< 50K" });
    expect(ok.segment).toBe("B2C");
  });

  it("soft delete hides the row, admin can restore, and diffs are audited", async () => {
    const c = await ctx(u("admin", "his"), "his");
    const acc = await createRecord(c, "accounts", { name: "Temp Co" });
    await updateRecord(c, "accounts", acc.id as string, { name: "Temp Co Renamed", industry: "Retail" });
    const log = await db.auditLog.findFirstOrThrow({ where: { entity: "accounts", entityId: acc.id as string, action: "update" } });
    expect(log.diff).toMatchObject({ name: { from: "Temp Co", to: "Temp Co Renamed" }, industry: { from: null, to: "Retail" } });
    await deleteRecord(c, "accounts", acc.id as string);
    const listed = await listRecords(c, "accounts", { q: "Temp Co Renamed" });
    expect(listed.total).toBe(0);
    expect(await db.account.count({ where: { id: acc.id as string } })).toBe(1);
    await restoreRecord(c, "accounts", acc.id as string);
    expect((await listRecords(c, "accounts", { q: "Temp Co Renamed" })).total).toBe(1);
    const sales = await ctx(u("sales", "his"), "his");
    await expectStatus(deleteRecord(sales, "accounts", acc.id as string, { hard: true }), 403);
  });
});
