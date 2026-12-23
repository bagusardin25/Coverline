/**
 * Stands in for Clothsy's API while the live screens are being worked on, so testing them costs no credits.
 * It follows the public docs, waits a few seconds, then hands back the person's own photo as the "result".
 * A long-sleeved garment comes back as the model in long sleeves, so the fix has something new to measure.
 * The model with a headscarf gets the pictures Clothsy really made of her, so her neckline is the real one.
 * Loaded only by `npm run dev:fake`. Nothing in the app imports it.
 */
import { readFileSync } from "node:fs";

const file = (path) => readFileSync(new URL(`../public/${path}`, import.meta.url));
const LONG = file("models/hana.jpg"), MIDI = file("real/sena-midi.jpg"), JACKET = file("real/sena-midi-jacket.jpg");
const same = (a, b) => !!a && Buffer.from(a).equals(b);
/** What the try-on should look like, given who is in the picture. */
const result = (title, under) => (same(under, MIDI) && /jacket/i.test(title) ? JACKET : /^long-sleeve/i.test(title) ? LONG : same(under, LONG) ? MIDI : under);
const HOST = "api.clothsyai.fabricvton.com", real = globalThis.fetch;
const uploads = new Map(), jobs = new Map();
let credits = 20, n = 0, last = "";
const json = (body, status = 200) => Response.json(body, { status });
const DELAY = Number(process.env.FAKE_SECONDS ?? 5) * 1000;

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.hostname !== HOST) return real(input, init);
  const path = url.pathname.replace("/api/v1", ""), method = init.method ?? "GET";
  if (path === "/account") return json({ credits, scope: "account" });
  if (path === "/images" && method === "POST") {
    const bytes = new Uint8Array(await init.body.get("file").arrayBuffer()), id = `img_${++n}`;
    uploads.set(id, bytes);
    return json({ id, expiresAt: new Date(Date.now() + 24 * 3_600_000).toISOString() }, 201);
  }
  if (path === "/tryons" && method === "POST") {
    const key = new Headers(init.headers).get("idempotency-key"), body = JSON.parse(String(init.body));
    const known = [...jobs.values()].find((j) => j.key === key);
    if (!known) {
      credits--;
      const under = body.personImageUrl ? jobs.get(body.personImageUrl.split("/").at(-1))?.picture : uploads.get(body.personImageId);
      // The id carries its start time, so a second server with its own copy of this file can follow the same try-on.
      last = `job-${Date.now()}-${++n}`;
      jobs.set(last, { id: last, key, at: Date.now(), picture: result(body.title ?? "", under) });
      console.log(`[fake clothsy] try-on ${n}: ${body.title}`);
    }
    const j = known ?? jobs.get(last);
    return json({ id: j.id, status: "pending", pollUrl: `/api/v1/tryons/${j.id}` }, 202);
  }
  const id = path.split("/").at(-1), started = /^job-(\d+)-\d+$/.exec(id)?.[1];
  const job = jobs.get(id) ?? (started && { id, at: Number(started), picture: LONG });
  if (job && path.startsWith("/tryons/")) return Date.now() - job.at < DELAY ? json({ id: job.id, status: "pending", resultUrl: null }) : json({ id: job.id, status: "success", resultUrl: `https://${HOST}/i/${job.id}` });
  if (job && url.pathname.startsWith("/i/")) return new Response(job.picture, { headers: { "content-type": "image/jpeg" } });
  return json({ error: "NOT_FOUND", code: "NOT_FOUND" }, 404);
};
