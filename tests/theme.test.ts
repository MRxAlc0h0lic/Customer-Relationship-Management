import { describe, expect, it } from "vitest";
import { PLANB } from "@/lib/theme";

describe("Plan B theme", () => {
  it("uses the Plan B palette", () => {
    expect(PLANB.page).toBe("#0c1220");
    expect(PLANB.brand).toBe("#0b3a82");
    expect(PLANB.teal).toBe("#0e9f8f");
    expect(PLANB.blue).toBe("#2563eb");
    expect(PLANB.barTo).toBe("#2b8bd9");
  });
});
