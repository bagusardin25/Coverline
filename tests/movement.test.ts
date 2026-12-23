import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { Vector3 } from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FigureParts } from "@/lib/three/assets";
import { hemY } from "@/lib/three/body";
import { Drape, Swing, place, type Cut } from "@/lib/three/drape";
import { LENGTH, Rig, hold, newHold } from "@/lib/three/rig";
import type { ModelId } from "@/lib/types";

// All arithmetic, a quarter of a second each. On a computer that's busy with other work that can pass the usual five.
vi.setConfig({ testTimeout: 30_000 });

/** The site's own loader, fed the packed file from disk. */
let f: FigureParts;
beforeAll(async () => {
  const file = readFileSync("public/figure/figure.pack"); expect(gunzipSync(file).length).toBeGreaterThan(1e6);
  vi.stubGlobal("fetch", async () => new Response(new Uint8Array(file)));
  f = await (await import("@/lib/three/assets")).loadFigure();
});
const COLS = 128, ROWS = 36, PEOPLE: ModelId[] = ["maya", "aisyah", "priya", "hannah"];
const waistZ = () => { let z = 0; for (let i = 0; i < 256; i++) z += f.skirts.column.position[i * 3 + 2]! / 256; return z; };

/** How far the hands and forearms stay from the cloth over a whole clip, in millimetres. Below zero is inside it. */
function clearance(who: ModelId, cut: Cut, leg: number, spin = false) {
  const rig = new Rig(f.clips[who]), body = newHold(), d = new Drape(f.skirts, COLS, ROWS), s = new Swing(), free = newHold(); body.from.set(0, 1.1451, waistZ()); free.from.copy(body.from); d.shape(cut, cut, 1, hemY(leg)); s.reset(0);
  let least = 1, when = 0, angle = 0;
  for (let i = 0; i < LENGTH * 12; i++) {
    if (spin) angle += Math.min(1, i / 8) * 0.55;
    s.step(1 / 12, angle, cut); rig.pose(i / 12, { yaw: 0, up: 0, tilt: 0 }, Math.max(0, s.opening) * 1.15); hold(rig, body);
    // The cloth as it would hang with nobody's hands in the way.
    const away = { ...body, arms: body.arms.map(() => new Vector3(9, 9, 9)) };
    for (let r = 2; r < ROWS; r += 3) for (let c = 0; c < COLS; c += 3) {
      const k = (r * COLS + c) * 3, p = place([d.position[k]!, d.position[k + 1]!, d.position[k + 2]!], s.rows, i / 12, away);
      for (const [a, b, rad] of [[1, 2, 0.030], [4, 5, 0.030], [0, 1, 0.034], [3, 4, 0.034]] as const) {
        const A = body.arms[a]!, B = body.arms[b]!, vx = B.x - A.x, vy = B.y - A.y, vz = B.z - A.z, u = Math.min(1, Math.max(0, ((p[0] - A.x) * vx + (p[1] - A.y) * vy + (p[2] - A.z) * vz) / (vx * vx + vy * vy + vz * vz))), dx = p[0] - A.x - vx * u, dy = p[1] - A.y - vy * u, dz = p[2] - A.z - vz * u;
        // Towards her middle counts as outside the cloth being touched, away from it as inside.
        const inward = dx * (body.to.x - A.x - vx * u) + dz * (body.to.z - A.z - vz * u) > 0, gap = Math.hypot(dx, dy, dz) * (inward ? 1 : Math.hypot(dx, dy, dz) < 0.09 ? -1 : 1) - rad;
        if (gap < least) { least = gap; when = i / 12; }
      }
    }
  }
  return { mm: Math.round(least * 1000), when: +when.toFixed(1) };
}

describe("people in the fitting room", () => {
  it.each(PEOPLE)("%s never puts a hand through her skirt", (who) => {
    for (const [cut, leg] of [["aline", 0.68], ["aline", 1], ["column", 0.98], ["wrap", 0.52]] as const) { const c = clearance(who, cut, leg); expect(c.mm, `${who} in ${cut} at ${c.when}s`).toBeGreaterThan(0); }
  });
  it.each(PEOPLE)("%s lifts her arms clear when the skirt swings out", (who) => { const c = clearance(who, "aline", 1, true); expect(c.mm, `${who} at ${c.when}s`).toBeGreaterThan(-6); });
});
