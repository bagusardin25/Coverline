/**
 * Runs the site as a live build.
 *   npm run dev:live   real Clothsy, with the key in .env. Every try-on costs a credit.
 *   npm run dev:fake   a pretend Clothsy, free. The try-on code is "fake-code".
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const next = createRequire(import.meta.url).resolve("next/dist/bin/next"), env = { ...process.env, NEXT_PUBLIC_USE_MOCK: "false" };
if (process.argv.includes("--fake")) Object.assign(env, {
  NODE_OPTIONS: `--import=${pathToFileURL(fileURLToPath(new URL("./fake-clothsy.mjs", import.meta.url)))}`,
  CLOTHSY_API_KEY: "clothsy_live_fake", LIVE_ACCESS_CODE: "fake-code", CLOTHSY_CREDIT_RESERVE: "2",
  // Kept in memory, so pretend parties never mix with real ones.
  DATABASE_URL: "", POSTGRES_URL: "",
});
spawn(process.execPath, [next, "dev", "-p", process.env.PORT ?? "3107"], { env, stdio: "inherit" }).on("exit", (code) => process.exit(code ?? 0));
