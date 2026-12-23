/** Geometry of the drawn figure, in a 200 × 460 space centred on x = 100. */

export type Pt = readonly [number, number];

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

export const LEG_TOP = 205;
export const LEG_END = 426;
const NECK_LOW = 124;
const NECK_HIGH = 75;

export const legY = (t: number) => lerp(LEG_TOP, LEG_END, t);
export const legT = (y: number) => clamp01((y - LEG_TOP) / (LEG_END - LEG_TOP));
export const neckY = (t: number) => lerp(NECK_LOW, NECK_HIGH, t);
export const neckT = (y: number) => clamp01((NECK_LOW - y) / (NECK_LOW - NECK_HIGH));

/** Left arm of the drawing: shoulder → elbow → wrist. The right arm is mirrored. */
const ARM: readonly Pt[] = [[67, 97], [51, 161], [41, 224]];
const seg = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const A0 = ARM[0]!, A1 = ARM[1]!, A2 = ARM[2]!;
const L1 = seg(A0, A1), L2 = seg(A1, A2);
const SPLIT = L1 / (L1 + L2);

export function armPoint(t: number): Pt {
  if (t <= SPLIT) {
    const u = t / SPLIT;
    return [lerp(A0[0], A1[0], u), lerp(A0[1], A1[1], u)];
  }
  const u = (t - SPLIT) / (1 - SPLIT);
  return [lerp(A1[0], A2[0], u), lerp(A1[1], A2[1], u)];
}

/** Unit normal, blended across the elbow so sleeves bend smoothly. */
export function armNormal(t: number): Pt {
  const n = (a: Pt, b: Pt): Pt => {
    const l = seg(a, b);
    return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
  };
  const u = clamp01((t - SPLIT + 0.12) / 0.24);
  const a = n(A0, A1), b = n(A1, A2);
  return [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
}

/** Nearest position along the arm to a point, for dragging. */
export function armT(x: number, y: number): number {
  let best = 0, dist = Infinity;
  for (let i = 0; i <= 100; i++) {
    const [px, py] = armPoint(i / 100);
    const d = Math.hypot(px - x, py - y);
    if (d < dist) { dist = d; best = i / 100; }
  }
  return best;
}

const f = (n: number) => n.toFixed(1);

/** Closed Catmull-Rom outline through the points. */
export function smooth(pts: Pt[]): string {
  const n = pts.length;
  const at = (i: number) => pts[(i + n) % n]!;
  let d = `M${f(at(0)[0])} ${f(at(0)[1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d + "Z";
}

const armHalf = (t: number) => lerp(7.4, 3.9, t) + Math.sin(clamp01(t) * Math.PI) * 0.6;

/** A stretch of the arm from t0 to t1, `ease` wider than the limb. */
export function armPath(t0: number, t1: number, ease0 = 0, ease1 = 0): string {
  const steps = 12;
  const left: string[] = [], right: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps, t = lerp(t0, t1, u);
    const [x, y] = armPoint(t), [nx, ny] = armNormal(t);
    const w = armHalf(t) + lerp(ease0, ease1, u);
    left.push(`${f(x + nx * w)} ${f(y + ny * w)}`);
    right.unshift(`${f(x - nx * w)} ${f(y - ny * w)}`);
  }
  return `M${left.join("L")}L${right.join("L")}Z`;
}

export const HAND = "M37.4 223C35.4 230 33.6 236 33.8 242C34 248 37 252 39.4 251C41 250.4 40.6 246 41.6 243C42.4 246 42.8 248 44 247.6C45.8 247 45.4 238 45 233C44.8 229 44.9 226 44.8 224Z";

export const LEG_PATH = "M69 200C68 236 73 282 77 316C78 330 74.6 344 76 362C77.4 384 82 408 83.4 426L91 426C92.2 406 95 382 95.4 360C95.8 344 93.6 332 94.6 316C96.6 282 99.6 240 100 212L100 200Z";
/** Straight trouser leg for the everyday outfit, drawn with a 6-unit stroke. */
export const TROUSER = "M71 208C70 260 74 330 78 422L94 422C96 350 98 290 98 214Z";
export const SHOE_PATH = "M83 424C81.6 432 78.4 440 77.6 446C77.2 449.6 80 451 84 451C88 451 91.4 450 91.6 446.4C91.8 440 91.4 431 91.2 424C88.6 426.6 85.6 426.6 83 424Z";
export const TORSO_PATH = "M93.4 62C93.6 72 93.4 79 90 82.6C84 87 73 88 66 92.6C64 98 69 112 71.4 122C73 136 78.6 146 78.6 158C77 176 69 188 68 206L132 206C131 188 123 176 121.4 158C121.4 146 127 136 128.6 122C131 112 136 98 134 92.6C127 88 116 87 110 82.6C106.6 79 106.4 72 106.6 62Z";

export interface DressShape {
  leg: number;
  neck: number;
  arm: number;
  silhouette: "aline" | "column" | "wrap";
}

/** Lowest point of the neckline, or the top edge of a raised collar. */
export const necklineY = (neck: number) => neckY(neck);

export function hemHalf({ leg, silhouette }: Pick<DressShape, "leg" | "silhouette">): number {
  const drop = legY(leg) - LEG_TOP;
  const flare = silhouette === "aline" ? 0.155 : silhouette === "wrap" ? 0.12 : 0.03;
  return 35 + drop * flare;
}

export function dressPath(s: DressShape): string {
  const y = legY(s.leg), w = hemHalf(s), half = LEG_TOP + (y - LEG_TOP) * 0.5;
  const hipOut = lerp(35, w, 0.42);
  const sideL = `C72 136 77.6 146 77.4 158C75 176 67 188 65.4 206C${f(100 - hipOut)} ${f(half)} ${f(100 - w + 1)} ${f(y - 14)} ${f(100 - w)} ${f(y)}`;
  const hem = `C${f(100 - w * 0.45)} ${f(y + 7)} ${f(100 + w * 0.45)} ${f(y + 7)} ${f(100 + w)} ${f(y)}`;
  const sideR = `C${f(100 + w - 1)} ${f(y - 14)} ${f(100 + hipOut)} ${f(half)} 134.6 206C133 188 125 176 122.6 158C122.4 146 128 136 129.6 122`;

  if (s.arm < 0.04) {
    // Thin straps: the bodice starts below the collarbone.
    return `M75 107C73 112 71.4 117 70.4 122${sideL}${hem}${sideR}C128.6 117 127 112 125 107C116 110.5 108 111.5 100 111.5C92 111.5 84 110.5 75 107Z`;
  }
  const armholeL = "C63 99 68.4 112 70.4 122";
  const armholeR = "C131.6 112 137 99 135.4 92.2";
  const yn = necklineY(s.neck);
  let neckline: string;
  if (s.neck >= 0.66) {
    neckline = `C126 87.4 116 87 109.6 82.4L108.8 ${f(yn)}C104 ${f(yn + 2.4)} 96 ${f(yn + 2.4)} 91.2 ${f(yn)}L90.4 82.4C84 87 74 87.4 64.6 92.2`;
  } else if (s.silhouette === "wrap") {
    neckline = `C128 89 121 87.2 115.4 85.6L99 ${f(yn)}L84.6 85.6C79 87.2 72 89 64.6 92.2`;
  } else {
    neckline = `C129 89.4 123 87.8 118.4 86.4C116 ${f(yn - 4)} 109 ${f(yn)} 100 ${f(yn)}C91 ${f(yn)} 84 ${f(yn - 4)} 81.6 86.4C77 87.8 71 89.4 64.6 92.2`;
  }
  return `M70.4 122${sideL}${hem}${sideR}${armholeR}${neckline}${armholeL}Z`;
}

/** Cap that rounds the sleeve into the bodice. */
export const SHOULDER = "M82 87.4C73 88.2 64.6 90.4 60.6 96.4C57.4 101.4 57 108 57.6 114L74 119L84 104Z";

/** Straps for the sleeveless cut. */
export const STRAPS = "M80.4 109L82.6 86.6M119.6 109L117.4 86.6";

export function foldPaths(s: DressShape): string {
  const y = legY(s.leg) - 5, w = hemHalf(s);
  const at = (k: number, top: number) => `M${f(100 + k * 15)} ${top}C${f(100 + k * 19)} ${f(lerp(top, y, 0.4))} ${f(100 + k * w * 0.7)} ${f(lerp(top, y, 0.7))} ${f(100 + k * w * 0.78)} ${f(y)}`;
  return [at(-0.72, 186), at(-0.24, 196), at(0.3, 192), at(0.76, 184)].join("");
}
