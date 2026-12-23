import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { db } from "@/server/db";
import { commitImport, exportRows, parseWorkbook, previewImport, validateImport } from "@/server/services/import-export";
import { ctx, expectStatus, u } from "./helpers";

const csv = (s: string) => ({ buf: Buffer.from("\uFEFF" + s, "utf8"), name: "sheet.csv" });

describe("excel / csv importer", () => {
  it("parses Arabic CSV and auto-detects column mapping", async () => {
    const c = await ctx(u("admin", "plan-b"), "plan-b");
    const file = csv("الاسم,اسم العائلة,البريد الإلكتروني,الهاتف,الشركة\nسامي,عادل,sami@corp.example,+20 100 000 0001,Corp A\n");
    const p = await previewImport(c, "contacts", file);
    expect(p.totalRows).toBe(1);
    expect(p.mapping).toMatchObject({
      "الاسم": "firstName",
      "اسم العائلة": "lastName",
      "البريد الإلكتروني": "email",
      "الهاتف": "phone",
      "الشركة": "organization",
    });
  });

  it("reads real .xlsx workbooks including Excel dates", async () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ["Number", "Account", "Issued", "Due", "Amount", "Status"],
      ["PB-IMP-1", "CIB", new Date("2027-01-05"), new Date("2027-02-05"), 15000, "sent"],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Invoices");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    const parsed = parseWorkbook(buf, "inv.xlsx");
    expect(parsed.sheet).toBe("Invoices");
    expect(parsed.rows).toHaveLength(1);

    const c = await ctx(u("admin", "plan-b"), "plan-b");
    const mapping = { Number: "number", Account: "accountId", Issued: "issueDate", Due: "dueDate", Amount: "amount", Status: "status" };
    const res = await commitImport(c, "invoices", { buf, name: "inv.xlsx" }, mapping, { mode: "all_or_nothing" });
    expect(res.committed).toBe(1);
    const inv = await db.invoice.findFirstOrThrow({ where: { companyId: c.company.id, number: "PB-IMP-1" }, include: { account: true } });
    expect(inv.account?.name).toBe("CIB"); // reference resolved by name inside Plan B
    expect(inv.status).toBe("SENT");
    expect(Number(inv.amount)).toBe(15000);
  });

  it("validates rows, reports errors with row numbers, and commits only valid rows", async () => {
    const c = await ctx(u("admin", "plan-b"), "plan-b");
    const file = csv(
      [
        "Title,Source,Status,Score,Owner",
        "Import lead A,Website,NEW,10,sales.plan-b@group.example",
        ",Website,NEW,10,", // missing title
        "Import lead C,Referral,NOT_A_STATUS,5,",
        "Import lead D,Referral,qualified,abc,", // bad score
        "Import lead E,Referral,contacted,7,sales.vibes@group.example", // owner from another company
        "Import lead F,LinkedIn,,,",
      ].join("\n"),
    );
    const mapping = { Title: "title", Source: "source", Status: "status", Score: "score", Owner: "ownerId" };
    const v = await validateImport(c, "leads", file, mapping);
    expect(v.valid.map((x) => x.row)).toEqual([2, 7]);
    expect(v.errors.map((e) => e.row)).toEqual([3, 4, 5, 6]);

    const before = await db.lead.count({ where: { companyId: c.company.id } });
    const all = await commitImport(c, "leads", file, mapping, { mode: "all_or_nothing" });
    expect(all.committed).toBe(0);
    expect(await db.lead.count({ where: { companyId: c.company.id } })).toBe(before);

    const res = await commitImport(c, "leads", file, mapping, { mode: "valid_only" });
    expect(res.committed).toBe(2);
    expect(await db.lead.count({ where: { companyId: c.company.id } })).toBe(before + 2);
    const job = await db.importJob.findFirstOrThrow({ where: { companyId: c.company.id, entity: "leads", status: "COMMITTED" }, orderBy: { createdAt: "desc" } });
    expect(job.successRows).toBe(2);
    expect(job.errorRows).toBe(4);
  });

  it("a database failure rolls back the whole import", async () => {
    const c = await ctx(u("admin", "plan-b"), "plan-b");
    // Duplicate invoice numbers inside one file pass row validation but violate the unique index.
    const file = csv("Number,Issued,Due,Amount\nPB-DUP-1,2027-01-01,2027-02-01,100\nPB-DUP-1,2027-01-01,2027-02-01,200\n");
    const mapping = { Number: "number", Issued: "issueDate", Due: "dueDate", Amount: "amount" };
    await expectStatus(commitImport(c, "invoices", file, mapping, { mode: "valid_only" }), 400);
    expect(await db.invoice.count({ where: { companyId: c.company.id, number: "PB-DUP-1" } })).toBe(0);
  });

  it("import and export are role-gated", async () => {
    const sales = await ctx(u("sales", "plan-b"), "plan-b");
    await expectStatus(previewImport(sales, "leads", csv("Title\nx\n")), 403);
    await expectStatus(exportRows(sales, "leads", "csv"), 403);
    const admin = await ctx(u("admin", "plan-b"), "plan-b");
    await expectStatus(previewImport(admin, "contracts", csv("Title\nx\n")), 403);
    const out = await exportRows(admin, "leads", "csv");
    const text = out.body.toString("utf8");
    expect(text).toContain("Title");
    expect(text).not.toContain("Lead Organization —"); // no other tenant's rows
  });
});
