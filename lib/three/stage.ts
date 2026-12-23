import { BackSide, BoxGeometry, Color, FrontSide, Mesh, MeshBasicMaterial, NeutralToneMapping, PCFShadowMap, PlaneGeometry, PMREMGenerator, Scene, WebGLRenderer, type Material, type Object3D, type Texture } from "three";
import { breathe, isSmall } from "@/lib/device";
import type { LimbPart } from "@/lib/types";
import { loadFigure } from "./assets";
import { Figure, type FigureProps, type Quality } from "./figure";

const HIGH: Quality = { cols: 256, rows: 52, shadows: true };
const LOW: Quality = { cols: 128, rows: 36, shadows: false };

export interface Slot { figure: Figure; el: HTMLElement; onHandles?: (at: Record<LimbPart, { x: number; y: number }>) => void; onFirst?: () => void; drawn: boolean; /** Its shaders are compiled. */ ready: boolean }
type Hooks = Pick<Slot, "onHandles" | "onFirst">;

/** Milliseconds between pictures while something happens, and while they only breathe. */
const LIVELY = 1000 / 60, CALM = 1000 / 30;
/** The most pixels one canvas may have. */
const PIXELS = { small: 1_100_000, large: 2_600_000 };

/** A photo studio to light from: a big soft window on her right, a cool strip behind, and a pale floor. */
function studio() {
  const room = new Scene(), made: { dispose(): void }[] = [];
  const add = (g: PlaneGeometry | BoxGeometry, colour: string, power: number, at: [number, number, number], inside = false) => { const m = new MeshBasicMaterial({ color: new Color(colour).multiplyScalar(power), side: inside ? BackSide : FrontSide }), o = new Mesh(g, m); o.position.set(...at); if (!inside) o.lookAt(0, 0.4, 0); room.add(o); made.push(g, m); };
  add(new BoxGeometry(12, 8, 12), "#8f978f", 0.42, [0, 2, 0], true);
  add(new PlaneGeometry(3.6, 4.6), "#fff1e4", 8.4, [-4.6, 3, 3.2]); add(new PlaneGeometry(1.1, 5), "#dfe9ff", 9, [4.8, 2.4, -2.6]); add(new PlaneGeometry(5, 2.4), "#ffffff", 3.4, [0.4, 5.6, 0.6]); add(new PlaneGeometry(1.4, 3.6), "#fff4e6", 2.4, [4.6, 1.6, 3.8]); add(new PlaneGeometry(9, 9), "#d9d5c8", 0.75, [0, -1.8, 0]);
  return { room, clear: () => made.forEach((x) => x.dispose()) };
}

/** One canvas behind a section, drawing each figure into the box its element takes up. */
export class Stage {
  private renderer: WebGLRenderer;
  private env!: Texture;
  private slots = new Set<Slot>();
  private raf = 0;
  private last = 0;
  private scroll = 0;
  private wind = 0;
  private pointer = { x: 0, y: 0, at: -1e9 };
  private slow = 0;
  private small: boolean;
  private wasLively = false;
  /** When something last happened, when the page last scrolled, and who was in the last picture. */
  private woken = 0;
  private scrolled = -1e9;
  private inView = "";
  private closed = false;
  private warming = Promise.resolve();
  /** Shaders this canvas has drawn with. */
  private tried = new Set<object>();
  private sizes: ResizeObserver;
  private static open = 0;
  private seen = true;
  private watch: IntersectionObserver;
  private quality: Quality;
  private ratio: number;
  readonly still: boolean;

  private constructor(private canvas: HTMLCanvasElement, private parts: Awaited<ReturnType<typeof loadFigure>>) {
    const small = (this.small = isSmall());
    this.still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.quality = small ? LOW : HIGH;
    this.ratio = Math.min(window.devicePixelRatio, small ? 1.5 : 2);
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: small ? "default" : "high-performance" });
    // Asking for errors makes the page wait for every shader.
    this.renderer.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.shadowMap.enabled = this.quality.shadows;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.setClearColor(0, 0);
    this.scroll = window.scrollY;
    this.watch = new IntersectionObserver(([e]) => { this.seen = !!e?.isIntersecting; if (this.seen) this.wake(); }, { rootMargin: "120px" });
    this.watch.observe(canvas);
    this.sizes = new ResizeObserver(() => { this.inView = ""; this.wake(); }); this.sizes.observe(canvas);
    window.addEventListener("pointermove", this.onPointer, { passive: true });
    window.addEventListener("scroll", this.onScroll, { passive: true });
    Stage.open++;
  }

  static async create(canvas: HTMLCanvasElement) {
    const parts = await loadFigure(), s = new Stage(canvas, parts);
    await breathe();
    const pm = new PMREMGenerator(s.renderer), { room, clear } = studio();
    s.env = pm.fromScene(room, 0.03).texture;
    clear(); pm.dispose();
    await breathe();
    return s;
  }

  add(el: HTMLElement, props: FigureProps, extra: Hooks): Slot {
    const slot: Slot = { el, figure: new Figure(this.parts, this.env, props, this.quality, this.still), drawn: false, ready: false, ...extra };
    slot.figure.wake = this.wake;
    this.slots.add(slot); this.sizes.observe(el);
    this.warming = this.warming.then(() => this.warm(slot)).catch(() => { slot.ready = true; }).then(this.wake);
    return slot;
  }
  remove(slot: Slot) { this.slots.delete(slot); this.sizes.unobserve(slot.el); slot.figure.dispose(); }

  /** Has the graphics card prepare her shaders in the background. Drawing her straight away would freeze the page until they're done. */
  private async warm(slot: Slot) {
    if (this.closed || !this.slots.has(slot)) return;
    const { scene, camera } = slot.figure, made: Material[] = [], pieces: Mesh[] = [], state = this.renderer.properties as unknown as { get(m: Material): { currentProgram?: { isReady(): boolean } } };
    slot.figure.frame(1); scene.traverse((o) => { if ((o as Mesh).isMesh) pieces.push(o as Mesh); });
    // One by one: even asking for a shader takes a moment.
    for (const piece of pieces) { if (this.closed || !this.slots.has(slot)) return; made.push(...(this.renderer.compile(piece, camera, scene) as Set<Material>)); await breathe(); }
    while (!this.closed && this.slots.has(slot) && !made.every((m) => state.get(m).currentProgram?.isReady() ?? true)) await new Promise((r) => setTimeout(r, 16));
    // Some graphics cards only finish a shader when it's first drawn with. Each gets a turn on a single pixel, in a frame of its own.
    for (const [i, piece] of pieces.entries()) {
      if (this.closed || !this.slots.has(slot)) return;
      const shader = state.get(made[i]!).currentProgram;
      if (!shader || this.tried.has(shader)) continue;
      this.tried.add(shader); this.drawAlone(slot.figure, piece);
      await new Promise((r) => setTimeout(r, 24));
    }
    slot.ready = true;
  }

  private drawAlone(figure: Figure, piece: Mesh) {
    const was: [Object3D, boolean][] = [];
    figure.scene.traverse((o) => { was.push([o, o.visible]); o.visible = !(o as Mesh).isMesh || o === piece; });
    if (this.quality.shadows) figure.castShadow();
    this.renderer.setScissorTest(true); this.renderer.setScissor(0, 0, 1, 1); this.renderer.setViewport(0, 0, 1, 1);
    this.renderer.render(figure.scene, figure.camera);
    for (const [o, visible] of was) o.visible = visible;
  }

  private onPointer = (e: PointerEvent) => { if (e.pointerType === "mouse") { this.pointer = { x: e.clientX, y: e.clientY, at: performance.now() }; this.wake(); } };
  private onScroll = () => { this.scrolled = performance.now(); this.wake(); };
  private wake = () => { this.woken = performance.now(); if (!this.raf && !this.closed) { this.last = 0; this.raf = requestAnimationFrame(this.tick); } };

  private tick = (t: number) => {
    this.raf = 0;
    if (!this.seen || !this.slots.size) return;
    let shown = 0, inView = "", lively = false, blinking = false;
    for (const s of this.slots) if (s.ready && this.visible(s)) { shown++; inView += s.figure.scene.id + " "; lively ||= !s.drawn || s.figure.lively; blinking ||= s.figure.blinking; }
    const changed = inView !== this.inView, now = performance.now();
    if (lively) this.woken = now;
    // Nothing has happened for a while: hold the last picture and give the graphics card a rest, until someone moves.
    if (!lively && !changed && !blinking && now - this.woken > (this.still ? 300 : this.small ? 8_000 : 25_000)) return;
    this.raf = requestAnimationFrame(this.tick);
    if (!shown && !changed) return;
    // While a phone scrolls, the picture simply moves along with the page.
    if (this.small && !lively && !changed && now - this.scrolled < 140) return;
    const gap = lively && !(this.small && shown > 1) ? LIVELY : CALM, since = this.last ? t - this.last : gap;
    if (!changed && since < gap - 1.5) return;
    this.last = t; this.inView = inView;
    if (lively && this.wasLively) this.adapt(since / 1000, gap / 1000);
    this.wasLively = lively;
    this.draw(Math.min(since / 1000, 1 / 20));
  };

  private visible(s: Slot) { const r = s.el.getBoundingClientRect(); return r.bottom > -60 && r.top < window.innerHeight + 60 && r.width > 0; }

  /** Draws `frames` frames back to back and returns the milliseconds each took, GPU included. */
  measure(frames = 60): number {
    const gl = this.renderer.getContext(), px = new Uint8Array(4), t0 = performance.now();
    for (let i = 0; i < frames; i++) { this.draw(1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
    return (performance.now() - t0) / frames;
  }

  private draw(dt: number) {

    // Scrolling moves the air. The faster you go, the more the cloth lifts.
    const y = window.scrollY, speed = (y - this.scroll) / Math.max(dt, 1 / 120);
    this.scroll = y;
    this.wind += (Math.max(-26, Math.min(26, speed * 0.011)) - this.wind) * (1 - Math.exp(-dt * 7));
    // After a few quiet seconds they stop following the pointer and go back to themselves.
    const { x: mx, y: my, at } = this.pointer, idle = (performance.now() - at) / 1000, pull = Math.max(0, Math.min(1, 4 - idle));

    const { canvas, renderer } = this, w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(this.ratio, Math.sqrt((this.small ? PIXELS.small : PIXELS.large) / (w * h)));
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) { renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); }
    const box = canvas.getBoundingClientRect();
    renderer.setScissorTest(false); renderer.clear(); renderer.setScissorTest(true);
    let arrived = false;
    for (const s of this.slots) {
      // One newcomer per picture: the first time, all her shapes still have to go to the graphics card.
      if (!s.ready || (!s.drawn && arrived)) continue;
      const r = s.el.getBoundingClientRect();
      if (r.bottom < -60 || r.top > window.innerHeight + 60 || !r.width) continue;
      const ex = mx - (r.left + r.width / 2), ey = r.top + r.height * 0.2 - my, reach = r.height * 0.75;
      s.figure.update(dt, this.still ? 0 : this.wind, { yaw: (Math.atan2(ex, reach) * 180) / Math.PI, up: Math.max(-34, Math.min(18, (Math.atan2(ey, reach * 1.2) * 180) / Math.PI)), pull });
      s.figure.frame(r.width / r.height);
      arrived ||= !s.drawn;
      const x = r.left - box.left, bottom = box.bottom - r.bottom;
      renderer.setViewport(x, bottom, r.width, r.height); renderer.setScissor(x, bottom, r.width, r.height);
      renderer.render(s.figure.scene, s.figure.camera);
      if (s.onHandles) {
        const at = s.figure.handles(), px = (k: LimbPart) => ({ x: ((at[k].x + 1) / 2) * r.width, y: ((1 - at[k].y) / 2) * r.height });
        s.onHandles({ arm: px("arm"), leg: px("leg"), neck: px("neck") });
      }
      if (!s.drawn) { s.drawn = true; canvas.style.opacity = "1"; s.figure.enter(); s.onFirst?.(); }
    }
  }

  /** Drops detail when the device can't keep up: sharpness as soon as it falls short of smooth, shadows only when it struggles. */
  private adapt(dt: number, goal: number) {
    if (dt > 0.25) return;
    this.slow += dt > goal * (this.ratio > 1 ? 1.45 : 1.9) ? 1 : -0.6;
    this.slow = Math.max(0, this.slow);
    if (this.slow < 45) return;
    this.slow = 0;
    if (this.ratio > 1) this.ratio = Math.max(1, this.ratio - 0.4);
    else if (this.quality.shadows) { this.quality = { ...this.quality, shadows: false }; this.renderer.shadowMap.enabled = false; }
  }

  close() {
    if (this.closed) return;
    this.closed = true; cancelAnimationFrame(this.raf); this.raf = 0;
    this.watch.disconnect(); this.sizes.disconnect();
    window.removeEventListener("pointermove", this.onPointer); window.removeEventListener("scroll", this.onScroll);
    this.slots.forEach((s) => s.figure.dispose()); this.slots.clear();
    this.env.dispose(); this.renderer.dispose(); this.renderer.forceContextLoss();
    // The shapes are shared. Once no stage is left they let go of the last one, or a phone would keep its memory.
    if (--Stage.open === 0) Object.values(this.parts.parts).forEach((g) => g.dispose());
    this.canvas.width = this.canvas.height = 0;
  }
}
