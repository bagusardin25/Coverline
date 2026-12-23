import type { CoverageLine, Measurement, Part, Verdict, Verdicts } from "./types";

/**
 * Provisional margins, as a fraction of the limb. To be re-tuned on labelled
 * Clothsy renders in P7; until then "close" is deliberately wide.
 */
export const COVERED_SLACK = 0.02;
export const CLOSE_SLACK = 0.08;

export const PARTS: readonly Part[] = ["arm", "leg", "neck", "hair"];

export function limbVerdict(coveredTo: number | null, line: number): Verdict {
  if (coveredTo === null) return "cant_tell";
  // Rounded, or a dress that ends exactly 2% short would miss the limit by a computer's rounding error.
  const gap = Math.round((line - coveredTo) * 1e6) / 1e6;
  if (gap <= COVERED_SLACK) return "covered";
  if (gap <= CLOSE_SLACK) return "close";
  return "short";
}

/** Above a headscarf's lower edge the neck is covered already, so the dress only has to reach that far. */
export const neckLine = (line: CoverageLine, scarfFrom: number | null | undefined) => Math.min(line.neck, scarfFrom ?? 1);

export function judge(m: Measurement, line: CoverageLine): Verdicts {
  return {
    arm: limbVerdict(m.arm, line.arm),
    leg: limbVerdict(m.leg, line.leg),
    neck: limbVerdict(m.neck, neckLine(line, m.scarfFrom)),
    hair: !line.hair
      ? "covered"
      : m.hairVisible === null
        ? "cant_tell"
        : m.hairVisible
          ? "short"
          : "covered",
  };
}

const SEVERITY: Record<Verdict, number> = { covered: 0, close: 1, cant_tell: 2, short: 3 };

export function overall(v: Verdicts): Verdict {
  return PARTS.map((p) => v[p]).reduce((a, b) => (SEVERITY[b] > SEVERITY[a] ? b : a));
}

export function failing(v: Verdicts): Part[] {
  return PARTS.filter((p) => v[p] !== "covered");
}
