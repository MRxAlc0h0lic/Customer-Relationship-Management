import { execSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { seed } from "../prisma/seed-data";

/** Reset the dedicated test database to the current schema and load the seed once per run. */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url || !/test/i.test(url)) {
    throw new Error(`Refusing to reset a database whose URL does not contain "test": ${url}`);
  }
  execSync("npx prisma db push --force-reset --skip-generate --accept-data-loss", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: url },
  });
  const db = new PrismaClient({ datasourceUrl: url });
  await seed(db, { password: "TestPassw0rd!" });
  // Second run proves the seed is idempotent (no unique violations / duplicates).
  await seed(db, { password: "TestPassw0rd!" });
  await db.$disconnect();
}
