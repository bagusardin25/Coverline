import type { CoverageLine, Garment, LimbPart, Part, Verdict, Verdicts } from "./types";
import { PARTS } from "./verdict";

export const PART_NAME: Record<Part, string> = { arm: "Arms", leg: "Legs", neck: "Neck", hair: "Hair" };

export const STOPS: Record<LimbPart, readonly { at: number; name: string }[]> = {
  arm: [{ at: 0, name: "Shoulder" }, { at: 0.26, name: "Upper arm" }, { at: 0.51, name: "Elbow" }, { at: 0.76, name: "Forearm" }, { at: 1, name: "Wrist" }],
  leg: [{ at: 0.25, name: "Mid-thigh" }, { at: 0.51, name: "Knee" }, { at: 0.75, name: "Mid-calf" }, { at: 1, name: "Ankle" }],
  neck: [{ at: 0, name: "Low neckline" }, { at: 0.35, name: "Scoop" }, { at: 0.62, name: "Collarbone" }, { at: 1, name: "Chin" }],
};

export const RANGE_MIN: Record<LimbPart, number> = { arm: 0, leg: 0.25, neck: 0 };

export function stopName(part: LimbPart, value: number): string {
  return STOPS[part].reduce((a, b) => (Math.abs(b.at - value) < Math.abs(a.at - value) ? b : a)).name;
}

export function describeLine(line: CoverageLine): string {
  const base = `${stopName("arm", line.arm)}, ${stopName("leg", line.leg).toLowerCase()}, ${stopName("neck", line.neck).toLowerCase()}`;
  return line.hair ? `${base}, hair covered` : base;
}

export const VERDICT_NAME: Record<Verdict, string> = {
  covered: "Covered",
  close: "Close call",
  short: "Not covered",
  cant_tell: "Can't tell",
};

export const list = (items: string[]) =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

/** One sentence that says what the check found. */
export function explain(name: string, v: Verdicts): string {
  const by = (k: Verdict) => PARTS.filter((p) => v[p] === k);
  if (by("cant_tell").length) return `We couldn't read the ${list(by("cant_tell").map((p) => PART_NAME[p].toLowerCase()))} in this preview, so we won't guess.`;
  if (by("short").includes("hair")) return `The preview changed ${name === "you" ? "your" : `${name}'s`} headscarf, so it doesn't count.`;
  if (by("short").length) return `Skin shows on the ${list(by("short").map((p) => PART_NAME[p].toLowerCase()))}, where ${name} ${name === "you" ? "want" : "wants"} to be covered.`;
  const whose = name === "you" ? "your" : `${name}'s`;
  if (by("close").length) return `The ${list(by("close").map((p) => PART_NAME[p].toLowerCase()))} ${by("close").length === 1 && by("close")[0] === "neck" ? "is" : "are"} too close to ${whose} line to be sure from a preview.`;
  return `Nothing shows past ${whose} line.`;
}

export const outfitName = (dress: Garment, layer: Garment | null) => (layer ? `${dress.name} + ${layer.name}` : dress.name);
/** The cuts of one cloth share their first name: Sena Midi and Sena Long are both Sena. */
export const clothName = (family: string) => family.charAt(0).toUpperCase() + family.slice(1);
export const money = (n: number) => `$${n}`;
