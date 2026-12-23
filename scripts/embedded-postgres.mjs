// Runs a real PostgreSQL 17 server from npm binaries — for machines without Docker.
// Usage: npm run db:embedded   (leave it running; Ctrl+C to stop)
// Creates the same user/databases as docker-compose.yml so .env.example works unchanged.
import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";
import path from "node:path";

const port = Number(process.env.PGPORT ?? 5432);
const databaseDir = path.resolve(process.env.PGDATA_DIR ?? ".pg-data");
const fresh = !existsSync(path.join(databaseDir, "PG_VERSION"));

const pg = new EmbeddedPostgres({
  databaseDir,
  user: "control",
  password: "control",
  port,
  persistent: true,
  // Without this, initdb on Windows inherits the ANSI code page (WIN1252), which cannot store Arabic.
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
  onLog: () => {},
});

if (fresh) await pg.initialise();
await pg.start();
{
  const client = pg.getPgClient();
  await client.connect();
  const { rows } = await client.query("SHOW server_encoding");
  await client.end();
  if (rows[0].server_encoding !== "UTF8") {
    await pg.stop();
    console.error(`The cluster in ${databaseDir} uses ${rows[0].server_encoding}, not UTF8, so Arabic text cannot be stored.`);
    console.error("Stop this script, delete that folder (it only holds local dev data) and run `npm run db:embedded` again.");
    process.exit(1);
  }
}
for (const name of ["control_platform", "control_platform_test"]) {
  try {
    await pg.createDatabase(name);
  } catch {
    /* already exists */
  }
}
console.log(`PostgreSQL ready on postgresql://control:control@localhost:${port} (data: ${databaseDir})`);

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
setInterval(() => {}, 1 << 30);
