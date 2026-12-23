import { PrismaClient } from "@prisma/client";
import { seed } from "./seed-data";

const db = new PrismaClient();

const bulk = Number(process.env.SEED_PLAN_B_ROWS ?? 0);

seed(db, { log: true, planBBulkRows: Number.isFinite(bulk) ? bulk : 0 })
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
