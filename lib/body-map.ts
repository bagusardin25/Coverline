import { CLASS, JOINT, type ClassAt, type Landmark, type Pt, type Reading } from "./measure-core";
import type { CoverageLine, LimbPart, Measurement } from "./types";

/**
 * Where the lines and the skin are on one photo. The check works these out anyway; keeping them lets us
 * draw a person's line on their own picture. Everything is in photo pixels.
 */
export interface BodyMap {
  w: number;
  h: number;
  limbs: Record<LimbId, Limb | null>;
  neck: Limb | null;
  reading: Measurement;
}
export type LimbId = "armL" | "armR" | "legL" | "legR";
export const LIMBS: Record<Exclude<LimbPart, "neck">, readonly [LimbId, LimbId]> = { arm: ["armL", "armR"], leg: ["legL", "legR"] };

/** A limb cut into even slices from its start (0) to its end (1). `from` is where skin starts to show. */
export interface Limb { slices: Slice[]; from: number | null }
/** One slice: its middle, the direction across it (towards the right of the picture), and how far cloth or skin reaches along that. */
export interface Slice { x: number; y: number; nx: number; ny: number; body: Reach; skin: Reach | null }
/** Distances from the middle along the slice, left (negative) to right. */
export type Reach = [number, number];

const SLICES = 48;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const dist = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y);

/** A point along a two-part limb and the direction across it. The bend is spread out, so slices don't fan at the elbow. */
function along([a, b, c]: readonly [Pt, Pt, Pt], t: number) {
  const first = dist(a, b), split = first / (first + dist(b, c)), upper = t <= split;
  const p = upper ? { x: lerp(a.x, b.x, t / split), y: lerp(a.y, b.y, t / split) } : { x: lerp(b.x, c.x, (t - split) / (1 - split)), y: lerp(b.y, c.y, (t - split) / (1 - split)) };
  const way = (p1: Pt, p2: Pt) => { const l = dist(p1, p2) || 1; return { x: (p2.x - p1.x) / l, y: (p2.y - p1.y) / l }; };
  const d1 = way(a, b), d2 = way(b, c), k = clamp((t - split) / 0.24 + 0.5), dx = lerp(d1.x, d2.x, k), dy = lerp(d1.y, d2.y, k), l = Math.hypot(dx, dy) || 1;
  // Across the limb, always pointing to the right of the picture.
  const nx = dy / l, ny = -dx / l, s = nx < 0 ? -1 : 1;
  return { x: p.x, y: p.y, nx: nx * s, ny: ny * s };
}

/** How far a run of matching pixels reaches either side of the middle. Starts at the nearest match, so a small offset doesn't matter. */
function reach(at: (o: number) => boolean, limit: number, near: number): Reach | null {
  const step = limit / 26;
  let start: number | null = null;
  for (let o = 0; o <= near && start === null; o += step) start = at(o) ? o : at(-o) ? -o : null;
  if (start === null) return null;
  const walk = (dir: 1 | -1) => { let o = start!, missed = 0; for (let q = start! + dir * step; Math.abs(q) <= limit && missed < 2; q += dir * step) if (at(q)) { o = q; missed = 0; } else missed++; return o; };
  return [walk(-1), walk(1)];
}

const tidy = (v: number, digits: number) => Number(v.toFixed(digits));
const short = <T extends Reach | null>(r: T): T => (r && [tidy(r[0], 1), tidy(r[1], 1)]) as T;
const isSkin = (c: number) => c === CLASS.bodySkin || c === CLASS.faceSkin;

/** `wide` is how far cloth may reach: a skirt is much wider than the leg inside it. */
function limb(points: readonly [Pt, Pt, Pt], classAt: ClassAt, limit: number, from: number | null, wide = limit): Limb {
  const slices = Array.from({ length: SLICES + 1 }, (_, i): Slice => {
    const s = along(points, i / SLICES), cls = (o: number) => classAt(s.x + s.nx * o, s.y + s.ny * o);
    return { x: tidy(s.x, 1), y: tidy(s.y, 1), nx: tidy(s.nx, 3), ny: tidy(s.ny, 3), body: short(reach((o) => cls(o) !== CLASS.background, wide, limit * 0.5) ?? [-limit * 0.4, limit * 0.4]), skin: short(reach((o) => isSkin(cls(o)), limit, limit * 0.45)) };
  });
  return { slices, from };
}

const SURE = 0.5;

export function mapBody(pose: Landmark[], maps: { arms: ClassAt; legs: ClassAt; head: ClassAt }, reading: Reading, w: number, h: number): BodyMap {
  const at = (j: number) => pose[j]!, J = JOINT, shoulders = dist(at(J.shoulderL), at(J.shoulderR));
  const make = (joints: readonly [number, number, number], map: ClassAt, limit: number, from: number | null, wide?: number) => {
    const pts = joints.map(at) as unknown as readonly [Landmark, Landmark, Landmark];
    return pts.some((p) => p.visibility < SURE) ? null : limb(pts, map, limit, from, wide);
  };
  const mid = (a: Pt, b: Pt, t = 0.5): Pt => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
  const mouth = mid(at(J.mouthL), at(J.mouthR)), nose = at(J.nose), base = mid(at(J.shoulderL), at(J.shoulderR)), hips = mid(at(J.hipL), at(J.hipR));
  const low = mid(base, hips, 0.28), chin = { x: mouth.x, y: mouth.y + (mouth.y - nose.y) * 1.5 };
  return {
    w, h,
    limbs: {
      armL: make([J.shoulderL, J.elbowL, J.wristL], maps.arms, shoulders * 0.2, reading.sides.armL), armR: make([J.shoulderR, J.elbowR, J.wristR], maps.arms, shoulders * 0.2, reading.sides.armR),
      legL: make([J.hipL, J.kneeL, J.ankleL], maps.legs, shoulders * 0.26, reading.sides.legL, shoulders * 0.95), legR: make([J.hipR, J.kneeR, J.ankleR], maps.legs, shoulders * 0.26, reading.sides.legR, shoulders * 0.95),
    },
    // From a low neckline up to the chin, so 1 is at the top here.
    neck: nose.visibility < SURE ? null : limb([low, mid(low, chin), chin], maps.head, shoulders * 0.42, reading.neck),
    reading: { arm: reading.arm, leg: reading.leg, neck: reading.neck, hairVisible: reading.hairVisible, scarfFrom: reading.scarfFrom },
  };
}

/** The slice at any point along the limb, blended from its neighbours. */
export function sliceAt({ slices }: Limb, t: number): Slice {
  const f = clamp(t) * (slices.length - 1), i = Math.min(slices.length - 2, Math.floor(f)), k = f - i, a = slices[i]!, b = slices[i + 1]!;
  const both = (p: Reach, q: Reach): Reach => [lerp(p[0], q[0], k), lerp(p[1], q[1], k)];
  return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), nx: lerp(a.nx, b.nx, k), ny: lerp(a.ny, b.ny, k), body: both(a.body, b.body), skin: a.skin && b.skin ? both(a.skin, b.skin) : (k < 0.5 ? a : b).skin };
}

/** Where on the limb a height in the picture falls. Limbs in these photos hang down, so height is enough. */
export function valueAt({ slices }: Limb, y: number): number {
  let best = 0;
  slices.forEach((s, i) => { if (Math.abs(s.y - y) < Math.abs(slices[best]!.y - y)) best = i; });
  const s = slices[best]!, next = slices[best + (y > s.y === slices.at(-1)!.y > slices[0]!.y ? 1 : -1)];
  const k = next && next.y !== s.y ? clamp((y - s.y) / (next.y - s.y)) * (slices.indexOf(next) - best) : 0;
  return clamp((best + k) / (slices.length - 1));
}

const n = (v: number) => Math.round(v * 10) / 10;

/** Outlines of the skin that shows between where the cloth ends and the line. One closed shape for each piece. */
export function skinPast(l: Limb, line: number): string[] {
  if (l.from === null || l.from >= line) return [];
  const count = Math.max(2, Math.ceil((line - l.from) * (l.slices.length - 1)) + 1), shapes: string[] = [];
  let left: string[] = [], right: string[] = [];
  const close = () => { if (left.length > 1) shapes.push(`M${left.join("L")}L${right.reverse().join("L")}Z`); left = []; right = []; };
  for (let i = 0; i < count; i++) {
    const s = sliceAt(l, lerp(l.from, line, i / (count - 1)));
    if (!s.skin) { close(); continue; }
    const point = (o: number) => `${n(s.x + s.nx * o)} ${n(s.y + s.ny * o)}`;
    left.push(point(s.skin[0])); right.push(point(s.skin[1]));
  }
  close();
  return shapes;
}

/** A line as drawn: its path, and the end where the handle sits. */
export interface Drawn { path: string; knob: Pt }

/** A cord around something, seen a little from above. The far side is hidden behind the body, so only its two ends show. */
function cord(c: Pt, across: Pt, half: number, tilt: number): Drawn {
  const rx = half * 1.24 + 1, ry = rx * tilt, hide = 0.62, angle = (Math.atan2(across.y, across.x) * 180) / Math.PI;
  const at = (deg: number): Pt => { const a = (deg * Math.PI) / 180, x = Math.cos(a) * rx, y = Math.sin(a) * ry; return { x: c.x + across.x * x - across.y * y, y: c.y + across.y * x + across.x * y }; };
  const back = (hide * 180) / Math.PI, a = at(180 + back), b = at(-back);
  return { path: `M${n(a.x)} ${n(a.y)}A${n(rx)} ${n(ry)} ${n(angle)} 1 0 ${n(b.x)} ${n(b.y)}`, knob: at(0) };
}

/** Half the width at a slice. Where an arm rests against the body only its outer side can be trusted. */
const halfWidth = (s: Slice, limit: number) => { const l = -s.body[0], r = s.body[1], open = Math.min(l, r), wide = Math.max(l, r); return Math.max(limit * 0.22, wide > limit * 0.92 ? open : (l + r) / 2); };

/** The lines for one part of the body. Both arms get a cord each. Legs share one, like a hem. */
export function drawLine(map: BodyMap, part: LimbPart, line: CoverageLine): Drawn[] {
  const value = line[part];
  if (part === "neck") {
    if (!map.neck) return [];
    const s = sliceAt(map.neck, value), size = Math.abs(map.neck.slices.at(-1)!.y - map.neck.slices[0]!.y), half = size * lerp(0.92, 0.5, value), dip = half * 0.6;
    return [{ path: `M${n(s.x - half)} ${n(s.y - dip)}Q${n(s.x)} ${n(s.y + dip)} ${n(s.x + half)} ${n(s.y - dip)}`, knob: { x: s.x + half, y: s.y - dip } }];
  }
  const pair = LIMBS[part].map((id) => map.limbs[id]).filter((l): l is Limb => !!l);
  if (part === "arm") {
    return pair.map((l) => { const s = sliceAt(l, value), limit = Math.max(...l.slices.flatMap((q) => [-q.body[0], q.body[1]])); return cord(s, { x: s.nx, y: s.ny }, halfWidth(s, limit), 0.3); });
  }
  if (!pair.length) return [];
  // As wide as the hem when the line sits just under it, so the cord doesn't snap in around the legs.
  const cuts = pair.map((l) => sliceAt(l, value)), y = cuts.reduce((sum, s) => sum + s.y, 0) / cuts.length;
  const xs = pair.flatMap((l) => [0, 0.03, 0.06].map((up) => sliceAt(l, value - up)).flatMap((s) => [s.x + s.body[0], s.x + s.body[1]])), a = Math.min(...xs), b = Math.max(...xs);
  return [cord({ x: (a + b) / 2, y }, { x: 1, y: 0 }, (b - a) / 2, lerp(0.07, 0.15, value))];
}

/** Which limb a handle is dragged along: the arm on the right of the picture, either leg, or the neck. */
export function dragLimb(map: BodyMap, part: LimbPart): Limb | null {
  if (part === "neck") return map.neck;
  const pair = LIMBS[part].map((id) => map.limbs[id]).filter((l): l is Limb => !!l);
  return pair.sort((a, b) => b.slices[0]!.x - a.slices[0]!.x)[0] ?? null;
}
