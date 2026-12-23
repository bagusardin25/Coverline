/**
 * Runs the storage tests on a real PostgreSQL that exists only for the test: its own folder, its own port, deleted afterwards.
 * Needs PostgreSQL's programs. Set PG_BIN if they aren't on the path. Usage: npm run test:db
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const exe = process.platform === "win32" ? ".exe" : "";
const bin = [process.env.PG_BIN, ...(process.env.PATH ?? "").split(path.delimiter), "C:/Program Files/PostgreSQL/16/bin", "/usr/lib/postgresql/16/bin"].find((d) => d && existsSync(path.join(d, `initdb${exe}`)));
if (!bin) { console.error("PostgreSQL's programs weren't found. Set PG_BIN to the folder with initdb in it."); process.exit(1); }

const home = mkdtempSync(path.join(tmpdir(), "coverline-pg-")), data = path.join(home, "data"), port = process.env.TEST_PG_PORT ?? "55433";
const url = (user) => `postgres://${user}@127.0.0.1:${port}/postgres`, tool = (name) => path.join(bin, name + exe);
const made = spawnSync(tool("initdb"), ["-D", data, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--no-sync", "--locale=C"], { encoding: "utf8" });
if (made.status !== 0) { console.error(made.stderr || made.stdout); rmSync(home, { recursive: true, force: true }); process.exit(1); }

const server = spawn(tool("postgres"), ["-D", data, "-p", port, "-c", "listen_addresses=127.0.0.1", "-c", "fsync=off", "-c", "log_min_messages=fatal"], { stdio: ["ignore", "ignore", "inherit"] });
let code = 1;
try {
  for (let i = 0; i < 80 && spawnSync(tool("pg_isready"), ["-h", "127.0.0.1", "-p", port, "-U", "postgres", "-d", "postgres"]).status !== 0; i++) await new Promise((r) => setTimeout(r, 150));
  // The setup runs as the owner, the tests as the app's own role, like in production.
  const env = { ...process.env, DATABASE_URL: url("postgres"), TEST_DATABASE_URL: url("coverline_app"), TEST_OWNER_URL: url("postgres") }, run = (...args) => spawnSync(process.execPath, args, { env, stdio: "inherit" }).status ?? 1;
  const sql = (q) => spawnSync(tool("psql"), ["-h", "127.0.0.1", "-p", port, "-U", "postgres", "-d", "postgres", "-qc", q], { stdio: "inherit" }).status ?? 1;
  // Twice, because running the setup again must be harmless.
  code = run("scripts/db-setup.mts") || run("scripts/db-setup.mts") || sql("alter role coverline_app login") || run("node_modules/vitest/vitest.mjs", "run", "--no-file-parallelism", "tests/postgres.test.ts", "tests/service.test.ts", ...process.argv.slice(2));
} finally {
  spawnSync(tool("pg_ctl"), ["-D", data, "-m", "immediate", "-w", "stop"]);
  server.kill();
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
process.exit(code);
