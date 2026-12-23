import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { db } from "@/server/db";
import { createRecord, listRecords } from "@/server/services/resource";
import { commitImport, parseWorkbook, previewImport, validateImport } from "@/server/services/import-export";
import {
  commitProfileImport,
  exportCompanyProfiles,
  previewProfileImport,
  updateCompanyProfile,
  validateProfileImport,
} from "@/server/services/company-profile";
import { PROFILE_REVISION, normalizeLifecycle, normalizeSegment, parseFoundedYear } from "@/lib/companies";
import { seed } from "../prisma/seed-data";
import { actor, ctx, expectStatus, FOUNDER, u } from "./helpers";

function book(sheets: Record<string, unknown[][]>, name = "book.xlsx") {
  const wb = XLSX.utils.book_new();
  for (const [sheet, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), sheet);
  return { buf: XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer, name };
}
const csv = (s: string) => ({ buf: Buffer.from("\uFEFF" + s, "utf8"), name: "sheet.csv" });
const company = (slug: string) => db.company.findUniqueOrThrow({ where: { slug } });

describe("company metadata", () => {
  it("is seeded for Plan B, Pixel Studio and HIS", async () => {
    const pb = await company("plan-b");
    expect(pb).toMatchObject({ foundedYear: 2017, scaleTier: "LARGE_DB", targetSegment: "B2B", lifecycleStatus: "ACTIVE" });
    const px = await company("pixel-studio");
    expect(px.targetSegment).toBe("B2B_AND_B2C");
    const his = await company("his");
    expect(his).toMatchObject({ legalName: "HIS Habib Institution Solutions", lifecycleStatus: "PRE_LAUNCH", profileRevision: PROFILE_REVISION });
    expect(his.scope).toMatch(/integrated identity/i);
    expect(his.scope).toMatch(/integrated administrative identity/i);
    expect(his.scopeAr).toContain("الهوية المتكاملة");
    expect(his.scopeAr).toContain("الهوية الإدارية المتكاملة");
    // HIS lead segment is a first-class column now, not a custom field.
    expect(await db.customFieldDef.count({ where: { companyId: his.id, key: "segment" } })).toBe(0);
    expect(await db.lead.count({ where: { companyId: his.id, segment: "B2C" } })).toBeGreaterThan(0);
  });

  it("the seed upgrades an older database once, then keeps Founder edits", async () => {
    const his = await company("his");
    // Simulate a database created before this revision.
    await db.company.update({ where: { id: his.id }, data: { profileRevision: 0, legalName: null, lifecycleStatus: "ACTIVE", scope: null, name: "HIS" } });
    await db.customFieldDef.create({ data: { companyId: his.id, entity: "leads", key: "segment", label: "Segment", type: "SELECT", options: ["B2B", "B2C"], required: true } });
    const legacy = await db.lead.create({ data: { companyId: his.id, title: "Legacy lead", customFields: { segment: "B2C", budget_range: "< 50K" } } });

    await seed(db, { password: "TestPassw0rd!" });
    const upgraded = await company("his");
    expect(upgraded).toMatchObject({ legalName: "HIS Habib Institution Solutions", lifecycleStatus: "PRE_LAUNCH", profileRevision: PROFILE_REVISION });
    expect(await db.customFieldDef.count({ where: { companyId: his.id, key: "segment" } })).toBe(0);
    const lead = await db.lead.findUniqueOrThrow({ where: { id: legacy.id } });
    expect(lead.segment).toBe("B2C");
    expect(lead.customFields).toEqual({ budget_range: "< 50K" });

    const f = await actor(FOUNDER);
    await updateCompanyProfile(f, his.id, { launchDate: "2027-03-01" });
    await seed(db, { password: "TestPassw0rd!" });
    expect((await company("his")).launchDate?.toISOString().slice(0, 10)).toBe("2027-03-01");
    await db.company.update({ where: { id: his.id }, data: { launchDate: null } });
  }, 180_000);

  it("only the Founder edits profiles, and every change is audited with a diff", async () => {
    const his = await company("his");
    const admin = await actor(u("admin", "his"));
    await expectStatus(updateCompanyProfile(admin, his.id, { lifecycleStatus: "ACTIVE" }), 403);
    const f = await actor(FOUNDER);
    await expectStatus(updateCompanyProfile(f, his.id, { foundedYear: "3017" }), 400);
    await expectStatus(updateCompanyProfile(f, his.id, { targetSegment: "B2X" }), 400);
    const updated = await updateCompanyProfile(f, his.id, { foundedYear: "2024", lifecycleStatus: "upcoming", targetSegment: "" });
    expect(updated).toMatchObject({ foundedYear: 2024, lifecycleStatus: "PRE_LAUNCH", targetSegment: "B2B_AND_B2C" }); // blank keeps the value
    const log = await db.auditLog.findFirstOrThrow({ where: { entity: "companies", entityId: his.id, action: "update_profile" }, orderBy: { createdAt: "desc" } });
    expect(log.diff).toMatchObject({ foundedYear: { from: null, to: 2024 } });
    await db.company.update({ where: { id: his.id }, data: { foundedYear: null } });
  });
});

describe("normalizers for spreadsheet values", () => {
  it("segments", () => {
    for (const v of ["B2B & B2C", "b2b+b2c", "B2B_AND_B2C", "Both", "كلاهما", "شركات وأفراد"]) expect(normalizeSegment(v)).toBe("B2B_AND_B2C");
    expect(normalizeSegment("corporate")).toBe("B2B");
    expect(normalizeSegment("أفراد")).toBe("B2C");
    expect(normalizeSegment("B2G")).toBeNull();
  });
  it("lifecycle", () => {
    for (const v of ["Pre-launch", "PRE_LAUNCH", "upcoming", "Coming soon", "قريباً", "قيد الإطلاق"]) expect(normalizeLifecycle(v)).toBe("PRE_LAUNCH");
    expect(normalizeLifecycle("Live")).toBe("ACTIVE");
    expect(normalizeLifecycle("closed")).toBeNull();
  });
  it("founded year", () => {
    const now = new Date("2026-12-23T00:00:00Z");
    expect(parseFoundedYear(2017, now)).toBe(2017);
    expect(parseFoundedYear("2017.0", now)).toBe(2017);
    expect(parseFoundedYear("est. 2017", now)).toBe(2017);
    expect(parseFoundedYear("٢٠١٧", now)).toBe(2017);
    expect(parseFoundedYear(new Date(2017, 5, 15), now)).toBe(2017);
    expect(parseFoundedYear(42917, now)).toBe(2017); // Excel serial for 2017-07-01
    expect(parseFoundedYear("2031", now)).toBeNaN();
    expect(parseFoundedYear("seventeen", now)).toBeNaN();
    expect(parseFoundedYear("", now)).toBeNull();
  });
});

describe("target segment rules", () => {
  it("Plan B is B2B-only; leads default to B2B", async () => {
    const c = await ctx(u("sales", "plan-b"), "plan-b");
    await expectStatus(createRecord(c, "leads", { title: "Consumer", segment: "B2C" }), 400);
    const lead = await createRecord(c, "leads", { title: "Corporate need" });
    expect(lead.segment).toBe("B2B");
  });

  it("Pixel Studio takes corporate accounts and individual clients", async () => {
    const c = await ctx(u("admin", "pixel-studio"), "pixel-studio");
    const ind = await createRecord(c, "accounts", { name: "Mariam Adel", clientType: "individual" });
    expect(ind.clientType).toBe("INDIVIDUAL");
    const corp = await createRecord(c, "accounts", { name: "Edita" });
    expect(corp.clientType).toBe("CORPORATE");
    const b2c = await createRecord(c, "leads", { title: "Wedding shoot order", segment: "B2C" });
    expect(b2c.segment).toBe("B2C");
    const open = await createRecord(c, "leads", { title: "Undecided" });
    expect(open.segment).toBeNull();
  });

  it("a B2B-only company cannot hold individual client accounts", async () => {
    const c = await ctx(u("admin", "vibes"), "vibes");
    await expectStatus(createRecord(c, "accounts", { name: "Some Person", clientType: "INDIVIDUAL" }), 400);
  });

  it("HIS (pre-launch) runs both segments and academy courses", async () => {
    const c = await ctx(u("sales", "his"), "his");
    for (const segment of ["B2B", "B2C"]) {
      const l = await createRecord(c, "leads", { title: `Waitlist ${segment}`, segment, customFields: { interest_track: "Integrated Identity" } });
      expect(l.segment).toBe(segment);
    }
    const courses = await listRecords(await ctx(u("admin", "his"), "his"), "cohorts");
    expect(courses.rows.map((r) => r.course).join(" ")).toContain("الهوية الإدارية المتكاملة");
  });
});

describe("excel import: per-company sheets and metadata", () => {
  const leadsBook = () =>
    book({
      Vibes: [["Title", "Segment"], ["Vibes lead", "B2B"]],
      "Plan B": [["Title", "Segment"], ["PB sheet lead 1", "Corporate"], ["PB sheet lead 2", "شركات"], ["PB sheet lead 3", "B2C"]],
      HIS: [["Title", "Segment"], ["HIS lead", "B2C"]],
    });

  it("opens the sheet named for the current workspace", async () => {
    const pb = await ctx(u("admin", "plan-b"), "plan-b");
    const p = await previewImport(pb, "leads", leadsBook());
    expect(p.sheet).toBe("Plan B");
    expect(p.mapping).toMatchObject({ Title: "title", Segment: "segment" });
    const vb = await ctx(u("admin", "vibes"), "vibes");
    expect((await previewImport(vb, "leads", leadsBook())).sheet).toBe("Vibes");
  });

  it("refuses another company's sheet and workbooks without one for this company", async () => {
    const pb = await ctx(u("admin", "plan-b"), "plan-b");
    await expectStatus(previewImport(pb, "leads", leadsBook(), "Vibes"), 400);
    const lo = await ctx(u("admin", "lead-organization"), "lead-organization");
    await expectStatus(previewImport(lo, "leads", leadsBook()), 400);
    // A neutral sheet name is fine.
    expect((await previewImport(lo, "leads", book({ Sheet1: [["Title"], ["x"]] }))).sheet).toBe("Sheet1");
  });

  it("checks lead segments against the company's target segment, row by row", async () => {
    const pb = await ctx(u("admin", "plan-b"), "plan-b");
    const v = await validateImport(pb, "leads", leadsBook(), { Title: "title", Segment: "segment" });
    expect(v.valid.map((x) => x.row)).toEqual([2, 3]);
    expect(v.errors).toEqual([{ row: 4, errors: [expect.stringMatching(/B2B only/)] }]);
    const res = await commitImport(pb, "leads", leadsBook(), { Title: "title", Segment: "segment" }, { mode: "valid_only" });
    expect(res.committed).toBe(2);
    expect(await db.lead.count({ where: { companyId: pb.company.id, title: { startsWith: "PB sheet lead" }, segment: "B2B" } })).toBe(2);
  });

  it("imports Pixel accounts as corporate or individual clients", async () => {
    const px = await ctx(u("admin", "pixel-studio"), "pixel-studio");
    const file = csv("Name,Client type\nPX Corp A,Corporate\nPX Person B,أفراد\nPX Person C,Individual\n");
    const p = await previewImport(px, "accounts", file);
    expect(p.mapping).toMatchObject({ Name: "name", "Client type": "clientType" });
    const res = await commitImport(px, "accounts", file, p.mapping, { mode: "all_or_nothing" });
    expect(res.committed).toBe(3);
    const rows = await db.account.findMany({ where: { companyId: px.company.id, name: { startsWith: "PX " } }, orderBy: { name: "asc" } });
    expect(rows.map((r) => r.clientType)).toEqual(["CORPORATE", "INDIVIDUAL", "INDIVIDUAL"]);
    const vb = await ctx(u("admin", "vibes"), "vibes");
    const v = await validateImport(vb, "accounts", csv("Name,Client type\nVB Person,أفراد\n"), { Name: "name", "Client type": "clientType" });
    expect(v.errors).toHaveLength(1);
  });

  it("a Workspace column rejects rows that belong to another company", async () => {
    const pb = await ctx(u("admin", "plan-b"), "plan-b");
    const file = csv("Title,Workspace\nWS lead 1,Plan B\nWS lead 2,Vibes\nWS lead 3,\nWS lead 4,Nope Inc\nWS lead 5,بلان بي\n");
    const p = await previewImport(pb, "leads", file);
    expect(p.mapping.Workspace).toBe("@company");
    const v = await validateImport(pb, "leads", file, p.mapping);
    expect(v.valid.map((x) => x.row)).toEqual([2, 4, 6]);
    expect(v.errors.map((e) => e.row)).toEqual([3, 5]);
    expect(v.errors[0].errors[0]).toMatch(/belongs to Vibes/);
  });

  it("parseWorkbook reports a missing sheet", () => {
    expect(() => parseWorkbook(book({ A: [["x"], [1]] }).buf, "b.xlsx", "B")).toThrow(/not found/);
  });
});

describe("company profile import (Founder)", () => {
  const profiles = () =>
    book({
      Notes: [["Read me"], ["Company profiles are on the next sheet"]],
      Companies: [
        ["Company", "Founded_Year", "Target Segment", "Status", "Scale"],
        ["plan-b", 2017, "B2B", "Active", ""],
        ["بيكسل ستوديو", "", "B2B & B2C", "", ""],
        ["HIS Habib Institution Solutions", "", "both", "Upcoming", ""],
        ["Lead Events", "٢٠١٩", "", "", ""],
        ["Unknown Co", 2010, "", "", ""],
        ["vibes", "nineteen", "", "", ""],
        ["Plan B", "", "", "", "large"],
        ["lead-organization", new Date(2020, 5, 15), "B2C", "", ""],
      ],
    });
  const mapping = { Company: "company", Founded_Year: "foundedYear", "Target Segment": "targetSegment", Status: "lifecycleStatus", Scale: "scaleTier" };

  it("previews the Companies sheet and maps the columns", async () => {
    const f = await actor(FOUNDER);
    const p = await previewProfileImport(f, profiles());
    expect(p.sheet).toBe("Companies");
    expect(p.mapping).toEqual(mapping);
    await expectStatus(previewProfileImport(await actor(u("admin", "plan-b")), profiles()), 403);
  });

  it("validates per row and commits in one transaction, preserving blank cells", async () => {
    const f = await actor(FOUNDER);
    const v = await validateProfileImport(f, profiles(), mapping);
    expect(v.valid.map((x) => x.row)).toEqual([2, 3, 4, 5, 9]);
    expect(v.errors.map((e) => e.row)).toEqual([6, 7, 8]);
    expect(v.errors[0].errors[0]).toMatch(/Unknown company/);
    expect(v.errors[1].errors[0]).toMatch(/Founded year/);
    expect(v.errors[2].errors[0]).toMatch(/already appears on row 2/);

    const none = await commitProfileImport(f, profiles(), mapping, { mode: "all_or_nothing" });
    expect(none.committed).toBe(0);
    expect((await company("lead-events")).foundedYear).toBeNull();

    const res = await commitProfileImport(f, profiles(), mapping, { mode: "valid_only" });
    expect(res.committed).toBe(5);
    expect(res.updated).toBe(2); // Lead Events + Lead Organization; the others already matched
    expect(await company("lead-events")).toMatchObject({ foundedYear: 2019, targetSegment: "B2B_AND_B2C", lifecycleStatus: "ACTIVE" });
    expect((await company("lead-organization")).foundedYear).toBe(2020);
    expect(await company("plan-b")).toMatchObject({ foundedYear: 2017, scaleTier: "LARGE_DB", targetSegment: "B2B" });
    expect(await company("pixel-studio")).toMatchObject({ targetSegment: "B2B_AND_B2C" });
    expect(await company("his")).toMatchObject({ lifecycleStatus: "PRE_LAUNCH", targetSegment: "B2B_AND_B2C", legalName: "HIS Habib Institution Solutions" });
    const audits = await db.auditLog.count({ where: { entity: "companies", action: "import_profile" } });
    expect(audits).toBe(2);

    await db.company.updateMany({ where: { slug: { in: ["lead-events", "lead-organization"] } }, data: { foundedYear: null } });
  });

  it("exports a sheet that re-imports with no changes", async () => {
    const f = await actor(FOUNDER);
    const out = await exportCompanyProfiles(f, "xlsx");
    const file = { buf: out.body, name: "profiles.xlsx" };
    const p = await previewProfileImport(f, file);
    expect(Object.values(p.mapping)).toEqual(expect.arrayContaining(["company", "foundedYear", "targetSegment", "lifecycleStatus", "scaleTier", "legalName", "scope", "scopeAr"]));
    const res = await commitProfileImport(f, file, p.mapping, { mode: "all_or_nothing" });
    expect(res.errors).toEqual([]);
    expect(res.updated).toBe(0);
  });
});

describe("large-database pagination (Plan B)", () => {
  it("keyset pages cover every row exactly once and stay inside the tenant", async () => {
    const c = await ctx(u("admin", "plan-b"), "plan-b");
    const first = await listRecords(c, "leads", { pageSize: 3 });
    expect(first.scaleTier).toBe("LARGE_DB");
    const seen: string[] = first.rows.map((r) => r.id as string);
    let cursor = first.nextCursor;
    while (cursor) {
      const page = await listRecords(c, "leads", { pageSize: 3, cursor, skipCount: true });
      expect(page.total).toBe(-1);
      seen.push(...page.rows.map((r) => r.id as string));
      cursor = page.nextCursor;
    }
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.length).toBe(first.total);

    const vibesLead = await db.lead.findFirstOrThrow({ where: { company: { slug: "vibes" } } });
    const foreign = await listRecords(c, "leads", { pageSize: 3, cursor: vibesLead.id });
    expect(foreign.rows).toEqual([]);
  });

  it("defaults to large pages and filters by created date", async () => {
    const c = await ctx(u("admin", "plan-b"), "plan-b");
    expect((await listRecords(c, "leads")).pageSize).toBe(200);
    const future = await listRecords(c, "leads", { createdFrom: "2999-01-01" });
    expect(future.total).toBe(0);
    const vb = await ctx(u("admin", "vibes"), "vibes");
    expect((await listRecords(vb, "leads")).pageSize).toBe(50);
  });
});
