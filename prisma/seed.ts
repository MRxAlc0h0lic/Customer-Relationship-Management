import { existsSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

// Load .env (SEED_PASSWORD, SEED_ADMIN_*) without overriding variables already set by the shell or host.
if (existsSync(".env")) process.loadEnvFile(".env");
import { seed } from "./seed-data";

// A database that is not on this machine (Supabase, Neon, …) is treated like production.
const dbHost = (() => {
  try {
    return new URL(process.env.DATABASE_URL ?? "").hostname;
  } catch {
    return "";
  }
})();
const hosted = !!dbHost && !["localhost", "127.0.0.1", "::1", "[::1]"].includes(dbHost);

// Demo accounts share SEED_PASSWORD. Its fallback and the .env.example placeholder are public, so a
// hosted seed must be given a strong value of its own.
const seedPassword = process.env.SEED_PASSWORD ?? "";
if (hosted && (seedPassword.length < 12 || ["ControlTower#2026", "change-me-before-seeding"].includes(seedPassword))) {
  console.error(`Refusing to seed ${dbHost}: set SEED_PASSWORD to a strong value of at least 12 characters (not the default) for the demo accounts.`);
  process.exit(1);
}

const db = new PrismaClient();

const bulk = Number(process.env.SEED_PLAN_B_ROWS ?? 0);

const admin = process.env.SEED_ADMIN_EMAIL && process.env.SEED_ADMIN_PASSWORD
  ? { email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD, name: process.env.SEED_ADMIN_NAME }
  : null;

// Second founder-level account (co-founder). Credentials come only from the environment.
const isProd = process.env.NODE_ENV === "production" || !!process.env.VERCEL || hosted;
const coPassword = process.env.SEED_COFOUNDER_PASSWORD ?? "";
const weak = coPassword.length > 0 && coPassword.length < 10; // below the app's password policy
const cofounder = process.env.SEED_COFOUNDER_EMAIL && coPassword
  ? {
      email: process.env.SEED_COFOUNDER_EMAIL,
      password: coPassword,
      name: process.env.SEED_COFOUNDER_NAME,
      nameAr: process.env.SEED_COFOUNDER_NAME_AR,
      // Rotate before production: forced when asked, and always for a weak password on a production host.
      mustResetPassword: process.env.SEED_COFOUNDER_ROTATE === "true" || (isProd && weak),
    }
  : null;
if (cofounder && weak) {
  console.warn(
    `⚠ SEED_COFOUNDER_PASSWORD is shorter than the 10-character policy. Local/seed use only — rotate it before production` +
      (cofounder.mustResetPassword ? " (a change will be required at first sign-in)." : " (set SEED_COFOUNDER_ROTATE=\"true\" to force a change at first sign-in)."),
  );
}

seed(db, { log: true, planBBulkRows: Number.isFinite(bulk) ? bulk : 0, admin, founders: cofounder ? [cofounder] : [], demoFounder: process.env.SEED_DEMO_FOUNDER !== "false" })
  .then((r) => {
    console.log("\nSeed complete (idempotent — safe to re-run).");
    console.log(`Records attributed to: ${r.founderEmail}`);
    console.log("Role logins:   <role>.<company-slug>@group.example  e.g. admin.plan-b@group.example, sales.vibes@group.example");
    console.log("Multi-company: sara.multi@group.example (Vibes admin, Pixel sales, Plan B viewer)");
    console.log("Password for all seeded accounts: the SEED_PASSWORD value (default ControlTower#2026)");
  })
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
