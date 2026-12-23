import { WAIST_Y } from "./body";
import type { Hold } from "./rig";

export type Cut = "aline" | "column" | "wrap";
/** A skirt may swing out, but no part of it rises above this share of its own hang. Nobody gets exposed by a gust or a spin. */
export const KEEP_DOWN = 0.93;
/** Air alone never pushes the cloth further than this, so it keeps hanging like cloth. */
const DRIFT = 0.1;
/** How thick a leg is at the hip, the knee and the ankle, and how much room a forearm and a hand take up. */
const LEG = [0.094, 0.076, 0.058] as const, ARM = [0.040, 0.036] as const;
/** The furthest a point may move sideways for each metre it hangs. Anything steeper would lift the hem past KEEP_DOWN. */
const REACH = 0.355;
export const LEVELS = 10;
/** Full drop that the levels are spread over. */
export const DROP = 1.08;
const TWIST: Record<Cut, number> = { aline: 0.95, column: 0.34, wrap: 0.7 };
const OPEN: Record<Cut, number> = { aline: 0.24, column: 0.07, wrap: 0.2 };

interface Grid { cols: number; rows: number; position: Float32Array; shade: Float32Array }

/** Cuts a skirt to length out of the drape Blender simulated, and can blend from one cut to another. */
export class Drape {
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly shade: Float32Array;
  private heights: Record<Cut, Float32Array>;

  constructor(private grids: Record<Cut, Grid>, readonly cols: number, readonly rows: number) {
    this.position = new Float32Array(cols * rows * 3); this.normal = new Float32Array(cols * rows * 3); this.shade = new Float32Array(cols * rows);
    this.heights = Object.fromEntries(Object.entries(grids).map(([k, g]) => {
      const out = new Float32Array(g.rows);
      for (let r = 0; r < g.rows; r++) { let low = 0; for (let c = 0; c < g.cols; c++) low += g.position[(r * g.cols + c) * 3 + 1]!; out[r] = low / g.cols; }
      return [k, out];
    })) as Record<Cut, Float32Array>;
  }

  /** The row, in fractions, whose cloth hangs at height `y`. */
  private rowAt(cut: Cut, y: number) {
    const h = this.heights[cut];
    for (let r = 1; r < h.length; r++) if (h[r]! <= y) return r - 1 + (h[r - 1]! - y) / (h[r - 1]! - h[r]! || 1);
    return h.length - 1;
  }

  shape(from: Cut, to: Cut, mix: number, hem: number) {
    const { cols, rows, position: out, shade } = this;
    out.fill(0); shade.fill(0);
    for (const [cut, w] of [[from, from === to ? 1 : 1 - mix], [to, from === to ? 0 : mix]] as const) {
      if (w < 0.001) continue;
      const g = this.grids[cut], last = this.rowAt(cut, hem), step = g.cols / cols;
      for (let r = 0; r < rows; r++) {
        const at = (r / (rows - 1)) * last, a = Math.min(g.rows - 2, Math.floor(at)), f = at - a;
        for (let c = 0; c < cols; c++) {
          const col = Math.min(g.cols - 1, Math.round(c * step)), p = a * g.cols + col, q = p + g.cols, o = r * cols + c;
          for (let k = 0; k < 3; k++) out[o * 3 + k] = out[o * 3 + k]! + (g.position[p * 3 + k]! * (1 - f) + g.position[q * 3 + k]! * f) * w;
          shade[o] = shade[o]! + (g.shade[p]! * (1 - f) + g.shade[q]! * f) * w;
        }
      }
    }
    // The top edge is tucked up under the bodice, so there's no gap to see through at the waist.
    for (let c = 0; c < cols; c++) { out[c * 3] = out[c * 3]! * 0.95; out[c * 3 + 1] = out[c * 3 + 1]! + 0.03; out[c * 3 + 2] = out[c * 3 + 2]! * 0.95; }
    this.normals(from === "wrap" && to === "wrap");
  }

  /** The tucked-in top row leans inwards. It borrows the direction of the row below, or the waist would catch the light in a thin line. */
  private normals(open: boolean) {
    const { cols, rows, position: p, normal: n } = this;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const l = (r * cols + (c ? c - 1 : open ? 0 : cols - 1)) * 3, m = (r * cols + (c < cols - 1 ? c + 1 : open ? c : 0)) * 3, u = ((r === 1 ? 1 : Math.max(0, r - 1)) * cols + c) * 3, d = (Math.min(rows - 1, r + 1) * cols + c) * 3;
      const ax = p[m]! - p[l]!, ay = p[m + 1]! - p[l + 1]!, az = p[m + 2]! - p[l + 2]!, bx = p[d]! - p[u]!, by = p[d + 1]! - p[u + 1]!, bz = p[d + 2]! - p[u + 2]!;
      const x = by * az - bz * ay, y = bz * ax - bx * az, z = bx * ay - by * ax, s = 1 / (Math.sqrt(x * x + y * y + z * z) || 1), o = (r * cols + c) * 3;
      n[o] = x * s; n[o + 1] = y * s; n[o + 2] = z * s;
    }
    n.copyWithin(0, cols * 3, cols * 6);
  }
}

/** Corners of a skirt's grid. A wrap skirt stays open where its edges overlap. */
export function weave(cols: number, rows: number, open: boolean) {
  const out: number[] = [];
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < (open ? cols - 1 : cols); c++) { const a = r * cols + c, b = r * cols + ((c + 1) % cols); out.push(a, a + cols, b, b, a + cols, b + cols); }
  return rows * cols < 65536 ? Uint16Array.from(out) : Uint32Array.from(out);
}

/**
 * How the cloth moves. The skirt follows her round like a weight on a spring: it lags, opens out as it
 * gathers speed, swings a little past and settles. Air leans it over in one long curve, hem last.
 */
export class Swing {
  /** Per level: twist against the body (radians), shift in x and z, and opening (metres). */
  readonly rows = new Float32Array(LEVELS * 4);
  private angle = 0; private spin = 0;
  private x = 0; private z = 0; private vx = 0; private vz = 0;
  /** The hem's own, later version of the lean. */
  private hx = 0; private hz = 0;
  private open = 0; private vo = 0;
  private left = 0; private body = 0; private time = 0;

  /** How far the skirt stands out right now, as a share of its drop. */
  get opening() { return this.open; }

  reset(angle: number) { this.angle = this.body = angle; this.spin = this.x = this.z = this.vx = this.vz = this.hx = this.hz = this.open = this.vo = this.left = 0; this.rows.fill(0); }

  /** `angle` is where the body faces now. `breeze` pushes sideways and `lift` comes from below, both in m/s². */
  step(dt: number, angle: number, cut: Cut, breeze = 0, lift = 0) {
    const h = 1 / 120, from = this.body; let to = angle;
    while (to - from > Math.PI) to -= Math.PI * 2;
    while (to - from < -Math.PI) to += Math.PI * 2;
    this.left = Math.min(this.left + dt, h * 8);
    const n = Math.floor(this.left / h);
    for (let i = 1; i <= n; i++) this.tick(h, from + ((to - from) * i) / n, (to - from) / (n * h), cut, breeze, lift);
    this.left -= n * h;
    if (n) this.body = to;
    this.write(cut);
  }

  private tick(h: number, body: number, speed: number, cut: Cut, breeze: number, lift: number) {
    this.time += h; const t = this.time, most = TWIST[cut];
    this.spin = (this.spin + ((body - this.angle) * 27 + (speed - this.spin) * 4.4) * h) * Math.exp(-h * 0.7); this.angle += this.spin * h;
    const off = this.angle - body;
    if (Math.abs(off) > most) { this.angle = body + Math.sign(off) * most; if ((this.spin - speed) * off > 0) this.spin = speed; }
    const puff = Math.sin(t * 0.83) * 0.3 + Math.sin(t * 0.47 + 2) * 0.4, back = Math.sin(t * 0.61 + 1) * 0.35 - Math.abs(breeze) * 0.25;
    this.vx = (this.vx + (breeze + puff - this.x * 30) * h) * Math.exp(-h * 2.6); this.x += this.vx * h;
    this.vz = (this.vz + (back - this.z * 30) * h) * Math.exp(-h * 2.6); this.z += this.vz * h;
    const late = 1 - Math.exp(-h * 5.5); this.hx += (this.x - this.hx) * late; this.hz += (this.z - this.hz) * late;
    const goal = Math.min(OPEN[cut], this.spin * this.spin * 0.0125 + Math.abs(lift) * 0.012);
    this.vo = (this.vo + (goal - this.open) * 70 * h) * Math.exp(-h * 7); this.open += this.vo * h;
  }

  private write(cut: Cut) {
    const c = Math.cos(this.body), s = Math.sin(this.body), twist = this.angle - this.body, open = Math.min(OPEN[cut], Math.max(-0.03, this.open));
    for (let k = 0; k < LEVELS; k++) {
      const down = k / (LEVELS - 1), drop = down * DROP, wx = this.x + (this.hx - this.x) * down, wz = this.z + (this.hz - this.z) * down, l = Math.hypot(wx, wz), fit = (l > DRIFT ? DRIFT / l : 1) * drop * Math.sqrt(down);
      // Turned into the body's own frame, because that's where the skirt is drawn.
      this.rows[k * 4] = twist * down; this.rows[k * 4 + 1] = (wx * c - wz * s) * fit; this.rows[k * 4 + 2] = (wx * s + wz * c) * fit; this.rows[k * 4 + 3] = open * drop;
    }
  }
}

/** Folds that slowly roll around her, a centimetre or so at the hem. */
const ripple = (a: number, drop: number, time: number) => drop * drop * (0.011 * Math.sin(5 * a - 1.5 * time + 3.6 * drop) + 0.006 * Math.sin(9 * a - 2.3 * time + 6 * drop));

type P3 = readonly [number, number, number];
/** The body under and around the skirt. Without one, the skirt hangs in the stance it was draped in. */
export type Around = Pick<Hold, "from" | "to" | "yaw" | "legs" | "arms"> & { carry: { elements: ArrayLike<number> } };

/** Moves one point of the skirt. The vertex shader below does exactly the same, and the tests use this one. */
export function place(p: P3, rows: Float32Array, time = 0, body?: Around): [number, number, number] {
  const drop = Math.max(0, WAIST_Y - p[1]), at = Math.min(LEVELS - 1.001, (drop / DROP) * (LEVELS - 1)), k = Math.floor(at), f = at - k, m = (i: number) => rows[k * 4 + i]! * (1 - f) + rows[k * 4 + 4 + i]! * f;
  let px = p[0], py = p[1], pz = p[2], cx = 0, cz = 0;
  if (body) {
    // Carried by the waist, then hanging straight below it.
    const e = body.carry.elements, w = Math.exp(-((drop / 0.2) ** 2)), c = Math.cos(body.yaw), s = Math.sin(body.yaw), qx = px - body.from.x, qy = py - body.from.y, qz = pz - body.from.z;
    const tx = e[0]! * px + e[4]! * py + e[8]! * pz + e[12]!, ty = e[1]! * px + e[5]! * py + e[9]! * pz + e[13]!, tz = e[2]! * px + e[6]! * py + e[10]! * pz + e[14]!;
    px = tx * w + (qx * c + qz * s + body.to.x) * (1 - w); py = ty * w + (qy + body.to.y) * (1 - w); pz = tz * w + (qz * c - qx * s + body.to.z) * (1 - w); cx = body.to.x; cz = body.to.z;
  }
  px -= cx; pz -= cz;
  const r = Math.hypot(px, pz) || 1e-4, roll = m(3) + ripple(Math.atan2(pz, px), drop, time); let sx = m(1) + (px / r) * roll, sz = m(2) + (pz / r) * roll; const l = Math.hypot(sx, sz), most = drop * REACH;
  if (l > most) { sx *= most / l; sz *= most / l; }
  const far = Math.min(l, most), y = py + drop - Math.sqrt(Math.max(0, drop * drop - far * far)), t = m(0), c = Math.cos(t), s = Math.sin(t), x = px + sx, z = pz + sz;
  let ox = x * c + z * s + cx, oz = z * c - x * s + cz;
  if (!body) return [ox, y, oz];
  // The cloth slides around the legs instead of through them.
  for (let i = 0; i < 6; i += 3) {
    const hip = body.legs[i]!, knee = body.legs[i + 1]!, ankle = body.legs[i + 2]!, low = y < knee.y, a = low ? knee : hip, b = low ? ankle : knee, u = Math.min(1, Math.max(0, (a.y - y) / (a.y - b.y)));
    const rad = (LEG[low ? 1 : 0]! * (1 - u) + LEG[low ? 2 : 1]! * u) * Math.min(1, Math.max(0, (hip.y + 0.02 - y) / 0.2)), lx = a.x + (b.x - a.x) * u, lz = a.z + (b.z - a.z) * u, dx = ox - lx, dz = oz - lz, d = Math.hypot(dx, dz);
    if (d < rad && d > 1e-5) { ox = lx + (dx / d) * rad; oz = lz + (dz / d) * rad; }
  }
  // A hand at her side presses it in, never goes into it.
  for (let i = 0; i < 6; i += 3) for (let j = 0; j < 2; j++) {
    const a = body.arms[i + j]!, b = body.arms[i + j + 1]!, rad = ARM[j]!, vx = b.x - a.x, vy = b.y - a.y, vz = b.z - a.z, u = Math.min(1, Math.max(0, ((ox - a.x) * vx + (y - a.y) * vy + (oz - a.z) * vz) / (vx * vx + vy * vy + vz * vz)));
    const hx = a.x + vx * u, hy = a.y + vy * u, hz = a.z + vz * u; let ix = cx - hx, iz = cz - hz; const n = Math.hypot(ix, iz) || 1e-5; ix /= n; iz /= n;
    const deep = (ox - hx) * ix + (oz - hz) * iz, lat = Math.hypot((ox - hx) * -iz + (oz - hz) * ix, y - hy) / (rad * 2), need = rad * Math.sqrt(Math.max(0, 1 - lat * lat));
    if (lat < 1 && deep < need && deep > -0.14) { ox += ix * (need - deep); oz += iz * (need - deep); }
  }
  return [ox, y, oz];
}

const fx = (n: number) => n.toFixed(4);
export const PLACE = /* glsl */ `
uniform vec4 uSwing[${LEVELS}]; uniform float uTime, uYaw; uniform mat4 uCarry; uniform vec3 uFrom, uTo, uLegs[6], uArms[6];
vec4 swingAt(float drop) { float at = min(${(LEVELS - 1.001).toFixed(3)}, drop / ${DROP.toFixed(3)} * ${(LEVELS - 1).toFixed(1)}); int k = int(floor(at)); return mix(uSwing[k], uSwing[k + 1], at - float(k)); }
vec2 pastLeg(vec2 p, float y, vec3 hip, vec3 knee, vec3 ankle) {
  bool low = y < knee.y; vec3 a = low ? knee : hip, b = low ? ankle : knee; float u = clamp((a.y - y) / (a.y - b.y), 0.0, 1.0);
  float r = (low ? mix(${fx(LEG[1])}, ${fx(LEG[2])}, u) : mix(${fx(LEG[0])}, ${fx(LEG[1])}, u)) * clamp((hip.y + 0.02 - y) / 0.2, 0.0, 1.0);
  vec2 at = mix(a.xz, b.xz, u), away = p - at; float d = length(away); return d < r && d > 1e-5 ? at + away / d * r : p;
}
vec2 pastArm(vec2 p, float y, vec3 a, vec3 b, float r) {
  vec3 v = b - a, h = a + v * clamp(dot(vec3(p.x, y, p.y) - a, v) / dot(v, v), 0.0, 1.0); vec2 into = normalize(uTo.xz - h.xz), q = p - h.xz;
  float deep = dot(q, into), lat = length(vec2(dot(q, vec2(-into.y, into.x)), y - h.y)) / (r * 2.0), need = r * sqrt(max(0.0, 1.0 - lat * lat));
  return lat < 1.0 && deep < need && deep > -0.14 ? p + into * (need - deep) : p;
}
vec3 place(vec3 p, out float twist, out vec2 lean) {
  float drop = max(0.0, ${fx(WAIST_Y)} - p.y); vec4 m = swingAt(drop);
  vec3 q = p - uFrom; float cy = cos(uYaw), sy = sin(uYaw); p = mix(vec3(q.x * cy + q.z * sy, q.y, q.z * cy - q.x * sy) + uTo, (uCarry * vec4(p, 1.0)).xyz, exp(-drop * drop / 0.04)); p.xz -= uTo.xz;
  float around = atan(p.z, p.x), roll = m.w + drop * drop * (0.011 * sin(5.0 * around - 1.5 * uTime + 3.6 * drop) + 0.006 * sin(9.0 * around - 2.3 * uTime + 6.0 * drop));
  vec2 shift = m.yz + p.xz / max(length(p.xz), 1e-4) * roll; float l = length(shift), most = drop * ${REACH.toFixed(3)};
  if (l > most) shift *= most / l;
  float away = min(l, most); lean = drop > 0.0 ? shift / drop : vec2(0.0); twist = m.x + uYaw;
  float y = p.y + drop - sqrt(max(0.0, drop * drop - away * away)), c = cos(m.x), s = sin(m.x); vec2 o = p.xz + shift; o = vec2(o.x * c + o.y * s, o.y * c - o.x * s) + uTo.xz;
  o = pastLeg(o, y, uLegs[0], uLegs[1], uLegs[2]); o = pastLeg(o, y, uLegs[3], uLegs[4], uLegs[5]);
  o = pastArm(o, y, uArms[0], uArms[1], ${fx(ARM[0])}); o = pastArm(o, y, uArms[1], uArms[2], ${fx(ARM[1])}); o = pastArm(o, y, uArms[3], uArms[4], ${fx(ARM[0])}); o = pastArm(o, y, uArms[4], uArms[5], ${fx(ARM[1])});
  return vec3(o.x, y, o.y);
}`;
