import type { Measurement } from "./types";

/** Classes of MediaPipe's multiclass selfie model. */
export const CLASS = { background: 0, hair: 1, bodySkin: 2, faceSkin: 3, clothes: 4, other: 5 } as const;

export type Pt = { x: number; y: number };
/** Class of the pixel at a point in the full image, or background outside it. */
export type ClassAt = (x: number, y: number) => number;

/** Share of skin across the limb at each step from its start (0) to its end (1). null where no body was found. */
export type Profile = (number | null)[];

export const STEPS = 80;
const ACROSS = 9;
/** Skin has to show for this many steps in a row before it counts, so a stray pixel doesn't. */
const RUN = 3;

const dist = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y);
const mix = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** Walks a two-part limb and samples a thin strip across it at every step. */
export function limbProfile(limb: readonly [Pt, Pt, Pt], classAt: ClassAt, halfWidth: number): Profile {
  const [a, b, c] = limb, first = dist(a, b), total = first + dist(b, c), split = first / total;
  return Array.from({ length: STEPS + 1 }, (_, i) => {
    const t = i / STEPS, upper = t <= split;
    const p = upper ? mix(a, b, t / split) : mix(b, c, (t - split) / (1 - split));
    const [from, to] = upper ? [a, b] : [b, c], len = dist(from, to) || 1;
    const nx = -(to.y - from.y) / len, ny = (to.x - from.x) / len;
    let skin = 0, body = 0;
    for (let k = 0; k < ACROSS; k++) {
      const o = ((k / (ACROSS - 1)) * 2 - 1) * halfWidth, cls = classAt(p.x + nx * o, p.y + ny * o);
      if (cls === CLASS.background) continue;
      body++;
      if (cls === CLASS.bodySkin || cls === CLASS.faceSkin) skin++;
    }
    return body >= 2 ? skin / body : null;
  });
}

/** How far down the limb goes before skin shows. null when too much of it couldn't be read. */
export function coveredTo(profile: Profile): number | null {
  if (profile.filter((v) => v === null).length > profile.length * 0.35) return null;
  let run = 0;
  for (let i = 0; i < profile.length; i++) {
    const v = profile[i];
    if (v === null || v === undefined) continue;
    run = v >= 0.5 ? run + 1 : 0;
    if (run === RUN) return Math.max(0, i - RUN + 1) / (profile.length - 1);
  }
  return 1;
}

/** Walks from a low neckline (0) up to the chin (1) along the middle of the body. Hair neither covers nor shows. */
export function neckCoveredTo(low: Pt, chin: Pt, classAt: ClassAt): number | null {
  let run = 0, seen = 0;
  for (let i = 0; i <= STEPS; i++) {
    const p = mix(low, chin, i / STEPS), cls = classAt(p.x, p.y);
    if (cls === CLASS.background || cls === CLASS.hair) continue;
    seen++;
    run = cls === CLASS.bodySkin || cls === CLASS.faceSkin ? run + 1 : 0;
    if (run === RUN) return Math.max(0, i - RUN + 1) / STEPS;
  }
  return seen > STEPS * 0.3 ? 1 : null;
}

/** Cloth has to go on for a tenth of the neck before it counts as a scarf, so a necklace or a collar button doesn't. */
const SCARF_RUN = STEPS / 10;

/** Where cloth covers the neck again above the first skin: the lower edge of a headscarf. null when the skin goes on to the chin. */
export function scarfStart(low: Pt, chin: Pt, classAt: ClassAt): number | null {
  const open = neckCoveredTo(low, chin, classAt);
  if (open === null || open === 1) return null;
  let run = 0;
  for (let i = Math.round(open * STEPS); i <= STEPS; i++) {
    const p = mix(low, chin, i / STEPS), cls = classAt(p.x, p.y);
    run = cls === CLASS.clothes || cls === CLASS.other ? run + 1 : 0;
    if (run === SCARF_RUN) return (i - SCARF_RUN + 1) / STEPS;
  }
  return null;
}

/** The side that shows more decides. One unreadable side is fine, two are not. */
export function worst(left: number | null, right: number | null): number | null {
  if (left === null) return right;
  return right === null ? left : Math.min(left, right);
}

export interface Landmark extends Pt { visibility: number }
/** Indices in MediaPipe's 33-point pose. */
export const JOINT = { nose: 0, mouthL: 9, mouthR: 10, shoulderL: 11, shoulderR: 12, elbowL: 13, elbowR: 14, wristL: 15, wristR: 16, hipL: 23, hipR: 24, kneeL: 25, kneeR: 26, ankleL: 27, ankleR: 28 } as const;
const SURE = 0.5;

export interface Reading extends Measurement { hairShare: number | null; sides: { armL: number | null; armR: number | null; legL: number | null; legR: number | null } }

/** Turns a pose and per-region class maps into the numbers the check needs. Points are in pixels. */
export function readBody(pose: Landmark[], maps: { arms: ClassAt; legs: ClassAt; head: ClassAt }): Reading {
  const at = (j: number) => pose[j]!;
  const limb = (a: number, b: number, c: number, map: ClassAt, half: number) => {
    const pts = [at(a), at(b), at(c)] as const;
    return pts.some((p) => p.visibility < SURE) ? null : coveredTo(limbProfile(pts, map, half));
  };
  const shoulders = dist(at(JOINT.shoulderL), at(JOINT.shoulderR));
  const armL = limb(JOINT.shoulderL, JOINT.elbowL, JOINT.wristL, maps.arms, shoulders * 0.07);
  const armR = limb(JOINT.shoulderR, JOINT.elbowR, JOINT.wristR, maps.arms, shoulders * 0.07);
  const legL = limb(JOINT.hipL, JOINT.kneeL, JOINT.ankleL, maps.legs, shoulders * 0.09);
  const legR = limb(JOINT.hipR, JOINT.kneeR, JOINT.ankleR, maps.legs, shoulders * 0.09);

  const mouth = mix(at(JOINT.mouthL), at(JOINT.mouthR), 0.5), nose = at(JOINT.nose);
  const neckBase = mix(at(JOINT.shoulderL), at(JOINT.shoulderR), 0.5), hips = mix(at(JOINT.hipL), at(JOINT.hipR), 0.5);
  const face = mouth.y - nose.y;
  const chin = { x: mouth.x, y: mouth.y + face * 1.5 };
  const low = mix(neckBase, hips, 0.28), seen = nose.visibility >= SURE;
  const neck = seen ? neckCoveredTo(low, chin, maps.head) : null, scarfFrom = seen ? scarfStart(low, chin, maps.head) : null;

  // Hair is looked for in a box around the face, a bit above and beside it.
  let hair = 0, head = 0;
  const r = face * 5.2;
  for (let y = nose.y - r; y <= nose.y + r * 0.7; y += r / 24) for (let x = nose.x - r; x <= nose.x + r; x += r / 24) {
    const c = maps.head(x, y);
    if (c !== CLASS.background) { head++; if (c === CLASS.hair) hair++; }
  }
  const hairShare = head > 60 ? hair / head : null;
  return { arm: worst(armL, armR), leg: worst(legL, legR), neck, scarfFrom, hairVisible: hairShare === null ? null : hairShare > 0.08, hairShare, sides: { armL, armR, legL, legR } };
}
