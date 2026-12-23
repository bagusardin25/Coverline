/**
 * Stage 0: four real try-ons that decide whether Coverline can work.
 *   A  dress on a person with a headscarf      B  open jacket over result A
 *   C  same dress on a person without one      D  wide trousers under result A
 * D runs only when --trousers is given.
 * Usage: npm run stage0 -- --hijab a.jpg --plain b.jpg --dress d.jpg --layer l.jpg [--trousers t.jpg] --spend 3|4
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { Clothsy, ClothsyError } from "clothsy-ai";

const { values: v } = parseArgs({ options: { hijab: { type: "string" }, plain: { type: "string" }, dress: { type: "string" }, layer: { type: "string" }, trousers: { type: "string" }, spend: { type: "string" } } });
const stop = (why: string): never => { console.error(why); process.exit(1); };

if (!process.env.CLOTHSY_API_KEY) stop("CLOTHSY_API_KEY belum ada di .env.");
const files = Object.fromEntries((["hijab", "plain", "dress", "layer"] as const).map((k) => [k, v[k] ?? stop(`Kurang --${k} <file>.`)])) as Record<"hijab" | "plain" | "dress" | "layer", string>;
const need = v.trousers ? 4 : 3;

const clothsy = new Clothsy();
const before = await clothsy.account.credits();
console.log(`Sisa credit: ${before}`);
if (v.spend !== String(need)) stop(`Ini memakai sampai ${need} credit. Tambahkan --spend ${need} untuk menjalankan.`);
if (before < need) stop(`Butuh minimal ${need} credit.`);

const OUT = "evidence/stage0";
await mkdir(OUT, { recursive: true });
const up = async (file: string) => (await clothsy.images.upload(await readFile(file), { contentType: file.endsWith(".png") ? "image/png" : "image/jpeg" })).id;
const rows: object[] = [];

async function test(id: string, what: string, person: { imageId: string } | { url: string }, garment: string, title: string) {
  const t0 = Date.now();
  try {
    const done = await clothsy.tryons.run({ person, garment: { imageId: garment }, title, consent: true });
    const bytes = new Uint8Array(await (await fetch(done.resultUrl)).arrayBuffer());
    await writeFile(`${OUT}/${id}.jpg`, bytes);
    rows.push({ id, what, status: "success", ms: Date.now() - t0 });
    console.log(`${id} selesai dalam ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    return done.resultUrl;
  } catch (e) {
    rows.push({ id, what, status: "failed", ms: Date.now() - t0, code: e instanceof ClothsyError ? e.code : "UNKNOWN" });
    console.log(`${id} gagal: ${e instanceof ClothsyError ? e.code : e}`);
    return null;
  }
}

const [hijab, plain, dress, layer, trousers] = await Promise.all([up(files.hijab), up(files.plain), up(files.dress), up(files.layer), v.trousers ? up(v.trousers) : null]);
const DRESS = "Short-sleeve A-line midi dress, scoop neck, aubergine crepe";
const [a] = await Promise.all([test("A", "gaun pada foto berhijab", { imageId: hijab }, dress, DRESS), test("C", "gaun pada foto tanpa hijab", { imageId: plain }, dress, DRESS)]);
if (a) await Promise.all([test("B", "jaket di atas hasil A", { url: a }, layer, "Open-front jacket with long sleeves, ivory linen"), trousers && test("D", "celana di bawah hasil A", { url: a }, trousers, "Wide-leg trousers, ankle length, black")]);

const after = await clothsy.account.credits();
await writeFile(`${OUT}/results.json`, JSON.stringify({ at: new Date().toISOString(), creditsBefore: before, creditsAfter: after, rows }, null, 2));
console.log(`Selesai. Credit terpakai: ${before - after}. Gambar ada di ${OUT}/.`);
