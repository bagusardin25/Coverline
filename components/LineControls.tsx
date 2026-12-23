"use client";

import { useId } from "react";
import { PART_NAME, RANGE_MIN, stopName } from "@/lib/parts";
import type { CoverageLine, LimbPart, Verdicts } from "@/lib/types";

const TRACK = { covered: "var(--color-covered)", close: "var(--color-close)", short: "var(--color-short)", cant_tell: "var(--color-unknown)" } as const;

/** Slider twin of the lines on the figure, for keyboards, screen readers and small screens. */
export function LineControls({ line, parts = ["arm", "leg", "neck"], verdicts, onChange, owner }: {
  line: CoverageLine;
  parts?: LimbPart[];
  verdicts?: Verdicts | null;
  onChange: (part: LimbPart, value: number) => void;
  owner?: string;
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      {parts.map((p) => (
        <div key={p}>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor={`${id}${p}`} className="font-semibold">{PART_NAME[p]}<span className="sr-only">{owner ? `, ${owner}'s line` : ", covered to"}</span></label>
            <span className="text-ink-soft">to the {stopName(p, line[p]).toLowerCase()}</span>
          </div>
          <input
            id={`${id}${p}`} type="range" className="range" min={RANGE_MIN[p]} max={1} step={0.01} value={line[p]}
            aria-valuetext={`Covered to the ${stopName(p, line[p]).toLowerCase()}`}
            style={verdicts ? ({ "--track": TRACK[verdicts[p]] } as React.CSSProperties) : undefined}
            onChange={(e) => onChange(p, Number(e.target.value))}
          />
        </div>
      ))}
    </div>
  );
}
