import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { createRecord, listRecords, updateRecord } from "@/server/services/resource";
import { dayWindow, listMyTasks, listTasks } from "@/server/services/tasks";
import { ctx, expectStatus, FOUNDER, u, actor } from "./helpers";

const HOUR = 3_600_000;

describe("task buckets", () => {
  it("dayWindow follows the viewer's time zone", () => {
    const now = new Date("2026-12-23T22:30:00Z"); // 00:30 on the 24th in Cairo (UTC+2)
    const cairo = dayWindow(-120, now);
    expect(cairo.start.toISOString()).toBe("2026-12-23T22:00:00.000Z");
    expect(cairo.end.toISOString()).toBe("2026-12-24T22:00:00.000Z");
    const utc = dayWindow(0, now);
    expect(utc.start.toISOString()).toBe("2026-12-23T00:00:00.000Z");
  });

  it("splits open tasks into overdue / today / upcoming and done ones into completed", async () => {
    const c = await ctx(u("leader", "vibes"), "vibes");
    const mk = (subject: string, dueAt: Date | null, extra: Record<string, unknown> = {}) =>
      createRecord(c, "activities", { subject, type: "TASK", dueAt: dueAt?.toISOString() ?? null, assigneeId: c.actor.id, ...extra });
    const now = Date.now();
    const { end } = dayWindow(0);
    const overdue = await mk("bucket-overdue", new Date(now - 2 * HOUR), { priority: "URGENT" });
    const today = end.getTime() - now > 2 * 60_000 ? await mk("bucket-today", new Date(now + Math.min(HOUR, (end.getTime() - now) / 2))) : null;
    const later = await mk("bucket-upcoming", new Date(end.getTime() + 24 * HOUR));
    const undated = await mk("bucket-undated", null);
    const done = await mk("bucket-done", new Date(now - HOUR));
    await updateRecord(c, "activities", done.id as string, { status: "DONE" });

    const ids = async (bucket: "overdue" | "today" | "upcoming" | "completed") =>
      (await listTasks(c, { bucket, tzOffset: 0, q: "bucket-" })).rows.map((r) => r.id);
    expect(await ids("overdue")).toContain(overdue.id);
    if (today) expect(await ids("today")).toContain(today.id);
    expect(await ids("upcoming")).toEqual(expect.arrayContaining([later.id, undated.id]));
    expect(await ids("completed")).toContain(done.id);
    expect(await ids("overdue")).not.toContain(done.id);

    const res = await listTasks(c, { bucket: "overdue", tzOffset: 0, q: "bucket-", priority: "URGENT" });
    expect(res.rows.map((r) => r.id)).toEqual([overdue.id]);
    expect(res.counts.completed).toBeGreaterThanOrEqual(1);

    const mine = await listMyTasks(await actor(u("leader", "vibes")), { bucket: "overdue", tzOffset: 0 });
    expect(mine.rows.some((r) => r.id === overdue.id && r._company === "vibes")).toBe(true);
  });

  it("priority defaults to MEDIUM and must be a known value", async () => {
    const c = await ctx(u("sales", "his"), "his");
    const t = await createRecord(c, "activities", { subject: "Priority default" });
    expect(t.priority).toBe("MEDIUM");
    await expectStatus(createRecord(c, "activities", { subject: "Bad priority", priority: "CRITICAL" }), 400);
  });
});

describe("task ↔ contract links", () => {
  it("only people who can read contracts may link a task to one, and others never see its title", async () => {
    const f = await ctx(FOUNDER, "plan-b");
    const contract = await db.contract.findFirstOrThrow({ where: { companyId: f.company.id, deletedAt: null } });
    const linked = await createRecord(f, "activities", { subject: "Renewal call", contractId: contract.id });
    expect(linked.contractId).toBe(contract.id);

    const sales = await ctx(u("sales", "plan-b"), "plan-b");
    expect(sales.canViewContracts).toBe(false);
    await expectStatus(createRecord(sales, "activities", { subject: "Sneaky link", contractId: contract.id }), 403);

    const list = await listRecords(sales, "activities", { q: "Renewal call" });
    expect(list.labels.contractId?.[contract.id]).toBe("🔒");
    const tasks = await listTasks(sales, { bucket: "upcoming", tzOffset: 0, q: "Renewal call" });
    expect(tasks.labels.contractId?.[contract.id]).toBe("🔒");

    // Founder sees the real title.
    const own = await listTasks(f, { bucket: "upcoming", tzOffset: 0, q: "Renewal call" });
    expect(own.labels.contractId?.[contract.id]).not.toBe("🔒");
  });

  it("a contract from another company cannot be linked", async () => {
    const vibes = await ctx(FOUNDER, "vibes");
    const pb = await db.company.findUniqueOrThrow({ where: { slug: "plan-b" } });
    const foreign = await db.contract.findFirstOrThrow({ where: { companyId: pb.id } });
    await expect(createRecord(vibes, "activities", { subject: "Cross-tenant", contractId: foreign.id })).rejects.toThrow();
  });
});
