import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

// Layout contracts that a node test can check from source: things that broke in review.
const src = (p: string) => readFileSync(path.resolve(__dirname, "..", p), "utf8");
const rule = (css: string, selector: string) => {
  const i = css.indexOf(`${selector} {`);
  return i < 0 ? "" : css.slice(i, css.indexOf("}", i));
};

describe("UI layout contracts", () => {
  it("glass surfaces never set backdrop-filter on the element itself (it would trap position:fixed children)", () => {
    const css = src("src/app/globals.css");
    expect(rule(css, ".glass")).not.toMatch(/backdrop-filter/);
    expect(rule(css, ".glass")).not.toBe("");
  });

  it("modals and the record drawer render into document.body through a portal", () => {
    expect(src("src/components/ui.tsx")).toMatch(/createPortal\(/);
    expect(src("src/components/record-drawer.tsx")).toMatch(/createPortal\(/);
  });

  it("overdue text on KPI tiles uses a fixed dark rose, not a theme-mirrored scale", () => {
    expect(src("src/app/globals.css")).toMatch(/\.kpi-warn\s*\{[^}]*color:\s*#be123c/);
    expect(src("src/app/(app)/c/[company]/page.tsx")).not.toMatch(/text-rose-700/);
    expect(src("src/components/tower-overview.tsx")).not.toMatch(/text-rose-700/);
  });

  it("the phone drawer moves focus in, makes the page inert, and restores focus on close", () => {
    const shell = src("src/components/shell/app-shell.tsx");
    expect(shell).toMatch(/inert/);
    expect(shell).toMatch(/closeRef\.current\?\.focus\(\)/);
    expect(shell).toMatch(/menuRef\.current\?\.focus\(\)/);
  });
});
