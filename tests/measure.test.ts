import { describe, expect, it } from "vitest";
import { CLASS, coveredTo, limbProfile, neckCoveredTo, readBody, scarfStart, worst, type ClassAt, type Landmark } from "@/lib/measure-core";

const limb = [{ x: 100, y: 0 }, { x: 100, y: 100 }, { x: 100, y: 200 }] as const;
/** A straight 30 px wide limb, clothed down to `end` pixels, skin after that. */
const sleeve = (end: number, extra?: ClassAt): ClassAt => (x, y) => {
  const e = extra?.(x, y);
  if (e !== undefined && e >= 0) return e;
  return Math.abs(x - 100) > 15 ? CLASS.background : y < end ? CLASS.clothes : CLASS.bodySkin;
};
const read = (map: ClassAt) => coveredTo(limbProfile(limb, map, 12));

describe("how far a limb is covered", () => {
  it.each([[0, 0], [70, 0.35], [150, 0.75], [260, 1]])("sleeve ending at %i px reads as %f", (end, want) => {
    expect(read(sleeve(end))).toBeCloseTo(want, 1);
  });
  it("ignores a stray patch the size of a bracelet", () => {
    expect(read(sleeve(260, (_, y) => (y > 60 && y < 64 ? CLASS.bodySkin : -1)))).toBe(1);
  });
  it("catches a real gap between two garments", () => {
    expect(read(sleeve(260, (_, y) => (y > 60 && y < 80 ? CLASS.bodySkin : -1)))).toBeCloseTo(0.31, 1);
  });
  it("won't guess when most of the limb is missing", () => {
    expect(read((x, y) => (y < 80 ? sleeve(260)(x, y) : CLASS.background))).toBeNull();
  });
  it("lets the side that shows more decide", () => {
    expect(worst(0.9, 0.4)).toBe(0.4);
    expect(worst(null, 0.7)).toBe(0.7);
    expect(worst(null, null)).toBeNull();
  });
});

describe("neck", () => {
  const low = { x: 100, y: 100 }, chin = { x: 100, y: 0 };
  it("reads a neckline halfway up", () => {
    expect(neckCoveredTo(low, chin, (_, y) => (y > 50 ? CLASS.clothes : CLASS.bodySkin))).toBeCloseTo(0.5, 1);
  });
  it("counts a scarf as cover, and long hair as neither", () => {
    expect(neckCoveredTo(low, chin, () => CLASS.clothes)).toBe(1);
    expect(neckCoveredTo(low, chin, () => CLASS.hair)).toBeNull();
  });
  it("finds where a headscarf takes over from bare skin, and isn't fooled by a necklace", () => {
    // Cloth, then skin, then a scarf up to a chin that peeks out.
    const scarf: ClassAt = (_, y) => (y > 60 ? CLASS.clothes : y > 40 ? CLASS.bodySkin : y > 3 ? CLASS.clothes : CLASS.faceSkin);
    expect(neckCoveredTo(low, chin, scarf)).toBeCloseTo(0.4, 1); expect(scarfStart(low, chin, scarf)).toBeCloseTo(0.6, 1);
    expect(scarfStart(low, chin, (_, y) => (y > 60 ? CLASS.clothes : y > 30 && y < 34 ? CLASS.other : CLASS.bodySkin))).toBeNull();
    expect(scarfStart(low, chin, (_, y) => (y > 60 ? CLASS.clothes : y > 40 ? CLASS.bodySkin : CLASS.hair))).toBeNull();
    expect(scarfStart(low, chin, () => CLASS.clothes)).toBeNull();
  });
});

describe("a whole person", () => {
  const P = (x: number, y: number, visibility = 1): Landmark => ({ x, y, visibility });
  function pose(): Landmark[] {
    const p = Array.from({ length: 33 }, () => P(200, 200));
    Object.assign(p, { 0: P(200, 60), 9: P(208, 72), 10: P(192, 72), 11: P(250, 120), 12: P(150, 120), 13: P(262, 200), 14: P(138, 200), 15: P(270, 280), 16: P(130, 280), 23: P(225, 290), 24: P(175, 290), 25: P(225, 400), 26: P(175, 400), 27: P(225, 510), 28: P(175, 510) });
    return p;
  }
  const cloth: ClassAt = () => CLASS.clothes;
  const bareHead: ClassAt = (_, y) => (y < 45 ? CLASS.hair : y < 95 ? CLASS.faceSkin : y < 118 ? CLASS.bodySkin : CLASS.clothes);

  it("sees hair and a bare neck", () => {
    const r = readBody(pose(), { arms: cloth, legs: cloth, head: bareHead });
    expect(r).toMatchObject({ arm: 1, leg: 1, hairVisible: true });
    expect(r.neck).toBeLessThan(1);
  });
  it("sees no hair under a headscarf", () => {
    const scarf: ClassAt = (x, y) => (y > 48 && y < 80 && Math.abs(x - 200) < 14 ? CLASS.faceSkin : CLASS.clothes);
    expect(readBody(pose(), { arms: cloth, legs: cloth, head: scarf }).hairVisible).toBe(false);
  });
  it("uses the other arm when one is hidden, and says so when both are", () => {
    const one = pose(); one[15] = P(270, 280, 0.1);
    expect(readBody(one, { arms: cloth, legs: cloth, head: cloth }).arm).toBe(1);
    one[16] = P(130, 280, 0.1);
    expect(readBody(one, { arms: cloth, legs: cloth, head: cloth }).arm).toBeNull();
  });
});
