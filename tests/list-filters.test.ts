import { describe, expect, it } from "vitest";
import { filterHref, filtersFromParams } from "@/lib/list-filters";

describe("list filters from the URL", () => {
  it("keeps only allowed f.<field> keys", () => {
    expect(filtersFromParams(new URLSearchParams("f.status=NEW&f.evil=1&status=X"), ["status", "ownerId"])).toEqual({ status: "NEW" });
  });

  it("drops empty and whitespace-only values and trims the rest", () => {
    expect(filtersFromParams(new URLSearchParams("f.status=%20%20&f.ownerId=%20u1%20"), ["status", "ownerId"])).toEqual({ ownerId: "u1" });
  });

  it("caps a value at 100 characters", () => {
    const out = filtersFromParams(new URLSearchParams(`f.status=${"a".repeat(500)}`), ["status"]);
    expect(out.status).toHaveLength(100);
  });

  it("builds an encoded filter link", () => {
    expect(filterHref("/c/plan-b/leads", "status", "NEW & co")).toBe("/c/plan-b/leads?f.status=NEW%20%26%20co");
  });

  it("appends to a link that already has a query", () => {
    expect(filterHref("/c/plan-b/pipeline?view=table", "status", "WON")).toBe("/c/plan-b/pipeline?view=table&f.status=WON");
  });
});
