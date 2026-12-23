import { BufferAttribute, BufferGeometry, Uint8BufferAttribute } from "three";
import type { Cut } from "./drape";
import index from "./figure-index.json";
import type { Clip } from "./rig";
import { asset, breathe } from "@/lib/device";
import type { ModelId } from "@/lib/types";

export type PartName = keyof typeof index.parts;
export interface Drop { cols: number; rows: number; open: boolean; position: Float32Array; shade: Float32Array }
export interface FigureParts { parts: Record<PartName, BufferGeometry>; skirts: Record<Cut, Drop>; clips: Record<ModelId, Clip> }
let loading: Promise<FigureParts> | null = null;

/** Loads what Blender exported, once, and shares it between every figure on the page. */
export function loadFigure() {
  return (loading ??= (async () => {
    const res = await fetch(asset("/figure/figure.pack"));
    if (!res.ok || !res.body) throw new Error("The figure didn't load");
    const data = await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    let at = 0;
    const next = <T>(make: (at: number) => T, bytes: number) => { const v = make(at); at += bytes + ((4 - (bytes % 4)) % 4); return v; };
    /** Values are stored column by column as steps from the one before. This adds them back up. */
    const wide = (n: number, k: number, scale: number) => {
      const raw = next((o) => new Int16Array(data, o, n * k), n * k * 2), out = new Float32Array(n * k);
      for (let c = 0, i = 0; c < k; c++) for (let v = 0, r = 0; r < n; r++, i++) { v = ((v + raw[i]!) << 16) >> 16; out[r * k + c] = v / scale; }
      return out;
    };
    const small = (n: number, k: number) => {
      const raw = next((o) => new Int8Array(data, o, n * k), n * k), out = new Float32Array(n * k);
      for (let c = 0, i = 0; c < k; c++) for (let v = 0, r = 0; r < n; r++, i++) { v = ((v + raw[i]!) << 24) >> 24; out[r * k + c] = v / 127; }
      return out;
    };
    const bytes = (n: number, k: number) => {
      const raw = next((o) => new Uint8Array(data, o, n * k), n * k), out = new Uint8Array(n * k);
      for (let c = 0, i = 0; c < k; c++) for (let v = 0, r = 0; r < n; r++, i++) { v = (v + raw[i]!) & 255; out[r * k + c] = v; }
      return out;
    };
    const parts = {} as Record<PartName, BufferGeometry>;
    for (const [name, p] of Object.entries(index.parts) as [PartName, (typeof index.parts)[PartName]][]) {
      at = p.at;
      const g = new BufferGeometry(), n = p.verts, both = new Float32Array(n * 3), shade = new Float32Array(n);
      g.setAttribute("position", new BufferAttribute(wide(n, 3, index.scale), 3));
      const packed = small(n, 4);
      for (let i = 0; i < n; i++) { both.set(packed.subarray(i * 4, i * 4 + 3), i * 3); shade[i] = (packed[i * 4 + 3]! + 1) / 2; }
      g.setAttribute("normal", new BufferAttribute(both, 3)); g.setAttribute("aShade", new BufferAttribute(shade, 1));
      g.setAttribute("skinIndex", new Uint8BufferAttribute(bytes(n, 4), 4)); g.setAttribute("skinWeight", new Uint8BufferAttribute(bytes(n, 4), 4, true));
      if (p.cut) {
        const cut = wide(n, 5, index.scale / 2), arm = new Float32Array(n * 2), rest = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { arm.set(cut.subarray(i * 5, i * 5 + 2), i * 2); rest.set(cut.subarray(i * 5 + 2, i * 5 + 5), i * 3); }
        g.setAttribute("aArm", new BufferAttribute(arm, 2)); g.setAttribute("aRest", new BufferAttribute(rest, 3));
      }
      if (p.uv) g.setAttribute("uv", new BufferAttribute(wide(n, 2, 16000), 2));
      if (p.lid) g.setAttribute("aLid", new BufferAttribute(wide(n, 1, 10000), 1));
      const steps = next((o) => new Uint16Array(data, o, p.tris * 3), p.tris * 6), ix = new Uint16Array(steps.length);
      for (let i = 0, v = 0; i < ix.length; i++) { v = (v + steps[i]!) & 0xffff; ix[i] = v; }
      g.setIndex(new BufferAttribute(ix, 1)); g.computeBoundingSphere();
      parts[name] = g; await breathe();
    }
    const skirts = {} as Record<Cut, Drop>;
    for (const [name, k] of Object.entries(index.skirts) as [Cut, (typeof index.skirts)[Cut]][]) {
      at = k.at;
      const n = k.cols * k.rows, position = wide(n, 3, index.scale), shade = small(n, 1);
      for (let i = 0; i < n; i++) shade[i] = (shade[i]! + 1) / 2;
      skirts[name] = { cols: k.cols, rows: k.rows, open: k.open, position, shade };
    }
    const clips = {} as Record<ModelId, Clip>, { frames, move, hand } = index.clips;
    for (const [who, c] of Object.entries(index.clips.at) as [ModelId, { at: number }][]) { at = c.at; clips[who] = { spin: wide(frames, move.length * 4, 32000), move: wide(frames, 3, 16000), look: wide(frames, 3, 200), hand: wide(hand.length, 4, 32000) }; }
    return { parts, skirts, clips };
  })().catch((e) => { loading = null; throw e; }));
}
