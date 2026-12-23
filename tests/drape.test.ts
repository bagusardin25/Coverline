import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { WAIST_Y, hemY } from "@/lib/three/body";
import { Drape, KEEP_DOWN, Swing, place, type Cut } from "@/lib/three/drape";
import index from "@/lib/three/figure-index.json";

/** The same skirts the site loads, read straight from the packed file. */
const data = (() => { const b = gunzipSync(readFileSync("public/figure/figure.pack")); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; })();
const grids = Object.fromEntries(Object.entries(index.skirts).map(([name, k]) => {
  const n = k.cols * k.rows, raw = new Int16Array(data, k.at, n * 3), position = new Float32Array(n * 3);
  for (let c = 0, i = 0; c < 3; c++) for (let v = 0, r = 0; r < n; r++, i++) { v = ((v + raw[i]!) << 16) >> 16; position[r * 3 + c] = v / index.scale; }
  return [name, { cols: k.cols, rows: k.rows, position, shade: new Float32Array(n) }];
})) as unknown as ConstructorParameters<typeof Drape>[0];

const COLS = 128, ROWS = 36;
const cutTo = (cut: Cut, leg: number) => { const d = new Drape(grids, COLS, ROWS); d.shape(cut, cut, 1, hemY(leg)); return d; };
const point = (d: Drape, i: number) => [d.position[i * 3]!, d.position[i * 3 + 1]!, d.position[i * 3 + 2]!] as const;
const hem = (d: Drape, s: Swing, time = 0) => Array.from({ length: COLS }, (_, c) => place(point(d, (ROWS - 1) * COLS + c), s.rows, time));
const width = (ring: number[][]) => ring.reduce((n, p) => n + Math.hypot(p[0]!, p[2]!), 0) / ring.length;

describe("the skirt", () => {
  it.each([["aline", 0.68], ["aline", 1], ["column", 0.98], ["wrap", 0.52]] as const)("hangs where a %s cut to %f should end", (cut, leg) => {
    const ring = hem(cutTo(cut, leg), new Swing()), mean = ring.reduce((n, p) => n + p[1], 0) / COLS;
    expect(Math.abs(mean - hemY(leg))).toBeLessThan(0.02);
  });

  it("opens when the figure spins, then settles again", () => {
    const d = cutTo("aline", 0.68), s = new Swing(), still = width(hem(d, s)); let angle = 0, widest = 0;
    for (let i = 0; i < 120; i++) { angle += (Math.PI * 2) / 110; s.step(1 / 60, angle, "aline"); widest = Math.max(widest, width(hem(d, s))); }
    expect(widest).toBeGreaterThan(still * 1.08);
    for (let i = 0; i < 360; i++) s.step(1 / 60, angle, "aline");
    expect(width(hem(d, s))).toBeLessThan(still * 1.05);
  });

  it.each([["aline", 0.68], ["aline", 1], ["wrap", 0.52], ["column", 0.8]] as const)("keeps a %s skirt to %f down in a storm and a fast spin", (cut, leg) => {
    const d = cutTo(cut, leg), s = new Swing(), rest = hem(d, new Swing()); let angle = 0, worst = -1;
    for (let i = 0; i < 300; i++) {
      angle += 0.3; s.step(1 / 60, angle, cut, i % 90 < 45 ? 60 : -60, 200);
      hem(d, s, i / 60).forEach((p, c) => { worst = Math.max(worst, p[1] - (WAIST_Y - (WAIST_Y - rest[c]![1]) * KEEP_DOWN)); });
    }
    expect(worst).toBeLessThanOrEqual(1e-6);
  });

  it("slides around the legs instead of through them", () => {
    const d = cutTo("aline", 0.68), s = new Swing(); let closest = 1;
    for (let i = 0; i < 200; i++) {
      s.step(1 / 60, Math.sin(i / 20) * 2, "aline", Math.sin(i / 9) * 30, 40);
      for (let r = 20; r < ROWS; r += 3) for (let c = 0; c < COLS; c += 3) { const p = place(point(d, r * COLS + c), s.rows, i / 60); if (p[1] < 0.6) closest = Math.min(closest, Math.hypot(p[0] - 0.078, p[2] - 0.06), Math.hypot(p[0] + 0.096, p[2] + 0.02)); }
    }
    expect(closest).toBeGreaterThan(0.035);
  });

  it("never blows up, even when the page stalls and jumps", () => {
    const s = new Swing();
    for (let i = 0; i < 400; i++) s.step(i % 7 ? 1 / 60 : 0.5, i * 0.7, "aline", Math.sin(i) * 80, 90);
    expect(s.rows.every((v) => Number.isFinite(v) && Math.abs(v) < 1)).toBe(true);
  });
});
