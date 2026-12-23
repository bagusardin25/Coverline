"use client";

import { createContext, useContext, useEffect, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from "react";
import { isSmall } from "@/lib/device";
import { stopName, RANGE_MIN } from "@/lib/parts";
import type { FigureProps } from "@/lib/three/figure";
import { hold3D, may3D } from "@/lib/three/guard";
import type { Slot, Stage } from "@/lib/three/stage";
import type { CoverageLine, Garment, LimbPart, ModelId, Verdicts } from "@/lib/types";
import { MODELS } from "@/mocks/people";
import { Croquis } from "./Croquis";

const StageContext = createContext<Stage | null>(null), FlatContext = createContext(false);

/** Wraps a section whose figures should be drawn in 3D. The canvas sits behind the content. It's only made once the section is near, and it goes again when the section is far behind, because every canvas holds on to a lot of memory. */
export function Stage3D({ children, className = "" }: { children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage | null>(null), [flat, setFlat] = useState(false);
  useEffect(() => {
    const el = box.current!;
    if (!may3D()) { setFlat(true); return; }
    let shut: (() => void) | null = null;

    const start = () => {
      if (shut) return;
      let live = true, open: Stage | null = null;
      // A fresh canvas each time: once a WebGL context is closed, its canvas can't be used again.
      const canvas = document.createElement("canvas");
      canvas.className = "pointer-events-none absolute inset-0 size-full opacity-0 transition-opacity duration-1000";
      canvas.setAttribute("aria-hidden", "true");
      el.prepend(canvas); hold3D(true);
      const lost = () => { stop(); setFlat(true); };
      const stop = () => { if (!live) return; live = false; shut = null; canvas.removeEventListener("webglcontextlost", lost); setStage(null); open?.close(); canvas.remove(); hold3D(false); };
      shut = stop;
      canvas.addEventListener("webglcontextlost", lost);
      // Without WebGL or on a failed download, flat drawings take over.
      import("@/lib/three/stage").then(({ Stage }) => Stage.create(canvas)).then((s) => { if (live) { open = s; setStage(s); if (process.env.NODE_ENV !== "production") Object.assign(window, { stage3d: s }); } else s.close(); }).catch((e: unknown) => { console.warn("3D view is off:", e); if (live) lost(); });
    };

    const small = isSmall(), watch = (margin: string, seen: (yes: boolean) => void) => { const o = new IntersectionObserver(([e]) => { if (e) seen(e.isIntersecting); }, { rootMargin: `${margin} 0px` }); o.observe(el); return o; };
    const watching = [watch("60%", (yes) => { if (yes) start(); }), watch(small ? "90%" : "160%", (yes) => { if (!yes) shut?.(); })];
    // A computer gets a head start once the page has settled, so the figures are there before you are.
    let timer = 0;
    const settle = () => { timer = window.setTimeout(() => watching.push(watch("120%", (yes) => { if (yes) start(); })), 2000); };
    if (!small) { if (document.readyState === "complete") settle(); else window.addEventListener("load", settle, { once: true }); }
    return () => { clearTimeout(timer); window.removeEventListener("load", settle); watching.forEach((o) => o.disconnect()); shut?.(); };
  }, []);
  return (
    <div ref={box} className={`relative ${className}`}>
      <FlatContext value={flat}><StageContext value={stage}><div className="relative">{children}</div></StageContext></FlatContext>
    </div>
  );
}

interface Props {
  model: ModelId;
  dress?: Garment | null;
  layer?: Garment | null;
  line?: CoverageLine | null;
  verdicts?: Verdicts | null;
  onLineChange?: (part: LimbPart, value: number) => void;
  curtain?: boolean;
  view?: FigureProps["view"];
  /** Hands back a way to move the camera without re-rendering, for scroll. */
  control?: RefObject<((v: NonNullable<FigureProps["view"]>) => void) | null>;
  /** On a dark ground the lines are drawn lighter. */
  dark?: boolean;
  label: string;
  className?: string;
}

/** A person in 3D, or the flat drawing until that's ready. Takes the same props as Croquis. */
export function Figure3D({ model, dress = null, layer = null, line = null, verdicts = null, onLineChange, curtain = false, view, control, dark = false, label, className = "" }: Props) {
  const stage = useContext(StageContext), flat = useContext(FlatContext);
  const box = useRef<HTMLDivElement>(null), slot = useRef<Slot | null>(null), props = useRef<FigureProps>(null!);
  const knobs = useRef<Partial<Record<LimbPart, HTMLSpanElement | null>>>({});
  const [drawn, setDrawn] = useState(false);
  const eye = useRef(view); if (view) eye.current = view;
  props.current = { model, dress, layer, line, verdicts, curtain, dark, view: view ?? eye.current };

  useEffect(() => {
    if (!stage || !box.current) return;
    const s = stage.add(box.current, props.current, {
      onFirst: () => setDrawn(true),
      onHandles: (at) => { for (const k of ["arm", "leg", "neck"] as const) { const el = knobs.current[k]; if (el) el.style.transform = `translate(${at[k].x}px, ${at[k].y}px)`; } },
    });
    slot.current = s;
    if (control) control.current = (v) => { eye.current = v; s.figure.look(v); };
    return () => { slot.current = null; if (control) control.current = null; setDrawn(false); if (s.figure) stage.remove(s); };
  }, [stage, model, control]);
  useEffect(() => { slot.current?.figure.set(props.current); }, [dress, layer, line, verdicts, curtain, dark, view]);

  const parts: LimbPart[] = MODELS[model].headscarf ? ["arm", "leg"] : ["arm", "leg", "neck"];
  /** How much of the picture each line travels over, from one end to the other. */
  const span: Record<LimbPart, number> = { arm: 0.262, leg: 0.4368, neck: -0.1026 };
  const start = useRef<{ y: number; value: number } | null>(null), spin = useRef<number | null>(null);

  const pull = (part: LimbPart) => ({
    onPointerDown: (e: PointerEvent<HTMLSpanElement>) => { e.preventDefault(); e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); start.current = { y: e.clientY, value: line![part] }; },
    onPointerMove: (e: PointerEvent<HTMLSpanElement>) => {
      if (!start.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
      const h = box.current!.clientHeight, w = box.current!.clientWidth, tall = Math.max(1.9, 0.84 / (w / h));
      const v = start.current.value + ((e.clientY - start.current.y) / h) * (tall / 1.9) / span[part];
      onLineChange!(part, Math.round(Math.min(1, Math.max(RANGE_MIN[part], v)) * 100) / 100);
    },
    onPointerUp: () => { start.current = null; },
    onPointerCancel: () => { start.current = null; },
  });

  return (
    <div
      ref={box} role="img" aria-label={label} className={`relative aspect-[172/446] ${className}`} style={{ touchAction: "pan-y", cursor: drawn ? "grab" : undefined }}
      onPointerDown={(e) => { spin.current = e.clientX; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if (spin.current === null || !e.currentTarget.hasPointerCapture(e.pointerId)) return; slot.current?.figure.turn((e.clientX - spin.current) * 0.011); spin.current = e.clientX; }}
      onPointerUp={() => { spin.current = null; }} onPointerCancel={() => { spin.current = null; }}
    >
      {drawn || !flat ? null : <Croquis model={model} dress={dress} layer={layer} line={line} verdicts={verdicts} curtain={curtain} onLineChange={onLineChange} label="" className="absolute inset-0 size-full" />}
      {drawn && onLineChange && line && !curtain ? parts.map((k) => (
        <span key={k} ref={(el) => { knobs.current[k] = el; }} aria-hidden title={`Drag: ${stopName(k, line[k])}`} {...pull(k)}
          className="absolute left-0 top-0 -ml-[22px] -mt-[22px] grid size-11 cursor-ns-resize touch-none place-items-center">
          <span className="grid size-[26px] place-items-center rounded-full border-[1.5px] bg-white shadow-[0_1px_6px_rgb(23_33_29/0.18)] transition-transform duration-300 hover:scale-110" style={{ borderColor: verdicts ? `var(--color-${verdicts[k] === "cant_tell" ? "unknown" : verdicts[k]})` : "var(--color-chalk)" }}>
            <svg viewBox="0 0 10 14" className="h-[11px]" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"><path d="M2 5L5 2L8 5M2 9L5 12L8 9" /></svg>
          </span>
        </span>
      )) : null}
    </div>
  );
}
