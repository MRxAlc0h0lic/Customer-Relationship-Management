import { existsSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

// Load .env (SEED_PASSWORD, SEED_ADMIN_*) without overriding variables already set by the shell or host.
if (existsSync(".env")) process.loadEnvFile(".env");
import { seed } from "./seed-data";

const db = new PrismaClient();

const bulk = Number(process.env.SEED_PLAN_B_ROWS ?? 0);

const admin = process.env.SEED_ADMIN_EMAIL && process.env.SEED_ADMIN_PASSWORD
  ? { email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD, name: process.env.SEED_ADMIN_NAME }
  : null;

seed(db, { log: true, planBBulkRows: Number.isFinite(bulk) ? bulk : 0, admin })
  .then((r) => {
    console.log("\nSeed complete (idempotent — safe to re-run).");
    console.log(`Founder login: ${r.founderEmail}`);
    console.log("Role logins:   <role>.<company-slug>@group.example  e.g. admin.plan-b@group.example, sales.vibes@group.example");
    console.log("Multi-company: sara.multi@group.example (Vibes admin, Pixel sales, Plan B viewer)");
    console.log("Password for all seeded accounts: the SEED_PASSWORD value (default ControlTower#2026)");
  })
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
