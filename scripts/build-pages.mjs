// Builds the static GitHub Pages preview into out/ (STATIC_EXPORT=true). Cross-platform wrapper so
// `npm run build:pages` works the same on Windows and in GitHub Actions. PAGES_BASE_PATH overrides
// the sub-path (default /Customer-Relationship-Management; use "" for a root domain).
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const env = { ...process.env, STATIC_EXPORT: "true" };
const npx = (args) => {
  const r = spawnSync(process.platform === "win32" ? "npx.cmd" : "npx", args, { stdio: "inherit", env, shell: process.platform === "win32" });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
// Prisma types are needed for the project-wide typecheck; no database is contacted.
npx(["prisma", "generate"]);
npx(["next", "build"]);
// GitHub Pages runs Jekyll by default, which drops the _next/ folder; this file turns it off.
writeFileSync("out/.nojekyll", "");
console.log("Static preview written to out/");
