import type { CoverageLine, Fit, FittingStep, Garment, Guess, LimbPart, Measurement, PublicMember, Verdict, Verdicts } from "./types";
import { limbVerdict, neckLine, overall } from "./verdict";

const LIMBS = ["arm", "leg", "neck"] as const satisfies LimbPart[];
/** From here on, a limb counts as covered all the way. */
const FULL = 0.98;
/** A reading this far from the store's own figure says more about the picture than about the dress. */
const ODD = 0.3;

/** An outfit someone has tried on, and how far it covered them. */
export interface Worn { garmentId: string; layerId: string | null; reading: Measurement | null }

interface Curve { at: (covers: number) => number; sure: boolean }

/**
 * Turns the store's figure for a garment into what it covers on this person. Bodies differ in the middle of a limb:
 * on one real try-on, a sleeve listed at 34% of the arm came out at 30%, and a hem listed at 68% of the leg at 75%.
 * The ends don't move. A full-length sleeve reaches the wrist on anyone, unless a try-on showed that it didn't.
 */
function curve(seen: { covers: number; read: number }[]): Curve {
  const partly = seen.filter((s) => s.covers < 0.9);
  // A headscarf over a low neckline, or a sleeve underneath: their own clothes cover it, whatever the dress does.
  if (partly.length > 0 && partly.every((s) => s.read >= FULL)) return { at: () => 1, sure: true };

  const reads = new Map<number, number[]>();
  for (const s of seen) reads.set(s.covers, [...(reads.get(s.covers) ?? []), s.read]);
  const points = [...reads].map(([x, all]) => ({ x, y: all.reduce((a, b) => a + b, 0) / all.length })).sort((a, b) => a.x - b.x);
  if (!points.length || points[0]!.x > 0) points.unshift({ x: 0, y: 0 });
  if (points.at(-1)!.x < 1) points.push({ x: 1, y: 1 });
  // A longer cut never covers less than a shorter one.
  for (let i = 1; i < points.length; i++) points[i]!.y = Math.max(points[i]!.y, points[i - 1]!.y);

  return {
    at: (x) => {
      const i = Math.max(1, points.findIndex((p) => p.x >= x)), a = points[i - 1]!, b = points[i]!;
      return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
    },
    sure: seen.length > 0 && seen.every((s) => Math.abs(s.read - s.covers) <= ODD),
  };
}

/** Their line, lowered to where their own headscarf takes over. The highest edge seen counts, so a slipped scarf isn't trusted too far. */
export function lineFor(line: CoverageLine, worn: Worn[]): CoverageLine {
  const edges = worn.flatMap((w) => w.reading?.scarfFrom ?? []);
  return edges.length ? { ...line, neck: neckLine(line, Math.max(...edges)) } : line;
}

/** The store as it would look on this person, going by what they've tried on. */
export function onThisPerson(catalog: Garment[], worn: Worn[]): { catalog: Garment[]; sure: Record<LimbPart, boolean> } {
  const find = (id: string | null) => catalog.find((g) => g.id === id);
  const curves = Object.fromEntries(LIMBS.map((p) => [p, curve(worn.flatMap((w) => {
    const dress = find(w.garmentId), read = w.reading?.[p];
    return !dress || read === null || read === undefined ? [] : [{ covers: Math.max(dress.covers[p], find(w.layerId)?.covers[p] ?? 0), read }];
  }))])) as Record<LimbPart, Curve>;
  return {
    catalog: catalog.map((g) => ({ ...g, covers: { arm: curves.arm.at(g.covers.arm), leg: curves.leg.at(g.covers.leg), neck: curves.neck.at(g.covers.neck) } })),
    sure: { arm: curves.arm.sure, leg: curves.leg.sure, neck: curves.neck.sure },
  };
}

const RANK: Record<Guess, number> = { yes: 0, likely: 1, maybe: 2, no: 3 };
export const works = (g: Guess) => RANK[g] <= RANK.likely;
const TRIED: Record<Verdict, Guess> = { covered: "yes", close: "maybe", cant_tell: "maybe", short: "no" };

type Option = Fit & { garmentId: string; extra: number };
const better = (a: Option, b: Option) => RANK[a.guess] - RANK[b.guess] || Number(!!a.layerId) - Number(!!b.layerId) || a.extra - b.extra;

/**
 * Works out every dress in the store from the try-ons someone already has, without making a new one. Best first.
 * null when there's nothing to go on, for example when the preview changed their headscarf.
 */
export function outfitsFor(catalog: Garment[], steps: FittingStep[], line: CoverageLine): Option[] | null {
  const fit = fitter(catalog, steps, line);
  if (!fit) return null;
  const layers = catalog.filter((g) => g.kind === "layer");
  return catalog.filter((g) => g.kind === "dress").map((d) => [fit(d.id, null), ...layers.map((l) => fit(d.id, l.id))].sort(better)[0]!).sort(better);
}

/** Answers for one outfit at a time. null when there's nothing to go on. */
export function fitter(catalog: Garment[], steps: FittingStep[], asked: CoverageLine): ((dressId: string, layerId: string | null) => Option) | null {
  const good = steps.filter((s) => s.reading && s.verdicts.hair !== "short" && LIMBS.some((p) => s.reading![p] !== null));
  if (!good.length) return null;
  const worn = good.map((s) => ({ garmentId: s.render.garmentId, layerId: s.render.layerId, reading: s.reading! }));
  const { catalog: theirs, sure } = onThisPerson(catalog, worn), line = lineFor(asked, worn);
  const hairSure = !line.hair || good.some((s) => s.verdicts.hair === "covered");

  return (dressId, layerId) => {
    const dress = theirs.find((g) => g.id === dressId)!, layer = theirs.find((g) => g.id === layerId) ?? null;
    const covers = { ...dress.covers, arm: Math.max(dress.covers.arm, layer?.covers.arm ?? 0) };
    const tried = steps.findLast((s) => s.render.garmentId === dress.id && s.render.layerId === (layer?.id ?? null));
    const v: Verdicts = { arm: limbVerdict(covers.arm, line.arm), leg: limbVerdict(covers.leg, line.leg), neck: limbVerdict(covers.neck, line.neck), hair: "covered" };
    const answer = overall(v), certain = hairSure && LIMBS.every((p) => sure[p]);
    return {
      family: dress.family, garmentId: dress.id, layerId: layer?.id ?? null, extra: LIMBS.reduce((n, p) => n + Math.max(0, covers[p] - line[p]), 0),
      guess: tried ? TRIED[overall(tried.verdicts)] : answer === "covered" ? (certain ? "likely" : "maybe") : answer === "close" ? "maybe" : "no",
    };
  };
}

/** The best cut of each cloth for one person. */
export function bestCuts(catalog: Garment[], steps: FittingStep[], line: CoverageLine): Fit[] | null {
  const all = outfitsFor(catalog, steps, line);
  return all && [...new Set(catalog.filter((g) => g.kind === "dress").map((g) => g.family))].map((family) => {
    const { garmentId, layerId, guess } = all.find((o) => o.family === family)!;
    return { family, garmentId, layerId, guess };
  });
}

export interface Cloth { family: string; people: { member: PublicMember; fit: Fit }[]; works: number }

/** Every cloth, the one that suits the most people first. Only counts people who let the group see this. */
export function rankCloths(members: PublicMember[]): Cloth[] {
  const counted = members.filter((m) => m.fits), count = (c: Cloth, g: Guess) => c.people.filter((p) => p.fit.guess === g).length;
  return (counted[0]?.fits ?? []).map(({ family }) => {
    const people = counted.flatMap((member) => { const fit = member.fits!.find((f) => f.family === family); return fit ? [{ member, fit }] : []; });
    return { family, people, works: people.filter((p) => works(p.fit.guess)).length };
  }).sort((a, b) => b.works - a.works || count(b, "yes") - count(a, "yes") || count(b, "maybe") - count(a, "maybe"));
}
