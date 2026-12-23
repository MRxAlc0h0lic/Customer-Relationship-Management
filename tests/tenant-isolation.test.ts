import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { companyCtx } from "@/server/context";
import { createRecord, deleteRecord, getRecord, listRecords, updateRecord } from "@/server/services/resource";
import { contactGraph, createContact, listContacts } from "@/server/services/contacts";
import { companyAudit } from "@/server/services/activity-log";
import { actor, ctx, expectStatus, FOUNDER, u } from "./helpers";

describe("tenant isolation", () => {
  it("non-members cannot enter another company (404, existence not leaked)", async () => {
    const a = await actor(u("admin", "plan-b"));
    await expectStatus(companyCtx(a, "vibes"), 404);
    await expectStatus(companyCtx(a, "does-not-exist"), 404);
  });

  it("founder can enter every company", async () => {
    const f = await actor(FOUNDER);
    for (const slug of ["plan-b", "lead-organization", "pixel-studio", "lead-events", "his", "vibes"]) {
      const c = await companyCtx(f, slug);
      expect(c.role).toBe("FOUNDER_ADMIN");
    }
  });

  it("lists only return rows of the scoped company", async () => {
    const c = await ctx(u("admin", "plan-b"), "plan-b");
    const res = await listRecords(c, "deals", { pageSize: 500 });
    expect(res.rows.length).toBeGreaterThan(0);
    for (const r of res.rows) expect(r.companyId).toBe(c.company.id);
    const contacts = await listContacts(c, { pageSize: 500 });
    const linked = await db.companyContact.count({ where: { companyId: c.company.id, deletedAt: null } });
    expect(contacts.total).toBe(linked);
  });

  it("cannot read, update or delete another company's record by id", async () => {
    const c = await ctx(u("admin", "plan-b"), "plan-b");
    const foreign = await db.deal.findFirstOrThrow({ where: { company: { slug: "vibes" } } });
    await expectStatus(getRecord(c, "deals", foreign.id), 404);
    await expectStatus(updateRecord(c, "deals", foreign.id, { title: "hijacked" }), 404);
    await expectStatus(deleteRecord(c, "deals", foreign.id), 404);
    const after = await db.deal.findUniqueOrThrow({ where: { id: foreign.id } });
    expect(after.title).toBe(foreign.title);
    expect(after.deletedAt).toBeNull();
  });

  it("rejects foreign keys that point into another company", async () => {
    const c = await ctx(u("sales", "plan-b"), "plan-b");
    const foreignDeal = await db.deal.findFirstOrThrow({ where: { company: { slug: "vibes" } } });
    await expectStatus(createRecord(c, "activities", { subject: "x", dealId: foreignDeal.id }), 400);
    const foreignStage = await db.pipelineStage.findFirstOrThrow({ where: { pipeline: { company: { slug: "vibes" } } } });
    await expectStatus(createRecord(c, "deals", { title: "x", stageId: foreignStage.id }), 400);
    // contact that exists globally but is not linked to Plan B
    const youssef = await db.contact.findUniqueOrThrow({ where: { id: "seed_ct_youssef" } });
    await expectStatus(createRecord(c, "leads", { title: "x", contactId: youssef.id }), 400);
    // owner who is not a member of Plan B
    const vibesUser = await db.user.findUniqueOrThrow({ where: { email: u("sales", "vibes") } });
    await expectStatus(createRecord(c, "leads", { title: "x", ownerId: vibesUser.id }), 400);
  });

  it("modules are only available to the companies that run them", async () => {
    const c = await ctx(u("admin", "plan-b"), "plan-b");
    await expectStatus(listRecords(c, "events"), 404);
    await expectStatus(listRecords(c, "affiliates"), 404);
    const e = await ctx(u("admin", "lead-events"), "lead-events");
    expect((await listRecords(e, "events")).total).toBeGreaterThan(0);
  });

  it("cross-company contact graph shows history but hides values from non-member companies", async () => {
    const c = await ctx(u("admin", "plan-b"), "plan-b");
    const g = await contactGraph(c, "seed_ct_mona");
    const companies = g.companies.map((x) => x.slug).sort();
    expect(companies).toEqual(["lead-events", "plan-b", "vibes"]);
    const vibesDeals = g.deals.filter((d) => d.company.slug === "vibes");
    expect(vibesDeals.length).toBeGreaterThan(0);
    for (const d of vibesDeals) {
      expect(d.value).toBeNull();
      expect(d.editable).toBe(false);
    }
    const own = g.deals.filter((d) => d.company.slug === "plan-b");
    for (const d of own) expect(d.value).not.toBeNull();
    // A contact that is not linked to Plan B is not reachable from Plan B.
    await expectStatus(contactGraph(c, "seed_ct_youssef"), 404);
  });

  it("creating a contact with an existing email links instead of duplicating", async () => {
    const c = await ctx(u("sales", "his"), "his");
    const before = await db.contact.count({ where: { email: "nermeen@talabat.example" } });
    const created = await createContact(c, { firstName: "Nermeen", email: "NERMEEN@talabat.example", relationship: "LEAD" });
    expect(created.id).toBe("seed_ct_nermeen");
    expect(await db.contact.count({ where: { email: "nermeen@talabat.example" } })).toBe(before);
    expect(await db.companyContact.count({ where: { contactId: "seed_ct_nermeen", company: { slug: "his" } } })).toBe(1);
  });

  it("company audit log only shows its own company", async () => {
    const c = await ctx(u("admin", "pixel-studio"), "pixel-studio");
    await createRecord(c, "briefs", { title: "Audit scope test" });
    const log = await companyAudit(c, {});
    expect(log.rows.length).toBeGreaterThan(0);
    for (const r of log.rows) expect(r.companyId).toBe(c.company.id);
  });
});
