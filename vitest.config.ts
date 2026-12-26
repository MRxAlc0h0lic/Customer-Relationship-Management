import { defineConfig } from "vitest/config";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// Minimal .env reader so tests work without extra dependencies.
function loadEnv(file: string): Record<string, string> {
  if (!existsSync(file)) return {};
  const out: Record<string, string> = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/.exec(line);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

const env = { ...loadEnv(path.resolve(__dirname, ".env")), ...process.env } as Record<string, string>;
const testDb = env.TEST_DATABASE_URL;
if (!testDb) throw new Error("TEST_DATABASE_URL is not set (see .env.example)");
process.env.TEST_DATABASE_URL = testDb;

export default defineConfig({
  // Component tests render with react-dom/server; use the automatic JSX runtime like Next does.
  esbuild: { jsx: "automatic" },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "server-only": path.resolve(__dirname, "tests/stubs/server-only.ts"),
    },
  },
  test: {
    environment: "node",
    globalSetup: ["tests/global-setup.ts"],
    env: { DATABASE_URL: testDb, TEST_DATABASE_URL: testDb },
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 180_000,
  },
});
