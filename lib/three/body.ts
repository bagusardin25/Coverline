/** Measurements of the Blender mannequin, in metres with the feet at y = 0. The site and the 3D share them. */
import index from "./figure-index.json";

export const HIP_Y = 0.92;
export const ANKLE_Y = 0.09;
export const WAIST_Y = index.waist;
export const NECK_LOW = 1.305;
export const NECK_HIGH = 1.5;

/** Hem height for a leg position: 0 at the hip, 1 at the ankle. */
export const hemY = (leg: number) => HIP_Y - leg * (HIP_Y - ANKLE_Y);

export interface Ring { x: number; y: number; z: number; dx: number; dy: number; dz: number; r: number }
/** Where a ring sits on an arm: 0 at the shoulder, 1 at the wrist. */
export function armRing(side: "L" | "R", t: number, out: Ring): Ring {
  const rows = index.arms[side], at = Math.min(1, Math.max(0, t)) * (rows.length - 1), i = Math.min(rows.length - 2, Math.floor(at)), f = at - i, a = rows[i]!, b = rows[i + 1]!;
  const m = (k: number) => a[k]! + (b[k]! - a[k]!) * f;
  out.x = m(0); out.y = m(1); out.z = m(2); out.dx = m(3); out.dy = m(4); out.dz = m(5); out.r = m(6);
  return out;
}
/** Front of the body at a neckline height. */
export function neckPoint(neck: number) {
  const y = NECK_LOW + (NECK_HIGH - NECK_LOW) * neck, rows = index.neck, at = Math.min(1, Math.max(0, (y - rows[0]![1]!) / (rows.at(-1)![1]! - rows[0]![1]!))) * (rows.length - 1), i = Math.min(rows.length - 2, Math.floor(at)), f = at - i;
  const m = (k: number) => rows[i]![k]! + (rows[i + 1]![k]! - rows[i]![k]!) * f;
  return { x: m(0), y, z: m(2) + m(4), side: Math.min(0.085, m(3)) };
}
