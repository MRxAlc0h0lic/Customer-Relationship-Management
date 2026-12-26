import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { companyFeed } from "@/server/services/dashboard";
import { ctx, u } from "./helpers";

describe("dashboard activity feed", () => {
  it("never shows audit entries to a non-admin, only their own upcoming tasks", async () => {
    const c = await ctx(u("sales", "vibes"), "vibes");
    const feed = await companyFeed(c);
    expect(feed.audit).toBeNull();
    expect(feed.upcoming.length).toBeLessThanOrEqual(8);
    const ids = feed.upcoming.map((x) => x.id);
    const rows = await db.activity.findMany({ where: { id: { in: ids } } });
    const now = Date.now();
    for (const item of feed.upcoming) expect(item.overdue).toBe(item.dueAt !== null && new Date(item.dueAt).getTime() < now);
    for (const r of rows) {
      expect(r.companyId).toBe(c.company.id);
      expect(r.assigneeId === c.actor.id || (r.assigneeId === null && r.createdById === c.actor.id)).toBe(true);
    }
  });

  it("shows an admin only their own company's audit entries", async () => {
    const c = await ctx(u("admin", "vibes"), "vibes");
    const feed = await companyFeed(c);
    expect(feed.audit).not.toBeNull();
    expect(feed.audit!.length).toBeLessThanOrEqual(8);
    const rows = await db.auditLog.findMany({ where: { id: { in: feed.audit!.map((a) => a.id) } } });
    for (const r of rows) expect(r.companyId).toBe(c.company.id);
  });

  it("hides contract audit entries from an admin without contract access", async () => {
    const c = await ctx(u("admin", "vibes"), "vibes");
    expect(c.canViewContracts).toBe(false);
    const row = await db.auditLog.create({ data: { actorId: c.actor.id, companyId: c.company.id, action: "update", entity: "contracts", entityId: "feed-test" } });
    try {
      const feed = await companyFeed(c);
      expect(feed.audit!.some((a) => a.entity === "contracts")).toBe(false);
    } finally {
      await db.auditLog.delete({ where: { id: row.id } });
    }
  });
});
