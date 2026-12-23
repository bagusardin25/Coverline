import { describe, expect, it } from "vitest";
import { dragLimb, drawLine, mapBody, skinPast, sliceAt, valueAt } from "@/lib/body-map";
import { CLASS, readBody, type ClassAt, type Landmark } from "@/lib/measure-core";

const P = (x: number, y: number, visibility = 1): Landmark => ({ x, y, visibility });
/** Someone facing us with their arms hanging a little away from their body. */
function pose(): Landmark[] {
  const p = Array.from({ length: 33 }, () => P(200, 200));
  Object.assign(p, { 0: P(200, 60), 9: P(208, 72), 10: P(192, 72), 11: P(250, 120), 12: P(150, 120), 13: P(270, 200), 14: P(130, 200), 15: P(290, 280), 16: P(110, 280), 23: P(225, 290), 24: P(175, 290), 25: P(225, 400), 26: P(175, 400), 27: P(225, 510), 28: P(175, 510) });
  return p;
}
const near = (x: number, y: number, a: Landmark, b: Landmark, r: number) => { const t = Math.min(1, Math.max(0, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2))); return Math.hypot(x - a.x - (b.x - a.x) * t, y - a.y - (b.y - a.y) * t) <= r; };
/** Arms 9 px and legs 12 px to each side. Sleeves end at y 180 and the skirt, 60 px to each side, at y 420. */
const body: ClassAt = (x, y) => {
  const p = pose();
  if ([[11, 13, 15], [12, 14, 16]].some(([a, b, c]) => near(x, y, p[a!]!, p[b!]!, 9) || near(x, y, p[b!]!, p[c!]!, 9))) return y < 180 ? CLASS.clothes : CLASS.bodySkin;
  if (y >= 280 && y < 420 && Math.abs(x - 200) < 60) return CLASS.clothes;
  if ([[23, 25, 27], [24, 26, 28]].some(([a, b, c]) => near(x, y, p[a!]!, p[b!]!, 12) || near(x, y, p[b!]!, p[c!]!, 12))) return CLASS.bodySkin;
  return Math.abs(x - 200) < 45 && y > 110 && y < 290 ? CLASS.clothes : CLASS.background;
};
const maps = { arms: body, legs: body, head: body }, map = mapBody(pose(), maps, readBody(pose(), maps), 400, 600);
const line = { arm: 1, leg: 1, neck: 0.4, hair: false };
const numbers = (path: string) => path.match(/-?\d+(\.\d+)?/g)!.map(Number);
const box = (path: string) => { const v = numbers(path), xs = v.filter((_, i) => i % 2 === 0), ys = v.filter((_, i) => i % 2); return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }; };

describe("skin past the line", () => {
  it("covers the bare arm from the end of the sleeve to the wrist, and no wider than the arm", () => {
    const [shape, ...rest] = skinPast(map.limbs.armL!, 1), b = box(shape!);
    expect(rest).toHaveLength(0);
    expect(b.top).toBeGreaterThan(165); expect(b.top).toBeLessThan(200);
    expect(b.bottom).toBeGreaterThan(272); expect(b.bottom).toBeLessThan(292);
    expect(b.right).toBeLessThan(306); expect(b.left).toBeGreaterThan(250);
  });
  it("stops at the line, and disappears once the cloth reaches it", () => {
    expect(box(skinPast(map.limbs.legL!, 0.8)[0]!).bottom).toBeLessThan(475);
    expect(skinPast(map.limbs.legL!, 0.5)).toEqual([]);
  });
  it("draws nothing when the limb couldn't be read", () => { expect(skinPast({ ...map.limbs.armL!, from: null }, 1)).toEqual([]); });
});

describe("the lines", () => {
  it("puts a cord on each arm and one around both legs", () => {
    expect(drawLine(map, "arm", line)).toHaveLength(2);
    const [hem, ...rest] = drawLine(map, "leg", { ...line, leg: 0.5 });
    expect(rest).toHaveLength(0);
    // Wider than the skirt, with its handle on the right.
    expect(hem!.knob.x).toBeGreaterThan(260); expect(hem!.knob.x).toBeLessThan(290);
    expect(hem!.knob.y).toBeCloseTo(400, -1);
  });
  it("moves down as the line gets longer", () => {
    const y = (arm: number) => drawLine(map, "arm", { ...line, arm })[0]!.knob.y;
    expect(y(0.2)).toBeLessThan(y(0.6)); expect(y(0.6)).toBeLessThan(y(1));
  });
  it("follows a dragged handle back to the same value", () => {
    for (const part of ["arm", "leg", "neck"] as const) for (const v of [0.1, 0.37, 0.5, 0.82, 1]) { const l = dragLimb(map, part)!; expect(valueAt(l, sliceAt(l, v).y)).toBeCloseTo(v, 2); }
  });
  it("leaves out a part that isn't in the picture", () => {
    const p = pose(); p[15] = P(290, 280, 0.1); p[16] = P(110, 280, 0.1);
    const hidden = mapBody(p, maps, readBody(p, maps), 400, 600);
    expect(drawLine(hidden, "arm", line)).toEqual([]);
    expect(dragLimb(hidden, "arm")).toBeNull();
  });
});
