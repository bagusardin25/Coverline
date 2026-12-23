"use client";

import { useId, useRef, useState, type PointerEvent } from "react";
import {
  HAND, LEG_PATH, SHOE_PATH, SHOULDER, STRAPS, TORSO_PATH, TROUSER, armNormal, armPath, armPoint, armT, clamp01,
  dressPath, foldPaths, legT, legY, neckT, neckY,
} from "@/lib/figure";
import type { CoverageLine, Garment, LimbPart, ModelId, Verdict, Verdicts } from "@/lib/types";
import { MODELS } from "@/mocks/people";

const LINE_COLOUR: Record<Verdict | "setting", string> = {
  setting: "var(--color-chalk)",
  covered: "var(--color-covered)",
  close: "var(--color-close)",
  short: "var(--color-short)",
  cant_tell: "var(--color-unknown)",
};

const mirror = "translate(200 0) scale(-1 1)";

interface Props {
  model: ModelId;
  dress?: Garment | null;
  layer?: Garment | null;
  line?: CoverageLine | null;
  verdicts?: Verdicts | null;
  /** Called while a line is dragged. Leave out for a still figure. */
  onLineChange?: (part: LimbPart, value: number) => void;
  /** Hides the person and keeps the garment, for the catalogue. */
  garmentOnly?: boolean;
  /** A closed curtain, for people who keep their preview private. */
  curtain?: boolean;
  label: string;
  className?: string;
}

export function Croquis({ model, dress, layer, line, verdicts, onLineChange, garmentOnly, curtain, label, className }: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const svg = useRef<SVGSVGElement>(null);
  const look = MODELS[model];
  // Without a dress the person wears plain everyday clothes: a top and long trousers.
  const own = look.headscarf ? { arm: 1, leg: 0.16, neck: 0.8 } : { arm: 0.34, leg: 0.1, neck: 0.42 };
  const shown = dress?.covers ?? own;
  const sleeve = Math.max(shown.arm, layer?.covers.arm ?? 0);
  const key = `${dress?.id ?? "own"}+${layer?.id ?? ""}`;
  const [wearing, setWearing] = useState({ key, dress: dress ?? null, layer: layer ?? null }), [before, setBefore] = useState<typeof wearing | null>(null);
  if (wearing.key !== key) { setBefore(garmentOnly ? null : wearing); setWearing({ key, dress: dress ?? null, layer: layer ?? null }); }
  const scarf = look.headscarf;
  const neckCovered = scarf ? 1 : shown.neck;

  const colourOf = (p: LimbPart) => LINE_COLOUR[verdicts ? verdicts[p] : "setting"];
  const shows = (p: LimbPart, reach: number) =>
    !!line && !!verdicts && (verdicts[p] === "short" || verdicts[p] === "close") && line[p] > reach;

  const hatch = (p: LimbPart) => `url(#${uid}${verdicts?.[p] === "close" ? "close" : "short"})`;

  const drag = (part: LimbPart) => ({
    onPointerDown: (e: PointerEvent<SVGElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: PointerEvent<SVGElement>) => {
      if (!onLineChange || !svg.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
      const m = svg.current.getScreenCTM();
      if (!m) return;
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
      const raw = part === "leg" ? legT(p.y) : part === "neck" ? neckT(p.y) : armT(200 - p.x + 14, p.y);
      onLineChange(part, Math.round(clamp01(raw) * 100) / 100);
    },
  });

  const armLine = line ? { p: armPoint(line.arm), n: armNormal(line.arm) } : null;

  if (curtain) {
    return (
      <svg viewBox="14 10 172 446" className={className} role="img" aria-label={label}>
        {/* A closed fitting-room curtain, with only the shoes in view. */}
        <g fill="#2A2F2C"><path d={SHOE_PATH} /><path d={SHOE_PATH} transform={mirror} /></g>
        <path d="M24 24H176" stroke="var(--color-ink)" strokeWidth="3" strokeLinecap="round" />
        <path d="M34 30C46 26 58 34 70 30C82 26 94 34 106 30C118 26 130 34 142 30C150 27 158 30 166 30C168 160 169 290 170 424C158 429 148 420 136 425C124 430 112 420 100 425C88 430 76 420 64 425C52 430 42 421 30 424C31 290 32 160 34 30Z" fill="#B4C3B7" />
        <path d="M52 31C50 160 49 290 47 424M70 30C70 160 68 290 66 424M88 31C88 160 86 290 84 426M106 30C106 160 104 290 102 424M124 31C124 160 123 290 121 427M142 30C143 160 142 290 140 424M156 30C157 160 157 290 156 426" fill="none" stroke="#8FA294" strokeWidth="1.6" />
        <path d="M46 24V31M76 24V31M106 24V31M136 24V31M160 24V31" stroke="var(--color-ink)" strokeWidth="2" />
      </svg>
    );
  }

  return (
    <svg ref={svg} viewBox={garmentOnly ? "26 74 148 366" : "14 10 172 446"} className={className} role="img" aria-label={label}>
      <defs>
        {(["short", "close"] as const).map((k) => (
          <pattern key={k} id={`${uid}${k}`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="5" height="5" fill={`var(--color-${k}-tint)`} />
            <rect width="2" height="5" fill={`var(--color-${k})`} />
          </pattern>
        ))}
        <clipPath id={`${uid}l`}><path d={LEG_PATH} /><path d={LEG_PATH} transform={mirror} /></clipPath>
        <clipPath id={`${uid}t`}><path d={TORSO_PATH} /></clipPath>
      </defs>

      {garmentOnly ? null : (
        <g>
          {!scarf && <HairBack style={look.hair.style} colour={look.hair.colour} />}
          <g fill={look.skin}>
            <path d={LEG_PATH} /><path d={LEG_PATH} transform={mirror} />
            <path d={TORSO_PATH} />
            {[undefined, mirror].map((t, i) => (
              <g key={i} transform={t}><path d={armPath(0, 1)} /><path d={HAND} /></g>
            ))}
          </g>
          <g fill="#2A2F2C"><path d={SHOE_PATH} /><path d={SHOE_PATH} transform={mirror} /></g>
          {line && shows("leg", shown.leg) ? (
            <rect x="60" width="80" y={legY(shown.leg)} height={legY(line.leg) - legY(shown.leg)} fill={hatch("leg")} clipPath={`url(#${uid}l)`} />
          ) : null}
          {line && shows("arm", sleeve)
            ? [undefined, mirror].map((t, i) => <path key={i} transform={t} d={armPath(sleeve, line.arm)} fill={hatch("arm")} />)
            : null}
          {line && shows("neck", neckCovered) ? (
            <rect x="60" width="80" y={neckY(line.neck)} height={neckY(neckCovered) - neckY(line.neck)} fill={hatch("neck")} clipPath={`url(#${uid}t)`} />
          ) : null}
        </g>
      )}

      <Clothes dress={dress ?? null} layer={layer ?? null} own={own} />
      {/* The dress before this one lies on top and fades, so a change never shows more of the body than either dress does. */}
      {before ? <g key={before.key} className="takeoff"><Clothes dress={before.dress} layer={before.layer} own={own} /></g> : null}

      {garmentOnly ? null : scarf ? (
        <g>
          <path d="M100 15C82 15 74 29 75 46C75.6 58 74 72 66 88C62 97 71 112 84 117C95 121 109 120 119 115C130 110 138 97 134 88C126 72 124.4 58 125 46C126 29 118 15 100 15Z" fill={scarf} />
          <ellipse cx="100" cy="46" rx="14" ry="18.5" fill={look.skin} />
          <path d="M86 58C92 74 110 80 128 92M79 66C84 84 96 98 112 116" fill="none" stroke="#000" strokeOpacity="0.17" strokeWidth="1.1" />
        </g>
      ) : (
        <g>
          <ellipse cx="100" cy="44" rx="15.5" ry="20.5" fill={look.skin} />
          <HairFront style={look.hair.style} colour={look.hair.colour} />
        </g>
      )}

      {line && armLine ? (
        <g>
          <LegLine y={legY(line.leg)} colour={colourOf("leg")} />
          {[undefined, mirror].map((t, i) => {
            const at = { x1: armLine.p[0] - armLine.n[0] * 14, y1: armLine.p[1] - armLine.n[1] * 14, x2: armLine.p[0] + armLine.n[0] * 14, y2: armLine.p[1] + armLine.n[1] * 14 };
            return (
              <g key={i} transform={t} strokeLinecap="round">
                <line {...at} stroke="#fff" strokeWidth="5" />
                <line {...at} stroke={colourOf("arm")} strokeWidth="2.4" />
              </g>
            );
          })}
          {scarf ? null : (
            <g fill="none" strokeLinecap="round">
              <path d={`M84 ${neckY(line.neck)}Q100 ${neckY(line.neck) + 5} 116 ${neckY(line.neck)}`} stroke="#fff" strokeWidth="5" />
              <path d={`M84 ${neckY(line.neck)}Q100 ${neckY(line.neck) + 5} 116 ${neckY(line.neck)}`} stroke={colourOf("neck")} strokeWidth="2.4" />
            </g>
          )}
          {onLineChange ? (
            <g aria-hidden="true">
              <Handle x={176} y={legY(line.leg)} colour={colourOf("leg")} {...drag("leg")} />
              <Handle x={200 - armLine.p[0] + 16} y={armLine.p[1] - 2} colour={colourOf("arm")} {...drag("arm")} />
              {scarf ? null : <Handle x={128} y={neckY(line.neck) - 2} colour={colourOf("neck")} {...drag("neck")} />}
            </g>
          ) : null}
        </g>
      ) : null}
    </svg>
  );
}

/** One whole outfit. Without a dress it's their own top and trousers. */
function Clothes({ dress, layer, own }: { dress: Garment | null; layer: Garment | null; own: Garment["covers"] }) {
  const shape = { ...(dress?.covers ?? own), silhouette: dress?.silhouette ?? "column" } as const, colour = dress?.colour ?? "#A9B5AC";
  return (
    <>
      {dress ? null : <g fill="#66736B" stroke="#66736B" strokeWidth="6" strokeLinejoin="round"><path d={TROUSER} /><path d={TROUSER} transform={mirror} /></g>}
      <g strokeLinejoin="round" strokeLinecap="round">
        {shape.arm < 0.04 ? <path d={STRAPS} stroke={colour} strokeWidth="2.4" fill="none" /> : null}
        <path d={dressPath(shape)} fill={colour} />
        {shape.arm >= 0.04
          ? [undefined, mirror].map((t, i) => (
              <g key={i} transform={t} fill={colour}>
                <path d={armPath(0.02, shape.arm, 1.4, 2.8)} />
                <path d={SHOULDER} />
              </g>
            ))
          : null}
        <g fill="none" stroke="#000" strokeOpacity="0.2" strokeWidth="1.1">
          <path d={foldPaths(shape)} />
          {shape.arm >= 0.04 ? <path d="M70.8 122C70.6 114 71.4 107 74 100M129.2 122C129.4 114 128.6 107 126 100" /> : null}
          {shape.silhouette === "wrap" ? <path d={`M99 ${neckY(shape.neck)}C108 130 118 146 122 158M78 158C92 162 108 162 122 158M122 158C112 200 104 260 100 ${legY(shape.leg) + 4}`} /> : <path d="M78 158C92 161 108 161 122 158" />}
        </g>
      </g>
      {layer ? (
        <g fill={layer.colour} stroke="#8B8674" strokeWidth="0.9" strokeLinejoin="round">
          {[undefined, mirror].map((t, i) => (
            <g key={i} transform={t}>
              <path d={armPath(-0.03, layer.covers.arm, 3, 4)} />
              <path d="M84 86C76 87.6 69 89.4 63.4 92.4C62 104 68 116 69 126C70 150 68 172 66 196C74 199 82 199 88 197C89 160 90 118 84 86Z" />
            </g>
          ))}
        </g>
      ) : null}
    </>
  );
}

function LegLine({ y, colour }: { y: number; colour: string }) {
  return (
    <g strokeLinecap="round">
      <line x1="24" x2="176" y1={y} y2={y} stroke="#fff" strokeWidth="5" />
      <line x1="24" x2="176" y1={y} y2={y} stroke={colour} strokeWidth="2.4" />
    </g>
  );
}

function Handle({ x, y, colour, ...handlers }: { x: number; y: number; colour: string } & Record<string, unknown>) {
  return (
    <g {...handlers} style={{ cursor: "grab", touchAction: "none" }}>
      <circle cx={x} cy={y} r="25" fill="transparent" />
      <circle cx={x} cy={y} r="7.5" fill="#fff" stroke={colour} strokeWidth="2.4" />
      <path d={`M${x - 2.6} ${y - 1.5}L${x} ${y - 4}L${x + 2.6} ${y - 1.5}M${x - 2.6} ${y + 1.5}L${x} ${y + 4}L${x + 2.6} ${y + 1.5}`} fill="none" stroke={colour} strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

function HairBack({ style, colour }: { style: string; colour: string }) {
  if (style === "long") return <path d="M100 18C80 18 78 36 79 52C80 74 74 96 78 116C88 122 112 122 122 116C126 96 120 74 121 52C122 36 120 18 100 18Z" fill={colour} />;
  if (style === "curls") return <path d="M100 13C86 11 74 20 74 32C66 38 68 52 72 58C70 68 78 76 86 74C94 79 106 79 114 74C122 76 130 68 128 58C132 52 134 38 126 32C126 20 114 11 100 13Z" fill={colour} />;
  if (style === "bob") return <path d="M100 19C82 19 78 34 79 48C79.6 58 78 66 80 72C90 76 110 76 120 72C122 66 120.4 58 121 48C122 34 118 19 100 19Z" fill={colour} />;
  return <circle cx="100" cy="17" r="9" fill={colour} />;
}

function HairFront({ style, colour }: { style: string; colour: string }) {
  if (style === "curls") return <path d="M84 42C85 32 92 28 100 28C108 28 115 32 116 42C119 32 115 20 100 20C85 20 81 32 84 42Z" fill={colour} />;
  if (style === "bob") return <path d="M83.6 50C83 36 88 31 97 30C106 30 114 34 116.4 50C119 32 114 21 100 21C86 21 81 32 83.6 50Z" fill={colour} />;
  return <path d="M84 47C84 36 92 31 100 27C108 31 116 36 116 47C119 31 113 20.5 100 20.5C87 20.5 81 31 84 47Z" fill={colour} />;
}
