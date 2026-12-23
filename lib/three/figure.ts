import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, DynamicDrawUsage, Group, HemisphereLight, Matrix4, Mesh,
  MeshBasicMaterial, PerspectiveCamera, Quaternion, Scene, SkinnedMesh, SRGBColorSpace, Texture, TorusGeometry, Vector3, DetachedBindMode, type Material, type MeshStandardMaterial,
} from "three";
import type { CoverageLine, Garment, LimbPart, ModelId, Verdict, Verdicts } from "@/lib/types";
import { asset, isSmall } from "@/lib/device";
import { MODELS } from "@/mocks/people";
import type { FigureParts, PartName } from "./assets";
import { armRing, hemY, neckPoint, WAIST_Y, type Ring } from "./body";
import { Drape, Swing, weave, type Cut } from "./drape";
import index from "./figure-index.json";
import { bodice, cutUniforms, eye, face, faceUniforms, hair, jacket, lash, plain, skin, skirt, skirtShadow, swingUniform, whole } from "./materials";
import { hold, newHold, Rig, type Look } from "./rig";

export interface FigureProps {
  model: ModelId;
  dress: Garment | null;
  layer: Garment | null;
  line: CoverageLine | null;
  verdicts: Verdicts | null;
  curtain: boolean;
  dark?: boolean;
  /** Camera: turn in radians, height it looks at, and zoom. */
  view?: { yaw: number; y: number; zoom: number };
}
export interface Quality { cols: number; rows: number; shadows: boolean }

const RING: Record<Verdict | "setting", string> = { setting: "#2140c9", covered: "#17693f", close: "#b07400", short: "#c5281f", cant_tell: "#4b5661" };
const RING_DARK: typeof RING = { setting: "#8ea2ff", covered: "#7fd3a2", close: "#f0b654", short: "#ff8a7e", cant_tell: "#b8c2cb" };
const WARN = { short: ["#f7dcd8", "#c5281f"], close: ["#faefd6", "#b07400"] } as const;
/** Before a dress is chosen she wears her own plain set. */
const OWN = "#8d998f";
const TINT = new Color(), UP = new Vector3(0, 1, 0), FORWARD = new Vector3(0, 0, 1);
const SCRATCH = new Vector3(), TURN = new Matrix4(), TILT = new Matrix4();
const DEFAULT_VIEW = { yaw: 0, y: 0.815, zoom: 1 };
export const FRAME_HEIGHT = 2;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
/** Four people, not one. */
const BUILD: Record<ModelId, { girth: number; tall: number }> = { maya: { girth: 1.05, tall: 1 }, aisyah: { girth: 1, tall: 0.985 }, priya: { girth: 0.97, tall: 0.97 }, hannah: { girth: 1.09, tall: 1.01 } };
/** Where along the arm the elbow sits. */
const ELBOW = 0.545;
/** Where the visitor is pointing, seen from this figure: degrees to her left and up, and how much it holds her attention. */
export interface Attention { yaw: number; up: number; pull: number }

const pictures = new Map<string, Texture<HTMLImageElement | HTMLCanvasElement>>();
/** A painted face or eye. It starts as plain skin, so nothing flashes while it loads. */
function picture(url: string, plainColour: string) {
  const had = pictures.get(url); if (had) return had;
  const c = document.createElement("canvas"); c.width = c.height = 4; const g = c.getContext("2d")!; g.fillStyle = plainColour; g.fillRect(0, 0, 4, 4);
  const t = new Texture<HTMLImageElement | HTMLCanvasElement>(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; pictures.set(url, t);
  const img = new Image(); img.onload = () => {
    let from: HTMLImageElement | HTMLCanvasElement = img;
    // On a phone the whole figure is a few hundred pixels tall, so a quarter of the picture is plenty.
    if (isSmall() && img.naturalWidth > 512) { from = document.createElement("canvas"); from.width = from.height = 512; from.getContext("2d")!.drawImage(img, 0, 0, 512, 512); }
    t.dispose(); t.image = from; t.needsUpdate = true;
  }; img.src = asset(url); return t;
}

let blob: CanvasTexture | null = null;
/** Soft dark patch under the feet, so nobody floats. */
function contactShadow() {
  if (blob) return blob;
  const c = document.createElement("canvas"), g = c.getContext("2d")!;
  c.width = c.height = 128;
  const r = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  r.addColorStop(0, "rgba(18,28,22,0.5)"); r.addColorStop(0.45, "rgba(18,28,22,0.2)"); r.addColorStop(1, "rgba(18,28,22,0)");
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return (blob = new CanvasTexture(c));
}

/** One person on a plinth, with their own scene, camera and cloth. */
export class Figure {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(19, 1, 0.5, 30);
  /** Turns with her; `fit` inside it gives her build. */
  private body = new Group();
  private fit = new Group();
  private hoop = new Group();
  private u = cutUniforms();
  private wind = swingUniform();
  private rig: Rig;
  private held = newHold();
  private looks = faceUniforms();
  private gaze: Look = { yaw: 0, up: 0, tilt: 0 };
  private wish: Look = { yaw: 0, up: 0, tilt: 0 };
  private glance = { yaw: 0, up: 0 };
  private blink = 0.6 + Math.random() * 2;
  private phase: number;
  private made: (SkinnedMesh | Mesh)[] = [];
  private drape: Drape;
  private swing = new Swing();
  private skirtMesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  private skinMesh: Mesh;
  private closed: BufferAttribute;
  private open: BufferAttribute;
  private mats: { skin: MeshStandardMaterial; top: MeshStandardMaterial; jacket: MeshStandardMaterial };
  private rings: Record<"arm" | "leg", { group: Group; colour: MeshBasicMaterial }>;
  private ink = { arm: new Color(RING.setting), leg: new Color(RING.setting), neck: new Color(RING.setting) };
  private armRings: { group: Group; side: "L" | "R" }[] = [];
  private topMesh: Mesh;
  private layerMesh: Mesh;
  private crown: Mesh[];
  private frames = 0;
  private curtain: { group: Group; mesh: Mesh<BufferGeometry>; base: Float32Array };
  private owned: (Material | BufferGeometry)[] = [];
  private p: FigureProps;
  private now = { arm: 0, leg: 0.1, neck: 0.4, jacket: 0, warnArm: 0, warnLeg: 0, warnNeck: 0, armLine: 1, legLine: 1, neckLine: 1, show: 0, ...DEFAULT_VIEW };
  private colour = new Color();
  private twirl = 1;
  private drag = 0;
  private dragSpeed = 0;
  private clock = Math.random() * 20;
  private cut: Cut = "column";
  private was: Cut = "column";
  private blend = 1;
  private shaped = "";
  private outfit = "";
  private light: DirectionalLight;
  /** Seconds left of colours and lines still settling, and whether anything else is on its way. */
  private fresh = 1.2;
  private moving = true;
  /** Set by the stage, so a figure at rest can ask to be drawn again. */
  wake?: () => void;
  private build: (typeof BUILD)[ModelId];
  private ringAt: Ring = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, r: 0 };

  constructor({ parts, skirts, clips }: FigureParts, env: Texture, props: FigureProps, private q: Quality, private still: boolean) {
    this.p = props;
    const look = MODELS[props.model], { scene, body, fit, u } = this, b = (this.build = BUILD[props.model]);
    fit.scale.set(b.girth * b.tall, b.tall, b.girth * b.tall); this.hoop.scale.setScalar(b.tall);
    body.add(fit);
    scene.environment = env; scene.environmentIntensity = 0.62;
    scene.add(body, this.hoop, new HemisphereLight("#f4f7ff", "#cfc7b8", 0.5));
    this.light = new DirectionalLight("#fff5ec", 2.15);
    this.light.position.set(-1.9, 3, 2.3);
    this.light.target.position.set(0, 0.85, 0);
    if (q.shadows) {
      this.light.castShadow = true; this.light.shadow.mapSize.set(1024, 1024); this.light.shadow.autoUpdate = false;
      Object.assign(this.light.shadow.camera, { left: -0.8, right: 0.8, top: 1.1, bottom: -1.1, near: 1, far: 7 });
      this.light.shadow.bias = -0.0005; this.light.shadow.normalBias = 0.014; this.light.shadow.radius = 5;
    }
    const rim = new DirectionalLight("#e4ecff", 1.5);
    rim.position.set(2.4, 2.1, -2.2);
    // A soft light beside the camera, for faces.
    const front = new DirectionalLight("#fff8f2", 0.85); front.position.set(0.7, 1.9, 4);
    scene.add(this.light, this.light.target, rim, front);

    const tint = props.dress?.colour ?? OWN;
    this.mats = { skin: skin(look.skin, u), top: bodice(tint, u), jacket: jacket("#F1ECDF", u) };
    this.colour.set(tint);
    this.rig = new Rig(clips[props.model]); this.frames = Object.keys(BUILD).indexOf(props.model); this.phase = still ? 0.6 : Object.keys(BUILD).indexOf(props.model) * 2.7 + Math.random() * 2;
    const add = (name: PartName, m: Material, cast = true) => {
      const o = new SkinnedMesh(parts[name], m); o.bindMode = DetachedBindMode; o.bind(this.rig.skeleton, fit.matrixWorld.clone().identity());
      // Bones move her well inside the picture, so there's no need to test each piece against it.
      o.frustumCulled = false; o.castShadow = cast && q.shadows; o.receiveShadow = q.shadows; fit.add(o); this.made.push(o); return o;
    };
    const who = props.model, f = this.looks; f.uAcross.value.fromArray(index.face); f.uEyes.value.forEach((v, i) => v.fromArray(index.eyes[i]!));
    this.skinMesh = add("body", this.mats.skin); const shoes = whole("#1d2122", 0.36), shape = face(picture(`/figure/face-${who}.webp`, look.skin), f), eyes = eye(picture(`/figure/eye-${who}.webp`, "#efe6df"), f), lashes = lash(f); add("shoes", shoes);
    // The full sleeve is still there after it is cut short, so the bodice leaves casting shadows to the arms.
    this.topMesh = add("bodice", this.mats.top, false);
    this.layerMesh = add("jacket", this.mats.jacket);
    const crown = look.headscarf ? whole(look.headscarf, 0.8, true) : hair(look.hair.colour, look.hair.style === "curls");
    this.crown = [add(`head_${who}`, shape), add(`eye_${who}`, eyes, false), add(`lash_${who}`, lashes, false), add(look.headscarf ? "scarf" : look.hair.style === "curls" ? "hair_curls" : look.hair.style === "long" ? "hair_long" : "hair_bob", crown)];
    this.owned.push(...Object.values(this.mats), shape, eyes, lashes, shoes, crown);

    this.drape = new Drape(skirts, q.cols, q.rows);
    this.closed = new BufferAttribute(weave(q.cols, q.rows, false), 1); this.open = new BufferAttribute(weave(q.cols, q.rows, true), 1);
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(this.drape.position, 3).setUsage(DynamicDrawUsage));
    g.setAttribute("normal", new BufferAttribute(this.drape.normal, 3).setUsage(DynamicDrawUsage));
    g.setAttribute("aShade", new BufferAttribute(this.drape.shade, 1).setUsage(DynamicDrawUsage));
    g.setIndex(this.closed);
    this.skirtMesh = new Mesh(g, skirt(tint, this.wind));
    if (q.shadows) { const shadow = skirtShadow(this.wind); this.skirtMesh.customDepthMaterial = shadow; this.owned.push(shadow); }
    // The middle of the waist, as it was draped.
    let z = 0; for (let i = 0; i < q.cols; i++) z += skirts.column.position[i * Math.floor(skirts.column.cols / q.cols) * 3 + 2]! / q.cols;
    this.held.from.set(0, WAIST_Y, z); this.wind.uCarry.value = this.held.carry; this.wind.uFrom.value = this.held.from; this.wind.uTo.value = this.held.to; this.wind.uLegs.value = this.held.legs; this.wind.uArms.value = this.held.arms;
    // Drawn first, so the bodice's soft lower edge blends into cloth and not into the page behind the canvas.
    this.skirtMesh.renderOrder = -1;
    this.skirtMesh.frustumCulled = false; this.skirtMesh.castShadow = this.skirtMesh.receiveShadow = q.shadows;
    fit.add(this.skirtMesh);
    this.owned.push(g, this.skirtMesh.material);

    const plinth = new Mesh(new CylinderGeometry(0.42, 0.424, 0.05, 96), plain(props.dark ? "#43333c" : "#dfe3da", 0.9));
    plinth.position.y = -0.025; plinth.receiveShadow = q.shadows;
    const shade = new Mesh(new CircleGeometry(0.34, 48), new MeshBasicMaterial({ map: contactShadow(), transparent: true, depthWrite: false, toneMapped: false }));
    shade.rotation.x = -Math.PI / 2; shade.position.set(0, 0.0015, 0.03);
    scene.add(plinth, shade);
    this.owned.push(plinth.geometry, plinth.material, shade.geometry, shade.material);

    const ring = (r: number, tube: number) => {
      const group = new Group(), colour = new MeshBasicMaterial({ color: RING.setting, transparent: true, toneMapped: false }), a = new TorusGeometry(r, tube, 12, 128);
      group.add(new Mesh(a, colour)); this.owned.push(a, colour); return { group, colour };
    };
    const leg = ring(0.345, 0.0042), arm = ring(1, 0.055), other = arm.group.clone();
    leg.group.rotation.x = Math.PI / 2;
    const disc = new Mesh(new CircleGeometry(0.344, 96), new MeshBasicMaterial({ color: RING.setting, transparent: true, opacity: 0.06, side: DoubleSide, depthWrite: false, toneMapped: false }));
    disc.name = "disc"; leg.group.add(disc); this.owned.push(disc.geometry, disc.material);
    this.hoop.add(leg.group); fit.add(arm.group, other);
    this.armRings = [{ group: arm.group, side: "L" }, { group: other, side: "R" }];
    this.rings = { leg, arm };

    this.curtain = this.makeCurtain();
    scene.add(this.curtain.group);
    this.set(props, true);
  }

  /** Changes what the figure shows. Everything eases there, and a new outfit comes with a turn. */
  set(p: FigureProps, first = false) {
    const outfit = `${p.dress?.id ?? "own"}+${p.layer?.id ?? ""}`, changed = !first && outfit !== this.outfit;
    if (changed && !this.still) this.twirl = 0;
    this.outfit = outfit; this.p = p; this.fresh = 1.2; this.wake?.();
    const cut = p.dress?.silhouette ?? "column";
    if (cut !== this.cut || first) { this.was = first ? cut : this.cut; this.cut = cut; this.blend = first || this.still ? 1 : 0; }
    this.u.uVee.value = cut === "wrap" ? 1 : 0;
    this.u.uStrap.value = p.dress && p.dress.covers.arm < 0.04 ? 1 : 0;
    if (p.layer) this.mats.jacket.color.set(p.layer.colour);
    const worst = p.verdicts && (["arm", "leg", "neck"] as const).every((k) => p.verdicts![k] !== "short") ? "close" : "short";
    this.u.uWarnA.value.set(WARN[worst][0]); this.u.uWarnB.value.set(WARN[worst][1]);
    this.curtain.group.visible = p.curtain; for (const m of this.crown) m.visible = !p.curtain;
    this.u.uFeet.value = p.curtain ? 1 : 0;
    // Only her feet are drawn behind the curtain, so nothing else may throw a shadow on it.
    this.skinMesh.castShadow = this.q.shadows && !p.curtain;
    if (first || this.still) { this.ease(1); this.swing.reset(this.now.yaw); }
  }

  /** Moves the camera, for scrolling. */
  look(v: NonNullable<FigureProps["view"]>) { this.p = { ...this.p, view: v }; this.wake?.(); }
  /** The first time she's seen, she turns to face you. */
  enter() { if (!this.still) this.twirl = 0.42; }
  turn(by: number) { this.drag += by; this.dragSpeed = by; this.wake?.(); }
  /** Something you'd notice is happening: a turn, a new outfit, a line or the camera on its way. Breathing doesn't count. */
  get lively() { return this.fresh > 0 || this.twirl < 1 || this.blend < 1 || this.moving || Math.abs(this.dragSpeed) > 0.002 || Math.abs(this.drag) > 0.02; }
  castShadow() { this.light.shadow.needsUpdate = true; }
  get blinking() { return this.blink < 0; }

  private target() {
    const { p } = this, scarf = !!MODELS[p.model].headscarf;
    const c = p.dress?.covers ?? (scarf ? { arm: 1, leg: 1, neck: 0.62 } : { arm: 0.34, leg: 0.86, neck: 0.5 }), warn = (k: LimbPart) => (p.verdicts && (p.verdicts[k] === "short" || p.verdicts[k] === "close") ? 1 : 0), v = p.view ?? DEFAULT_VIEW;
    return {
      arm: c.arm, leg: c.leg, neck: c.neck, jacket: p.layer ? 1 : 0, warnArm: warn("arm"), warnLeg: warn("leg"), warnNeck: scarf ? 0 : warn("neck"),
      armLine: p.line?.arm ?? 1, legLine: p.line?.leg ?? 1, neckLine: p.line?.neck ?? 1, show: p.line && !p.curtain ? 1 : 0, yaw: v.yaw, y: v.y, zoom: v.zoom,
    };
  }

  private ease(k: number) {
    const to = this.target(), quick = 1 - (1 - k) ** 3;
    this.moving = false;
    for (const key of Object.keys(to) as (keyof typeof to)[]) { const gap = to[key] - this.now[key]; if (Math.abs(gap) > 0.004) this.moving = true; this.now[key] += gap * (key.endsWith("Line") ? quick : k); }
    this.colour.lerp(TINT.set(this.p.dress?.colour ?? OWN), k);
    this.mats.top.color.copy(this.colour); this.skirtMesh.material.color.copy(this.colour);
    for (const part of ["arm", "leg", "neck"] as const) this.ink[part].lerp(TINT.set((this.p.dark ? RING_DARK : RING)[this.p.verdicts ? this.p.verdicts[part] : "setting"]), k);
  }

  /** Moves everything on by `dt` seconds. `wind` comes from scrolling, `see` from the visitor's pointer. */
  update(dt: number, wind: number, see: Attention) {
    const { now, u, q, drape, gaze, wish, glance } = this;
    this.clock += dt; this.fresh -= dt;
    this.ease(this.still ? 1 : 1 - Math.exp(-dt * 3.4));
    if (this.twirl < 1) this.twirl = Math.min(1, this.twirl + dt / 2.3);
    if (this.blend < 1) this.blend = Math.min(1, this.blend + dt / 1.5);
    this.dragSpeed *= Math.exp(-dt * 3.2);
    if (Math.abs(this.dragSpeed) > 1e-4) this.drag += this.dragSpeed * dt * 14;
    // Left alone, the figure slowly comes back to face you.
    else this.drag *= Math.exp(-dt * 0.7);
    const angle = now.yaw + this.drag + (this.twirl < 1 ? ease(this.twirl) * Math.PI * 2 : 0);
    this.body.rotation.y = angle;

    // She follows her own thoughts until you point somewhere she can comfortably look. The eyes get there first, the head follows.
    const moment = this.still ? this.phase : this.phase + this.clock; this.rig.idle(moment, wish);
    let facing = (angle * 180) / Math.PI % 360; if (facing > 180) facing -= 360; if (facing < -180) facing += 360;
    let to = see.yaw - facing; if (to > 180) to -= 360; if (to < -180) to += 360;
    const pull = this.still ? 0 : see.pull * Math.max(0, 1 - Math.max(0, Math.abs(to) - 50) / 25); wish.yaw += (Math.max(-46, Math.min(46, to)) - wish.yaw) * pull; wish.up += (see.up - wish.up) * pull;
    const slow = this.still ? 1 : 1 - Math.exp(-dt * 3.6), quick = this.still ? 1 : 1 - Math.exp(-dt * 13);
    gaze.yaw += (wish.yaw - gaze.yaw) * slow; gaze.up += (wish.up - gaze.up) * slow; gaze.tilt += (wish.tilt - gaze.tilt) * slow;
    glance.yaw += (Math.max(-22, Math.min(22, wish.yaw - gaze.yaw)) - glance.yaw) * quick; glance.up += (Math.max(-12, Math.min(12, wish.up - gaze.up)) - glance.up) * quick;
    this.rig.pose(moment, gaze, Math.max(0, this.swing.opening) * 1.15); hold(this.rig, this.held); this.wind.uYaw.value = this.held.yaw;
    const f = this.looks, e = f.uAcross.value, up = SCRATCH.fromArray(index.face, 3); f.uGlance.value.setFromMatrix4(TURN.makeRotationAxis(up, (glance.yaw * Math.PI) / 180).multiply(TILT.makeRotationAxis(e, (-glance.up * Math.PI) / 180)));
    if (!this.still && (this.blink -= dt) < -0.17) this.blink = Math.random() < 0.18 ? 0.12 : 1.6 + Math.random() * 3.4;
    const shut = this.blink < 0 ? Math.sin((-this.blink / 0.17) * Math.PI) : 0; f.uShut.value = Math.min(1, shut * 1.15);

    const hem = hemY(Math.max(0.02, now.leg)), mix = ease(this.blend), key = `${hem.toFixed(4)}|${this.was}|${this.cut}|${mix.toFixed(3)}`;
    if (key !== this.shaped) {
      this.shaped = key; drape.shape(this.was, this.cut, mix, hem);
      const a = this.skirtMesh.geometry.attributes; a.position!.needsUpdate = a.normal!.needsUpdate = a.aShade!.needsUpdate = true;
      this.skirtMesh.geometry.setIndex(this.cut === "wrap" && this.blend === 1 ? this.open : this.closed);
      if (this.blend === 1) this.was = this.cut;
    }
    if (!this.still) this.swing.step(dt, angle, this.cut, wind * 0.08, Math.abs(wind) * 0.22);
    for (let k = 0; k < this.wind.uSwing.value.length; k++) this.wind.uSwing.value[k]!.fromArray(this.swing.rows, k * 4);

    if (!this.still) this.wind.uTime.value = this.clock % 1000;

    this.skirtMesh.visible = this.topMesh.visible = !this.p.curtain;
    this.layerMesh.visible = now.jacket > 0.02 && !this.p.curtain;
    // Shadows are redrawn in turns, one figure at a time, and more often while she spins.
    if (q.shadows && ++this.frames % (this.twirl < 1 ? 2 : 3) === 0) this.light.shadow.needsUpdate = true;

    u.uArm.value = now.arm; u.uHem.value = hem; u.uNeck.value = now.neck; u.uJacket.value = now.jacket;
    u.uLine.value.set(now.armLine, hemY(now.legLine), now.neckLine); u.uWarn.value.set(now.warnArm, now.warnLeg, now.warnNeck);
    u.uDraw.value = MODELS[this.p.model].headscarf ? 0 : now.show; u.uInk.value.copy(this.ink.neck);
    this.placeRings();
    if (this.p.curtain) this.waveCurtain(wind);
  }

  private placeRings() {
    const { now, rings } = this, s = Math.max(0.001, now.show), seen = now.show > 0.02;
    rings.leg.group.position.set(this.held.to.x * 0.6 * Math.cos(this.body.rotation.y), hemY(now.legLine), -this.held.to.x * 0.6 * Math.sin(this.body.rotation.y)); rings.leg.group.scale.set(s, 0.94 * s, 1); rings.leg.group.visible = seen;
    rings.leg.colour.color.copy(this.ink.leg); rings.arm.colour.color.copy(this.ink.arm);
    (rings.leg.group.getObjectByName("disc") as Mesh<BufferGeometry, MeshBasicMaterial>).material.color.copy(this.ink.leg);
    // Sleeves and a jacket add a little width for the ring to clear.
    const room = 0.013 + 0.007 * now.jacket;
    for (const { group, side } of this.armRings) {
      const { at, dir, r } = this.armAt(side), k = (r + room) * s;
      group.position.copy(at); group.quaternion.setFromUnitVectors(FORWARD, dir); group.scale.set(k, k, k); group.visible = seen;
    }
  }

  /** The ring's place on an arm that moves. */
  private armAt(side: "L" | "R") {
    const t = this.now.armLine, a = armRing(side, t, this.ringAt), mix = Math.min(1, Math.max(0, (t - ELBOW + 0.07) / 0.14)), p = new Vector3(a.x, a.y, a.z), d = new Vector3(a.dx, a.dy, a.dz).multiplyScalar(0.02).add(p);
    const at = this.rig.carry(p, `upper.${side}`, `fore.${side}`, mix), dir = this.rig.carry(d, `upper.${side}`, `fore.${side}`, mix).sub(at).normalize(); return { at, dir, r: a.r };
  }

  /** Where the drag handles belong, in the camera's −1…1 space. */
  handles(): Record<LimbPart, Vector3> {
    const { now, build: b } = this, turn = new Quaternion().setFromAxisAngle(UP, this.body.rotation.y), side = new Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const world = (x: number, y: number, z: number) => new Vector3(x * b.girth * b.tall, y * b.tall, z * b.girth * b.tall).applyQuaternion(turn);
    const arms = (["L", "R"] as const).map((k) => { const a = this.armAt(k); return { at: world(a.at.x, a.at.y, a.at.z), r: a.r + 0.014 }; }).sort((p, q) => q.at.dot(side) - p.at.dot(side))[0]!, n0 = neckPoint(now.neckLine), n = this.rig.carry(new Vector3(n0.x, n0.y, n0.z), "chest", "neck", 0.35);
    return {
      leg: new Vector3(0, hemY(now.legLine) * b.tall, 0).addScaledVector(side, 0.345 * b.tall).project(this.camera),
      arm: arms.at.addScaledVector(side, arms.r).project(this.camera),
      neck: world(n.x, n.y, n.z).addScaledVector(side, 0.075).project(this.camera),
    };
  }

  frame(aspect: number) {
    const { camera, now } = this, tan = Math.tan((camera.fov * Math.PI) / 360);
    const distance = Math.max(FRAME_HEIGHT / (2 * tan), 0.84 / (2 * tan * aspect)) / now.zoom;
    camera.aspect = aspect;
    camera.position.set(0, now.y + distance * 0.05, distance);
    camera.lookAt(0, now.y, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  private makeCurtain() {
    const group = new Group(), nx = 160, ny = 28, pos = new Float32Array((nx + 1) * (ny + 1) * 3), ix: number[] = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const k = (j * (nx + 1) + i) * 3; pos[k] = (i / nx - 0.5) * 0.7; pos[k + 1] = 1.76 - (j / ny) * 1.64; }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos.slice(), 3).setUsage(DynamicDrawUsage)); g.setAttribute("aShade", new BufferAttribute(new Float32Array(pos.length / 3).fill(1), 1).setUsage(DynamicDrawUsage)); g.setIndex(ix);
    const mesh = new Mesh(g, whole("#9aa999", 0.85, true));
    mesh.position.z = 0.2; mesh.castShadow = mesh.receiveShadow = this.q.shadows;
    const rail = new Mesh(new BoxGeometry(0.8, 0.012, 0.012), plain("#17211d", 0.35));
    rail.position.set(0, 1.772, 0.2);
    group.add(mesh, rail);
    this.owned.push(g, mesh.material, rail.geometry, rail.material);
    return { group, mesh, base: pos };
  }

  private waveCurtain(wind: number) {
    const { mesh, base } = this.curtain, a = mesh.geometry.attributes.position as BufferAttribute, shade = mesh.geometry.attributes.aShade as BufferAttribute, t = this.still ? 0 : this.clock;
    for (let k = 0; k < base.length; k += 3) {
      const x = base[k]!, down = (1.76 - base[k + 1]!) / 1.64, fold = Math.sin(x * 74 + Math.sin(down * 2.6 + t * 0.4) * 0.45 + Math.sin(x * 11) * 1.3), deep = 0.016 + 0.016 * down;
      a.array[k] = x + Math.sin(t * 0.8 + down * 2.4) * 0.008 * down + wind * 0.0016 * down;
      a.array[k + 2] = fold * deep + Math.sin(t * 0.9 + x * 6 + down * 2) * 0.016 * down;
      shade.array[k / 3] = 0.42 + 0.58 * (fold * 0.5 + 0.5) ** 0.8;
    }
    a.needsUpdate = shade.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  }

  dispose() { this.rig.skeleton.dispose(); this.owned.forEach((o) => o.dispose()); this.light.dispose(); }
}
