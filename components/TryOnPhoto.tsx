"use client";

import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import { dragLimb, drawLine, LIMBS, skinPast, valueAt, type BodyMap } from "@/lib/body-map";
import { PART_NAME, RANGE_MIN, stopName } from "@/lib/parts";
import type { CoverageLine, LimbPart, Verdict, Verdicts } from "@/lib/types";
import { KnobFace } from "./Knob";
import { GeneratedTag } from "./ui";

const PARTS: LimbPart[] = ["arm", "leg", "neck"];
const COLOUR: Record<Verdict, string> = { covered: "var(--color-covered)", close: "var(--color-close)", short: "var(--color-short)", cant_tell: "var(--color-unknown)" };

interface Props {
  /** The photo from before the try-on. With one, you can slide between the two. */
  before?: string | null;
  beforeName?: string;
  /** The picture the lines belong to. */
  src: string;
  alt: string;
  generated?: boolean;
  map?: BodyMap | null;
  line: CoverageLine;
  verdicts?: Verdicts | null;
  onLineChange?: (part: LimbPart, value: number) => void;
  busy?: boolean;
  className?: string;
}

/** A person's own lines on a real photo, with the skin that shows past them marked. */
export function TryOnPhoto({ before = null, beforeName = "Your photo", src, alt, generated = false, map = null, line, verdicts = null, onLineChange, busy = false, className = "" }: Props) {
  /** How much of the new picture is uncovered, from the left. */
  const [share, setShare] = useState(100);
  const [sliding, setSliding] = useState(false);
  /** What lies on top while the new picture is wiped in: the last picture, or the photo it started from. */
  const [under, setUnder] = useState(before);
  const last = useRef(before), frame = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const from = last.current;
    if (!from || from === src) { last.current = src; return; }
    setUnder(from); setSliding(true); setShare(0);
    const start = setTimeout(() => { last.current = src; setSliding(false); setShare(100); }, 60), done = setTimeout(() => setUnder(before), 1700);
    return () => { clearTimeout(start); clearTimeout(done); };
  }, [src, before]);

  const pull = (part: LimbPart) => ({
    onPointerDown: (e: PointerEvent<HTMLSpanElement>) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); },
    onPointerMove: (e: PointerEvent<HTMLSpanElement>) => {
      if (!map || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
      const box = frame.current!.getBoundingClientRect(), limb = dragLimb(map, part);
      if (limb) onLineChange!(part, Math.round(Math.max(RANGE_MIN[part], valueAt(limb, ((e.clientY - box.top) / box.height) * map.h)) * 100) / 100);
    },
  });

  return (
    <figure className={className}>
      <div ref={frame} className="relative overflow-clip bg-stage">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} className="block w-full select-none" draggable={false} />
        {map ? <Lines key={src} map={map} line={line} verdicts={verdicts} /> : null}
        {generated ? <GeneratedTag className="absolute left-0 top-0" /> : null}
        {map && onLineChange && share > 98 ? PARTS.map((p) => {
          const knob = dragLimb(map, p) ? drawLine(map, p, line).sort((a, b) => b.knob.x - a.knob.x)[0]?.knob : null;
          return knob ? (
            <span key={p} aria-hidden title={`Drag: ${stopName(p, line[p])}`} {...pull(p)} className="absolute -ml-[22px] -mt-[22px] grid size-11 cursor-ns-resize touch-none place-items-center" style={{ left: `${(knob.x / map.w) * 100}%`, top: `${(knob.y / map.h) * 100}%` }}>
              <KnobFace colour={verdicts ? COLOUR[verdicts[p]] : "var(--color-chalk)"} />
              <span className="pointer-events-none absolute left-[38px] top-1/2 -translate-y-1/2 rounded-[2px] bg-white/90 px-1.5 text-[0.8125rem] font-semibold leading-5">{PART_NAME[p]}</span>
            </span>
          ) : null;
        }) : null}

        {under ? (
          <div aria-hidden className={`absolute inset-0 ${sliding ? "" : "transition-[clip-path] duration-[1500ms] ease-[var(--ease-draw)]"}`} style={{ clipPath: `inset(0 0 0 ${share}%)` }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={under} alt="" className="size-full object-cover" draggable={false} />
            {under === before ? <span className="absolute right-0 top-0 bg-white px-2 py-0.5 text-xs font-semibold">{beforeName}</span> : null}
          </div>
        ) : null}
        {under && share < 100 ? <span aria-hidden className={`absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_8px_rgb(23_33_29/0.4)] ${sliding ? "" : "transition-[left] duration-[1500ms] ease-[var(--ease-draw)]"}`} style={{ left: `${share}%` }} /> : null}
        {busy ? <span aria-hidden className="scan" /> : null}
      </div>
      {before && before !== src ? (
        <label className="mt-1 grid grid-cols-[auto_1fr_auto] items-center gap-3 text-[0.95rem] text-ink-soft">
          <span>{beforeName}</span>
          <input
            type="range" className="range" min={0} max={100} value={share} aria-label="Slide between the photo and the try-on" aria-valuetext={share > 98 ? "Showing the try-on" : share < 2 ? `Showing ${beforeName.toLowerCase()}` : `${share}% try-on`}
            style={{ "--track": "var(--color-ink)" } as React.CSSProperties} onChange={(e) => { setSliding(true); setUnder(before); setShare(Number(e.target.value)); }}
          />
          <span>Try-on</span>
        </label>
      ) : null}
    </figure>
  );
}

function Lines({ map, line, verdicts }: { map: BodyMap; line: CoverageLine; verdicts: Verdicts | null }) {
  const id = useId(), u = map.w / 520;
  const bare = (part: LimbPart) => (part === "neck" ? [map.neck] : LIMBS[part].map((l) => map.limbs[l])).flatMap((l) => (l ? skinPast(l, line[part]) : []));
  return (
    <svg viewBox={`0 0 ${map.w} ${map.h}`} className="pointer-events-none absolute inset-0 size-full" fill="none" strokeLinecap="round" aria-hidden>
      <defs>
        <pattern id={id} patternUnits="userSpaceOnUse" width={7 * u} height={7 * u} patternTransform="rotate(-52)">
          <rect width={7 * u} height={7 * u} fill="#fff" fillOpacity={0.62} /><rect width={7 * u} height={3.4 * u} fill="var(--color-short)" />
        </pattern>
      </defs>
      {/* Only skin the check itself counts is marked, so the picture and the answer always agree. */}
      {verdicts ? PARTS.filter((p) => verdicts[p] === "short" || verdicts[p] === "close").flatMap((p) => bare(p).map((d, i) => <path key={`${p}${i}`} d={d} fill={`url(#${id})`} className="bare" />)) : null}
      {PARTS.filter((p) => p !== "neck" || line.neck < 0.96).flatMap((p, k) => drawLine(map, p, line).map(({ path }, i) => (
        <g key={`${p}${i}`} style={{ "--delay": `${(verdicts ? 200 : 1300) + k * 160}ms` } as React.CSSProperties}>
          <path d={path} pathLength={1} stroke="#fff" strokeOpacity={0.9} strokeWidth={5.4 * u} className="cord" />
          <path d={path} pathLength={1} stroke={verdicts ? COLOUR[verdicts[p]] : "var(--color-chalk)"} strokeWidth={2.6 * u} className="cord" />
        </g>
      )))}
    </svg>
  );
}
