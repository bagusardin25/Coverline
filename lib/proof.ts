import type { Guess, Verdict } from "./types";

/**
 * What we keep to know how well this works. No names, photos, lines or links to a person: the id is a fingerprint
 * that nobody can turn back into a try-on once that try-on is deleted.
 */
export type Note =
  | { id: string; kind: "render"; at: number; data: { ok: boolean; /** null when nobody was watching, so we can't time it. */ ms: number | null } }
  | { id: string; kind: "answer"; at: number; data: { overall: Verdict; /** What we'd said about this outfit before it was tried on. */ guess: Guess | null; step: number; end: boolean; /** Whether the person in it says the answer is right. */ right: boolean | null; /** True when it was a photo of them, not a borrowed model. */ own?: boolean } };

/** New try-ons from before the site kept its own times. Each one ran from the start, or the click, to the finished picture. */
export const FIRST_RUNS = [
  { what: "A dress on someone with a headscarf", ms: 42_800 },
  { what: "A jacket over that result", ms: 19_200 },
  { what: "The same dress on someone else", ms: 22_100 },
  { what: "The first one on this site", ms: 23_100 },
] as const;
/** One more try-on failed before it started. Clothsy AI took no credit for it. */
export const FIRST_FAILED = 1;

export interface Proof {
  done: number; failed: number;
  timed: number; medianMs: number | null; slowestMs: number | null;
  people: number; perPerson: number | null; covered: number;
  asked: number; right: number;
  predicted: number; predictedRight: number;
  answers: number; cantTell: number;
}

export function proofOf(notes: Note[]): Proof {
  const renders = notes.flatMap((n) => (n.kind === "render" ? [n.data] : [])), answers = notes.flatMap((n) => (n.kind === "answer" ? [n.data] : []));
  const times = [...FIRST_RUNS.map((r) => r.ms), ...renders.flatMap((r) => (r.ok && r.ms !== null ? [r.ms] : []))].sort((a, b) => a - b), mid = times.length / 2;
  const ends = answers.filter((a) => a.end), asked = answers.filter((a) => a.own && a.right !== null), predicted = answers.filter((a) => a.guess === "likely");
  return {
    done: FIRST_RUNS.length + renders.filter((r) => r.ok).length, failed: FIRST_FAILED + renders.filter((r) => !r.ok).length,
    timed: times.length, medianMs: Number.isInteger(mid) ? (times[mid - 1]! + times[mid]!) / 2 : times[Math.floor(mid)]!, slowestMs: times.at(-1)!,
    people: ends.length, perPerson: ends.length ? ends.reduce((n, a) => n + a.step + 1, 0) / ends.length : null, covered: ends.filter((a) => a.overall === "covered").length,
    asked: asked.length, right: asked.filter((a) => a.right).length,
    predicted: predicted.length, predictedRight: predicted.filter((a) => a.overall === "covered").length,
    answers: answers.length, cantTell: answers.filter((a) => a.overall === "cant_tell").length,
  };
}

export const seconds = (ms: number) => `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} seconds`;
