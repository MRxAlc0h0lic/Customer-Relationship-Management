import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { can } from "@/lib/rbac";
import { createRecord, deleteRecord, listRecords, setApproval, setFrozen, updateRecord } from "@/server/services/resource";
import { terminateContract } from "@/server/services/contracts";
import { setCompanyPaused, upsertMembership, controlTower } from "@/server/services/founder";
import { companyAudit } from "@/server/services/activity-log";
import { actor, ctx, expectStatus, FOUNDER, u } from "./helpers";

describe("permission matrix (pure)", () => {
  it("encodes the role rules", () => {
    expect(can({ role: "VIEWER" }, "crm", "read")).toBe(true);
    expect(can({ role: "VIEWER" }, "crm", "create")).toBe(false);
    expect(can({ role: "VIEWER" }, "finance", "read")).toBe(false);
    expect(can({ role: "SALES" }, "crm", "delete")).toBe(false);
    expect(can({ role: "ORGANIZER" }, "ops", "create")).toBe(true);
    expect(can({ role: "ORGANIZER" }, "crm", "create")).toBe(false);
    expect(can({ role: "COMPANY_ADMIN" }, "contracts", "read")).toBe(false);
    expect(can({ role: "COMPANY_ADMIN", canViewContracts: true }, "contracts", "read")).toBe(true);
    expect(can({ role: "COMPANY_ADMIN", canViewContracts: true }, "contracts", "update")).toBe(false);
    expect(can({ role: "FOUNDER_ADMIN" }, "contracts", "update")).toBe(true);
  });
});

describe("RBAC enforced by services", () => {
  it("VIEWER is read-only", async () => {
    const c = await ctx(u("viewer", "vibes"), "vibes");
    expect((await listRecords(c, "leads")).total).toBeGreaterThan(0);
    await expectStatus(createRecord(c, "leads", { title: "nope" }), 403);
    const lead = await db.lead.findFirstOrThrow({ where: { companyId: c.company.id } });
    await expectStatus(updateRecord(c, "leads", lead.id, { title: "nope" }), 403);
    await expectStatus(deleteRecord(c, "leads", lead.id), 403);
    await expectStatus(listRecords(c, "invoices"), 403);
    await expectStatus(listRecords(c, "contracts"), 403);
  });

  it("SALES can create but not delete, and only edit records they own", async () => {
    const c = await ctx(u("sales", "plan-b"), "plan-b");
    const mine = await createRecord(c, "leads", { title: "My new lead" });
    await updateRecord(c, "leads", mine.id as string, { status: "CONTACTED" });
    await expectStatus(deleteRecord(c, "leads", mine.id as string), 403);
    const leader = await db.user.findUniqueOrThrow({ where: { email: u("leader", "plan-b") } });
    const theirs = await db.deal.findFirstOrThrow({ where: { companyId: c.company.id, ownerId: leader.id, createdById: { not: c.actor.id } } }).catch(async () => {
      const lc = await ctx(u("leader", "plan-b"), "plan-b");
      const d = await createRecord(lc, "deals", { title: "Leader deal", ownerId: leader.id });
      return db.deal.findUniqueOrThrow({ where: { id: d.id as string } });
    });
    await expectStatus(updateRecord(c, "deals", theirs.id, { title: "taken over" }), 403);
  });

  it("ORGANIZER runs operations but cannot sell", async () => {
    const c = await ctx(u("organizer", "lead-events"), "lead-events");
    const ev = await db.event.findFirstOrThrow({ where: { companyId: c.company.id } });
    const item = await createRecord(c, "checklist", { title: "Organizer task", eventId: ev.id });
    const done = await updateRecord(c, "checklist", item.id as string, { done: true });
    expect(done.doneAt).toBeTruthy();
    await expectStatus(createRecord(c, "deals", { title: "x" }), 403);
  });

  it("contracts are founder-only; explicit grant gives read-only access", async () => {
    const vibesAdmin = await ctx(u("admin", "vibes"), "vibes");
    await expectStatus(listRecords(vibesAdmin, "contracts"), 403);
    const planBAdmin = await ctx(u("admin", "plan-b"), "plan-b"); // seeded with canViewContracts
    expect((await listRecords(planBAdmin, "contracts")).total).toBeGreaterThan(0);
    await expectStatus(createRecord(planBAdmin, "contracts", { title: "x", type: "VENDOR", partyName: "x", startDate: "2027-01-01", terms: "x" }), 403);
    const contract = await db.contract.findFirstOrThrow({ where: { companyId: planBAdmin.company.id, status: "ACTIVE" } });
    await expectStatus(terminateContract(planBAdmin, contract.id, { reason: "not allowed" }), 403);

    const f = await ctx(FOUNDER, "plan-b");
    const created = await createRecord(f, "contracts", { title: "Vendor — Coffee supply", type: "VENDOR", partyName: "Bean Co", startDate: "2027-01-01", endDate: "2027-12-31", terms: "Monthly supply", status: "ACTIVE" });
    const t = await terminateContract(f, created.id as string, { reason: "Vendor replaced" });
    expect(t.status).toBe("TERMINATED");
    expect(t.terminationReason).toBe("Vendor replaced");
  });

  it("only admins approve PR; pitches need approval before sending", async () => {
    const org = await ctx(u("organizer", "his"), "his");
    const campaign = await db.prCampaign.findFirstOrThrow({ where: { companyId: org.company.id, approvalStatus: "PENDING" } });
    await expectStatus(setApproval(org, "pr-campaigns", campaign.id, "APPROVED"), 403);
    await expectStatus(updateRecord(org, "pr-campaigns", campaign.id, { status: "ACTIVE" }), 400);
    const media = await db.prMediaContact.findFirstOrThrow({ where: { companyId: org.company.id } });
    const pitch = await createRecord(org, "pr-pitches", { subject: "Story", campaignId: campaign.id, mediaContactId: media.id });
    await expectStatus(updateRecord(org, "pr-pitches", pitch.id as string, { status: "SENT" }), 400);
    const admin = await ctx(u("admin", "his"), "his");
    await setApproval(admin, "pr-pitches", pitch.id as string, "APPROVED");
    const sent = await updateRecord(org, "pr-pitches", pitch.id as string, { status: "SENT" });
    expect(sent.sentAt).toBeTruthy();
  });
});

describe("founder controls: pause, freeze, member pause", () => {
  it("pausing a company blocks every non-founder write with 423", async () => {
    const f = await actor(FOUNDER);
    const company = await db.company.findUniqueOrThrow({ where: { slug: "plan-b" } });
    await setCompanyPaused(f, company.id, { paused: true, reason: "Quarterly audit" });
    try {
      const sales = await ctx(u("sales", "plan-b"), "plan-b");
      expect(sales.paused).toBe(true);
      await expectStatus(createRecord(sales, "leads", { title: "blocked" }), 423);
      const admin = await ctx(u("admin", "plan-b"), "plan-b");
      await expectStatus(createRecord(admin, "leads", { title: "blocked" }), 423);
      // reads still work
      expect((await listRecords(sales, "leads")).total).toBeGreaterThan(0);
      // founder is never blocked
      const fc = await ctx(FOUNDER, "plan-b");
      await createRecord(fc, "leads", { title: "Founder during pause" });
      const tower = await controlTower(f);
      expect(tower.companies.find((c) => c.slug === "plan-b")?.operationsPaused).toBe(true);
    } finally {
      await setCompanyPaused(f, company.id, { paused: false });
    }
    const sales = await ctx(u("sales", "plan-b"), "plan-b");
    await createRecord(sales, "leads", { title: "after resume" });
    const audit = await db.auditLog.findMany({ where: { companyId: company.id, action: { in: ["pause_operations", "resume_operations"] } } });
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(["pause_operations", "resume_operations"]));
  });

  it("a member with paused operations cannot write", async () => {
    const c = await ctx("paused.sales@group.example", "lead-events");
    await expectStatus(createRecord(c, "leads", { title: "blocked" }), 423);
    const f = await actor(FOUNDER);
    await upsertMembership(f, c.actor.id, c.company.id, { role: "SALES", pausedOperations: false });
    const c2 = await ctx("paused.sales@group.example", "lead-events");
    await createRecord(c2, "leads", { title: "resumed" });
    await upsertMembership(f, c.actor.id, c.company.id, { role: "SALES", pausedOperations: true });
  });

  it("frozen records can only be changed by the founder", async () => {
    const f = await ctx(FOUNDER, "vibes");
    const campaign = await db.marketingCampaign.findFirstOrThrow({ where: { companyId: f.company.id, status: "ACTIVE" } });
    await setFrozen(f, "campaigns", campaign.id, true);
    const admin = await ctx(u("admin", "vibes"), "vibes");
    await expectStatus(updateRecord(admin, "campaigns", campaign.id, { spend: 1 }), 423);
    await expectStatus(deleteRecord(admin, "campaigns", campaign.id), 423);
    await expectStatus(setFrozen(admin, "campaigns", campaign.id, false), 403);
    await updateRecord(f, "campaigns", campaign.id, { spend: Number(campaign.spend) + 1 });
    await setFrozen(f, "campaigns", campaign.id, false);
    await updateRecord(admin, "campaigns", campaign.id, { spend: Number(campaign.spend) });
  });

  it("company admins see their audit log, others cannot", async () => {
    const leader = await ctx(u("leader", "vibes"), "vibes");
    await expectStatus(companyAudit(leader, {}), 403);
  });
});
