import { Bone, Matrix4, Quaternion, Skeleton, Vector3 } from "three";
import index from "./figure-index.json";

export interface Clip { spin: Float32Array; move: Float32Array; look: Float32Array; hand: Float32Array }
export interface Look { yaw: number; up: number; tilt: number }

const { bones, clips, settled } = index, N = bones.length, RAD = Math.PI / 180;
export const BONE = Object.fromEntries(bones.map((b, i) => [b.n, i])) as Record<string, number>;
const HEAD = bones.map((b) => new Vector3(...(b.h as [number, number, number])));
/** From the stance the clothes were draped in, back to the open stance the bones are measured in. */
const SETTLED = settled.map((m) => new Matrix4().set(m[0]!, m[3]!, m[6]!, m[9]!, m[1]!, m[4]!, m[7]!, m[10]!, m[2]!, m[5]!, m[8]!, m[11]!, 0, 0, 0, 1));
const X = new Vector3(1, 0, 0), UP = new Vector3(0, 1, 0), BACK = new Vector3(0, 0, -1);
const q1 = new Quaternion(), q2 = new Quaternion(), v1 = new Vector3(), m1 = new Matrix4(), ONE = new Vector3(1, 1, 1);
export const LENGTH = clips.frames / clips.fps;

/** One person's skeleton. Give it a moment of a clip and where she's looking, and every bone is placed. */
export class Rig {
  readonly skeleton: Skeleton;
  /** Per bone: from the draped stance to now. Garments and skin all move by these. */
  readonly now = Array.from({ length: N }, () => new Matrix4());
  private turn = Array.from({ length: N }, () => new Quaternion());
  private world = Array.from({ length: N }, () => new Quaternion());
  readonly at = Array.from({ length: N }, () => new Vector3());

  constructor(private clip: Clip) {
    const joints = this.now.map((m) => { const b = new Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; b.matrixWorld = m; return b; });
    this.skeleton = new Skeleton(joints, joints.map(() => new Matrix4()));
    clips.hand.forEach((b, i) => this.turn[b]!.fromArray(clip.hand, i * 4).normalize());
  }

  /** Where she would look on her own at this moment, in degrees. */
  idle(time: number, out: Look): Look {
    const { a, b, f } = this.when(time), l = this.clip.look, m = (k: number) => l[a * 3 + k]! + (l[b * 3 + k]! - l[a * 3 + k]!) * f;
    out.yaw = m(0); out.up = m(1); out.tilt = m(2); return out;
  }
  private when(time: number) { const t = (((time * clips.fps) % clips.frames) + clips.frames) % clips.frames, a = Math.floor(t); return { a, b: (a + 1) % clips.frames, f: t - a }; }

  /** `open` lifts the arms away from her sides, in radians, to make room for a skirt that is swinging out. */
  pose(time: number, look: Look, open = 0) {
    const { a, b, f } = this.when(time), { turn, world, at, now } = this, M = clips.move.length, s = this.clip.spin, mv = this.clip.move;
    clips.move.forEach((bone, i) => { q1.fromArray(s, (a * M + i) * 4); q2.fromArray(s, (b * M + i) * 4); turn[bone]!.copy(q1).slerp(q2, f).normalize(); });
    for (const [k, m] of [["upper.L", 1], ["upper.R", -1]] as const) turn[BONE[k]!]!.premultiply(q1.setFromAxisAngle(BACK, -open * m));
    for (let i = 0; i < N; i++) {
      const p = bones[i]!.p;
      if (i === BONE.neck || i === BONE.head) {
        // The neck takes a part of every glance and the head the rest, on top of what the chest already does.
        const c = world[BONE.chest!]!, have = Math.atan2(2 * (c.w * c.y + c.x * c.z), 1 - 2 * (c.x * c.x + c.y * c.y)) / RAD, y = Math.max(-58, Math.min(58, look.yaw - have)), n = i === BONE.neck ? 0.4 : 0.6;
        turn[i]!.setFromAxisAngle(UP, y * n * RAD).multiply(q1.setFromAxisAngle(X, (-look.up * (n === 0.4 ? 0.35 : 0.65) + (n === 0.6 ? 1.5 : 0)) * RAD)).multiply(q1.setFromAxisAngle(BACK, look.tilt * n * RAD));
      }
      if (p < 0) { world[i]!.copy(turn[i]!); at[i]!.copy(HEAD[i]!).add(v1.set(mv[a * 3]! + (mv[b * 3]! - mv[a * 3]!) * f, mv[a * 3 + 1]! + (mv[b * 3 + 1]! - mv[a * 3 + 1]!) * f, mv[a * 3 + 2]! + (mv[b * 3 + 2]! - mv[a * 3 + 2]!) * f)); }
      else { world[i]!.copy(world[p]!).multiply(turn[i]!); at[i]!.copy(HEAD[i]!).sub(HEAD[p]!).applyQuaternion(world[p]!).add(at[p]!); }
      now[i]!.compose(v1.copy(HEAD[i]!).applyQuaternion(world[i]!).negate().add(at[i]!), world[i]!, ONE).multiply(m1.copy(SETTLED[i]!));
    }
  }

  /** Moves a point given in the draped stance with one or two bones. */
  carry(p: Vector3, bone: string, other?: string, mix = 0) {
    const a = v1.copy(p).applyMatrix4(this.now[BONE[bone]!]!).clone();
    return other && mix > 0 ? a.lerp(p.clone().applyMatrix4(this.now[BONE[other]!]!), mix) : a;
  }
}

/** What the skirt has to know about the body it hangs on. All in the figure's own space, in metres. */
export interface Hold { carry: Matrix4; from: Vector3; to: Vector3; yaw: number; legs: Vector3[]; arms: Vector3[] }
export const newHold = (): Hold => ({ carry: new Matrix4(), from: new Vector3(), to: new Vector3(), yaw: 0, legs: Array.from({ length: 6 }, () => new Vector3()), arms: Array.from({ length: 6 }, () => new Vector3()) });
export function hold(r: Rig, out: Hold): Hold {
  const a = r.now[BONE.pelvis!]!.elements, b = r.now[BONE.spine!]!.elements, c = out.carry.elements;
  for (let i = 0; i < 16; i++) c[i] = a[i]! * 0.35 + b[i]! * 0.65;
  out.to.copy(out.from).applyMatrix4(out.carry); out.yaw = Math.atan2(-c[2]!, c[0]!);
  (["L", "R"] as const).forEach((s, i) => {
    out.legs[i * 3]!.copy(r.at[BONE[`thigh.${s}`]!]!); out.legs[i * 3 + 1]!.copy(r.at[BONE[`shin.${s}`]!]!); out.legs[i * 3 + 2]!.copy(r.at[BONE[`foot.${s}`]!]!);
    out.arms[i * 3]!.copy(r.at[BONE[`fore.${s}`]!]!); out.arms[i * 3 + 1]!.copy(r.at[BONE[`hand.${s}`]!]!); out.arms[i * 3 + 2]!.copy(r.at[BONE[`middle3.${s}`]!]!);
  });
  return out;
}
