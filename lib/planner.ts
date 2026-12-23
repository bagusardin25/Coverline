import { list, PART_NAME } from "./parts";
import { lineFor, onThisPerson, type Worn } from "./predict";
import type { CoverageLine, Garment, NextStep, Verdicts } from "./types";
import { COVERED_SLACK, failing, overall } from "./verdict";

export const MAX_FIXES = 2;

const reaches = (covers: number, line: number) => covers >= line - COVERED_SLACK;

/**
 * Picks the next render from what the last one showed. Swapping to a longer cut
 * of the same dress comes first, because the group still matches.
 */
export function planNext(input: {
  catalog: Garment[];
  garmentId: string;
  layerId: string | null;
  line: CoverageLine;
  verdicts: Verdicts;
  fixes: number;
  /** Everything they've tried on so far. With it, the next pick goes by their body instead of the store's figures. */
  worn?: Worn[];
}): NextStep {
  const { garmentId, layerId, verdicts, fixes } = input, line = lineFor(input.line, input.worn ?? []), catalog = input.worn ? onThisPerson(input.catalog, input.worn).catalog : input.catalog;
  if (overall(verdicts) === "covered") return { action: "done", reason: "Nothing shows past the line." };

  const parts = failing(verdicts);
  if (parts.includes("hair"))
    return { action: "stop", reason: "The preview changed the hair or headscarf, so it can't be trusted." };
  if (parts.some((p) => verdicts[p] === "cant_tell"))
    return { action: "stop", reason: "Part of the photo couldn't be read. A clearer photo may help." };
  if (fixes >= MAX_FIXES) return { action: "stop", reason: "Two fixes tried and it still falls short." };

  const current = catalog.find((g) => g.id === garmentId);
  if (!current) return { action: "stop", reason: "This dress is no longer in the store." };

  const excess = (g: Garment) =>
    Math.max(0, g.covers.arm - line.arm) + Math.max(0, g.covers.leg - line.leg) + Math.max(0, g.covers.neck - line.neck);

  const swap = catalog
    .filter((g) => g.kind === "dress" && g.family === current.family && g.id !== current.id)
    .filter((g) => parts.every((p) => p === "hair" || reaches(g.covers[p], line[p])))
    .filter((g) => (["arm", "leg", "neck"] as const).every((p) => parts.includes(p) || reaches(g.covers[p], line[p]) || g.covers[p] >= current.covers[p]))
    .sort((a, b) => excess(a) - excess(b))[0];
  if (swap) return { action: "swap", garmentId: swap.id, reason: `${swap.name}: same cloth, longer cut.` };

  if (!layerId && parts.length === 1 && parts[0] === "arm") {
    const layer = catalog.find((g) => g.kind === "layer" && reaches(g.covers.arm, line.arm));
    if (layer) return { action: "layer", garmentId, layerId: layer.id, reason: `${layer.name} over the same dress.` };
  }
  // Says which part it is, because that's what they can change.
  const never = parts.filter((p) => p !== "hair" && !catalog.some((g) => g.kind === "dress" && g.family === current.family && reaches(g.covers[p], line[p])));
  return { action: "stop", reason: `Nothing in this cloth covers your ${list((never.length ? never : parts).map((p) => PART_NAME[p].toLowerCase()))} that far.` };
}
