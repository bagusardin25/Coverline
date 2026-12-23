/**
 * Copies the settings live try-on needs from .env to the linked Vercel project, production only.
 * Values go straight from the file to the Vercel CLI and are never printed. Usage: npm run vercel:env
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const SECRETS = ["CLOTHSY_API_KEY", "DATABASE_URL", "LIVE_ACCESS_CODE", "CRON_SECRET"];
const linked = JSON.parse(readFileSync(new URL("../.vercel/project.json", import.meta.url), "utf8"));
const missing = SECRETS.filter((k) => !process.env[k]);
if (missing.length) { console.error(`Belum ada isinya di .env: ${missing.join(", ")}`); process.exit(1); }

/** Everything here but the value is fixed text, so nothing secret reaches the command line. */
const add = (name, value, kind) => spawnSync(`vercel env add ${name} --environment production --type ${kind} --force --yes`, { shell: true, input: value, encoding: "utf8" });

console.log(`Mengisi proyek Vercel "${linked.projectName}" (production):`);
let failed = 0;
for (const [name, value, kind] of [...SECRETS.map((k) => [k, process.env[k], "secret"]), ["CLOTHSY_CREDIT_RESERVE", process.env.CLOTHSY_CREDIT_RESERVE || "2", "config"], ["NEXT_PUBLIC_USE_MOCK", "false", "config"]]) {
  const r = add(name, value, kind);
  if (r.status === 0) { console.log(`  ok     ${name}`); continue; }
  failed++;
  console.log(`  gagal  ${name}: ${`${r.stderr}${r.stdout}`.replaceAll(value, "***").trim().split("\n").at(-1)}`);
}
console.log(failed ? "Ada yang gagal. Kirim pesan di atas, isinya sudah disamarkan." : "Selesai. Situs belum berubah sampai di-deploy lagi.");
process.exit(failed ? 1 : 0);
