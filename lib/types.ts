/** Shared by the mock layer, the UI and the API routes. Mirrors PRD §7–8. */

export type Part = "arm" | "leg" | "neck" | "hair";
export type LimbPart = Exclude<Part, "hair">;

/**
 * Where a person wants to be covered to.
 * arm: 0 shoulder → 1 wrist. leg: 0 hip → 1 ankle. neck: 0 low neckline → 1 chin.
 */
export interface CoverageLine {
  arm: number;
  leg: number;
  neck: number;
  hair: boolean;
}

export type Verdict = "covered" | "close" | "short" | "cant_tell";
export type Verdicts = Record<Part, Verdict>;

/** What the check read off a render. null means it could not be read. */
export interface Measurement {
  arm: number | null;
  leg: number | null;
  neck: number | null;
  hairVisible: boolean | null;
  /** Where something of their own, like a headscarf, covers the neck again above the skin. Empty when nothing does. */
  scarfFrom?: number | null;
}

export type Silhouette = "aline" | "column" | "wrap";

export interface Garment {
  id: string;
  family: string;
  /** Sent to Clothsy as `title` (max 120 characters). */
  title: string;
  name: string;
  kind: "dress" | "layer";
  colour: string;
  colourName: string;
  silhouette: Silhouette;
  covers: { arm: number; leg: number; neck: number };
  price: number;
  /** Product photo under /public, needed for a live try-on. */
  photo?: string;
}

export type ModelId = "aisyah" | "maya" | "priya" | "hannah";
export type Size = "XS" | "S" | "M" | "L" | "XL" | "XXL";

export type RenderStatus = "queued" | "rendering" | "success" | "failed";
/** live: Clothsy call. recorded: stored Clothsy result. simulated: drawn figure. */
export type RenderSource = "live" | "recorded" | "simulated";

export interface Render {
  id: string;
  memberId: string;
  step: number;
  garmentId: string;
  layerId: string | null;
  status: RenderStatus;
  source: RenderSource;
  imageUrl: string | null;
  latencyMs: number | null;
  queuePosition: number | null;
  message: string | null;
}

export type NextStep =
  | { action: "done" | "stop"; reason: string }
  | { action: "swap"; garmentId: string; reason: string }
  | { action: "layer"; garmentId: string; layerId: string; reason: string };

export interface FittingStep {
  render: Render;
  verdicts: Verdicts;
  next: NextStep;
  /** null for try-ons checked before we kept this. */
  reading: Measurement | null;
}

/** yes: tried on and covered. The rest are worked out from another try-on. */
export type Guess = "yes" | "likely" | "maybe" | "no";

/** How the best cut of one cloth would do on someone. The cut is null when they keep it private. */
export interface Fit { family: string; garmentId: string | null; layerId: string | null; guess: Guess }

export interface Member {
  id: string;
  name: string;
  size: Size;
  model: ModelId;
  line: CoverageLine;
  sharePreview: boolean;
  /** Lets the group see which cloths would suit them, while the preview stays private. */
  shareFit: boolean;
  /** False when they borrowed one of our models, so no picture of them was ever used. */
  ownPhoto: boolean;
  steps: FittingStep[];
}

export interface Party {
  token: string;
  title: string;
  garmentId: string;
  isDemo: boolean;
  members: Member[];
}

/** What the group may see of one try-on. `verdicts` and `imageUrl` are null when the owner keeps it private. */
export interface PublicStep {
  garmentId: string;
  layerId: string | null;
  source: RenderSource;
  overall: Verdict;
  verdicts: Verdicts | null;
  imageUrl: string | null;
}

export interface PublicMember {
  id: string;
  name: string;
  size: Size;
  model: ModelId;
  sharePreview: boolean;
  /** null when the owner keeps it private. */
  line: CoverageLine | null;
  steps: PublicStep[];
  /** null when they haven't finished a try-on, or don't want to be counted. */
  fits: Fit[] | null;
}

export interface PublicParty extends Omit<Party, "members"> {
  members: PublicMember[];
}

export type ApiErrorCode =
  | "NOT_FOUND"
  | "CONSENT_REQUIRED"
  | "PERSON_PHOTO_REJECTED"
  | "INSUFFICIENT_CREDITS"
  | "RATE_LIMITED"
  | "PHOTO_EXPIRED"
  | "PARTY_FULL"
  | "ACCESS_CODE"
  | "LIVE_OFF"
  | "BAD_REQUEST"
  | "FAILED";
