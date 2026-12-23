import { mockApi } from "@/mocks/api";
import { httpApi } from "./http-api";
import type { CoverageLine, Garment, Measurement, Member, ModelId, NextStep, PublicParty, Render, Size, Verdicts } from "./types";

export interface NewMember {
  name: string;
  size: Size;
  line: CoverageLine;
  sharePreview: boolean;
  /** True when they add a photo of themselves. That needs their consent. A borrowed model doesn't. */
  ownPhoto: boolean;
  consent: boolean;
  model: ModelId;
}

/** What the group may see. Leaving one out keeps it as it was. */
export interface Sharing { sharePreview?: boolean; shareFit?: boolean }
/** Things about yourself you can change later. A new line clears your old answers, because they no longer hold. */
export type Change = Sharing & { line?: CoverageLine };

/** Matches PRD §8 one to one. */
export interface CoverlineApi {
  getCatalog(): Promise<Garment[]>;
  createParty(input: { garmentId: string; title: string }): Promise<{ token: string; organizerPath: string; memberPath: string }>;
  getParty(token: string): Promise<PublicParty>;
  addMember(token: string, input: NewMember): Promise<Member>;
  /** Your own answers and try-ons, for when you come back. */
  getMember(memberId: string): Promise<Member>;
  uploadPhoto(memberId: string, photo: File | null): Promise<void>;
  startRender(memberId: string, input: { garmentId: string; parentRenderId?: string }): Promise<Render>;
  getRender(id: string): Promise<Render>;
  /** The finished picture, for its owner. null when the preview is only drawn. */
  getImage(render: Render): Promise<Blob | null>;
  saveCheck(renderId: string, m: Measurement): Promise<{ verdicts: Verdicts; next: NextStep }>;
  update(memberId: string, change: Change): Promise<void>;
  /** Tells us whether the answer about this try-on is right. */
  rate(renderId: string, right: boolean): Promise<void>;
  deleteMember(memberId: string): Promise<void>;
}

/** This build can make real try-ons. Visitors without a code still get simulated parties, and so does the demo. */
export const LIVE_BUILD = process.env.NEXT_PUBLIC_USE_MOCK === "false";

/** Parties on the server have long links. The ones kept in a browser have short ones. */
export const isLive = (token: string) => LIVE_BUILD && token.length > 12;

export const apiFor = (token: string): CoverlineApi => (isLive(token) ? httpApi : mockApi);
export const newPartyApi = (live: boolean): CoverlineApi => (live ? httpApi : mockApi);
