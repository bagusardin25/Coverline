import type { Note } from "@/lib/proof";
import type { CoverageLine, Measurement, ModelId, NextStep, RenderStatus, Size, Verdicts } from "@/lib/types";

export interface PartyRec {
  id: string; tokenHash: string; title: string; garmentId: string; createdAt: number;
  /** Try-ons this group has used. Kept here, not on people, so leaving and joining again doesn't reset it. */
  tryons: number;
}

export interface MemberRec {
  id: string; partyId: string; secretHash: string; name: string; size: Size; model: ModelId; line: CoverageLine;
  sharePreview: boolean; shareFit: boolean; /** null when they borrowed one of our models, so there was nothing to agree to. */
  consentAt: number | null; consentVersion: string; createdAt: number;
  /** The photo itself is never stored here, only its hash and Clothsy's 24-hour id. */
  photo: { hash: string; imageId: string; expiresAt: number } | null;
}

export interface RenderRec {
  id: string; memberId: string; step: number; garmentId: string; layerId: string | null; parentId: string | null;
  key: string; status: RenderStatus; clothsyId: string | null; attempts: number;
  createdAt: number; startedAt: number | null; polledAt: number; finishedAt: number | null;
  /** When the owner's phone last asked about this try-on. */
  seenAt: number;
  resultUrl: string | null; message: string | null;
  /** How long Clothsy took. null when nobody was watching it finish, or when it was made earlier for someone else. */
  ms: number | null;
}

export interface CheckRec { renderId: string; memberId: string; step: number; verdicts: Verdicts; next: NextStep; reading: Measurement | null }
export interface Image { bytes: Uint8Array; type: string }

/** Storage the fitting service needs. Memory for now, Postgres in stage 2. */
export interface Store {
  addParty(p: PartyRec): Promise<void>;
  partyByToken(tokenHash: string): Promise<PartyRec | null>;
  party(id: string): Promise<PartyRec | null>;
  /** Removes parties made before `before`, with everything in them. */
  expireParties(before: number): Promise<void>;
  members(partyId: string): Promise<MemberRec[]>;
  member(id: string): Promise<MemberRec | null>;
  addMember(m: MemberRec): Promise<void>;
  /** Changes one person. Does nothing once they've deleted themselves, so a late write can't bring them back. */
  updateMember(id: string, change: Partial<Pick<MemberRec, "photo" | "sharePreview" | "shareFit" | "line">>): Promise<void>;
  /** Removes the member with every render, check and image. */
  removeMember(id: string): Promise<void>;
  render(id: string): Promise<RenderRec | null>;
  rendersOf(memberId: string): Promise<RenderRec[]>;
  /** Renders waiting for a start whose owner asked since `seenSince`, oldest first, across all parties. */
  queue(seenSince: number): Promise<RenderRec[]>;
  /** Adds a try-on, or gives back the one this person already has under the same key. */
  addRender(r: RenderRec): Promise<RenderRec>;
  /** Writes about a try-on are dropped once its owner is gone. The same goes for checks and images. */
  putRender(r: RenderRec): Promise<void>;
  checksOf(memberId: string): Promise<CheckRec[]>;
  putCheck(c: CheckRec): Promise<void>;
  clearChecks(memberId: string): Promise<void>;
  image(renderId: string): Promise<Image | null>;
  putImage(renderId: string, image: Image): Promise<void>;
  /** Atomically reserves a render for one request, so two phones never work on the same one. */
  claim(renderId: string, until: number, now: number): Promise<boolean>;
  release(renderId: string): Promise<void>;
  /** Atomically records one call under `bucket` if fewer than `limit` happened in the window. */
  takeSlot(bucket: string, limit: number, windowMs: number, now: number): Promise<boolean>;
  /** Atomically takes one of the party's try-ons. False when none are left. */
  takeTryon(partyId: string, limit: number): Promise<boolean>;
  returnTryon(partyId: string): Promise<void>;
  /** Keeps the first note under an id, so one try-on shared by two people counts once. */
  addNote(n: Note): Promise<void>;
  /** Keeps the latest note under an id. */
  putNote(n: Note): Promise<void>;
  /** What the person said about an answer. Does nothing when there's no such answer. */
  rateNote(id: string, right: boolean): Promise<void>;
  notes(): Promise<Note[]>;
}

const copy = <T>(v: T): T => structuredClone(v);
const byAge = <T extends { createdAt: number }>(a: T, b: T) => a.createdAt - b.createdAt;

export class MemoryStore implements Store {
  private parties = new Map<string, PartyRec>();
  private people = new Map<string, MemberRec>();
  private jobs = new Map<string, RenderRec>();
  private checks = new Map<string, CheckRec>();
  private images = new Map<string, Image>();
  private claims = new Map<string, number>();
  private calls = new Map<string, number[]>();

  async addParty(p: PartyRec) { this.parties.set(p.id, copy(p)); }
  async partyByToken(h: string) { return copy([...this.parties.values()].find((p) => p.tokenHash === h) ?? null); }
  async party(id: string) { return copy(this.parties.get(id) ?? null); }
  async expireParties(before: number) {
    for (const p of [...this.parties.values()]) if (p.createdAt < before) {
      for (const m of await this.members(p.id)) await this.removeMember(m.id);
      this.parties.delete(p.id);
    }
  }
  async members(partyId: string) { return copy([...this.people.values()].filter((m) => m.partyId === partyId).sort(byAge)); }
  async member(id: string) { return copy(this.people.get(id) ?? null); }
  async addMember(m: MemberRec) { this.people.set(m.id, copy(m)); }
  async updateMember(id: string, change: Partial<MemberRec>) { const m = this.people.get(id); if (m) this.people.set(id, { ...m, ...copy(change) }); }
  async removeMember(id: string) {
    this.people.delete(id);
    for (const r of [...this.jobs.values()]) if (r.memberId === id) { this.jobs.delete(r.id); this.checks.delete(r.id); this.images.delete(r.id); }
  }
  async render(id: string) { return copy(this.jobs.get(id) ?? null); }
  async rendersOf(memberId: string) { return copy([...this.jobs.values()].filter((r) => r.memberId === memberId).sort(byAge)); }
  async queue(seenSince: number) { return copy([...this.jobs.values()].filter((r) => r.status === "queued" && r.seenAt >= seenSince).sort(byAge)); }
  async addRender(r: RenderRec) {
    const same = [...this.jobs.values()].find((x) => x.memberId === r.memberId && x.key === r.key);
    if (!same) await this.putRender(r);
    return copy(same ?? r);
  }
  async putRender(r: RenderRec) { if (this.people.has(r.memberId)) this.jobs.set(r.id, copy(r)); }
  async checksOf(memberId: string) { return copy([...this.checks.values()].filter((c) => c.memberId === memberId).sort((a, b) => a.step - b.step)); }
  async putCheck(c: CheckRec) { if (this.jobs.has(c.renderId)) this.checks.set(c.renderId, copy(c)); }
  async clearChecks(memberId: string) { for (const c of [...this.checks.values()]) if (c.memberId === memberId) this.checks.delete(c.renderId); }
  async image(id: string) { return this.images.get(id) ?? null; }
  async putImage(id: string, image: Image) { if (this.jobs.has(id)) this.images.set(id, image); }
  async claim(id: string, until: number, now: number) {
    if ((this.claims.get(id) ?? 0) > now) return false;
    this.claims.set(id, until);
    return true;
  }
  async release(id: string) { this.claims.delete(id); }
  async takeSlot(bucket: string, limit: number, windowMs: number, now: number) {
    const recent = (this.calls.get(bucket) ?? []).filter((t) => t > now - windowMs), ok = recent.length < limit;
    if (ok) recent.push(now);
    this.calls.set(bucket, recent);
    return ok;
  }
  async takeTryon(partyId: string, limit: number) {
    const p = this.parties.get(partyId);
    if (!p || p.tryons >= limit) return false;
    p.tryons++;
    return true;
  }
  private kept = new Map<string, Note>();
  async addNote(n: Note) { if (!this.kept.has(n.id)) this.kept.set(n.id, copy(n)); }
  async putNote(n: Note) { this.kept.set(n.id, copy(n)); }
  async rateNote(id: string, right: boolean) { const n = this.kept.get(id); if (n?.kind === "answer") n.data.right = right; }
  async notes() { return copy([...this.kept.values()]); }
  async returnTryon(partyId: string) { const p = this.parties.get(partyId); if (p && p.tryons > 0) p.tryons--; }
}
