import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import {
  AuthenticationError, type Clothsy, ClothsyError, ConnectionError, InsufficientCreditsError, RateLimitError, ServerError, friendlyMessage,
} from "clothsy-ai";
import { ApiError } from "@/lib/errors";
import { planNext } from "@/lib/planner";
import { toPublicParty } from "@/lib/public";
import type { Change } from "@/lib/api";
import { fitter } from "@/lib/predict";
import { type Proof, proofOf } from "@/lib/proof";
import type { CoverageLine, Garment, Measurement, Member, ModelId, NextStep, PublicParty, Render, Size, Verdicts } from "@/lib/types";
import { judge, overall } from "@/lib/verdict";
import type { Image, MemberRec, PartyRec, RenderRec, Store } from "./store";

/** Bump when the request we send changes, so old idempotency keys stop matching. */
const PIPELINE = "1";
export const CONSENT_VERSION = "2026-12-23.2";
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** What the privacy page promises. */
export const KEEP_FOR = 14 * 24 * HOUR;

/** Kept just under Clothsy's documented per-minute limits (12 starts, 60 polls on the stricter page, 30 uploads). */
export const LIMITS = { start: 11, poll: 50, upload: 27 } as const;
const POLL_EVERY = 2_500;
/** Clothsy's queue can take a quarter of an hour on a busy evening, and the credit is spent either way. So we wait. */
const GIVE_UP_AFTER = 40 * MINUTE;
/** We only trust a time when someone saw the try-on unfinished this shortly before it was done. */
const WATCHED = 6_000;
/** Finished at our very first look, this soon after asking, means Clothsy already had it. On the live site that look comes 6 to 8 seconds in. A new one is still running then. */
const AT_ONCE = 12_000;
const MAX_START_ATTEMPTS = 4;
/** Someone who closed the page gives up their turn until they come back. Hidden tabs still ask about once a minute. */
const AWAY_AFTER = 2 * MINUTE;
const MAX_TRYONS_PER_PERSON = 8;
/** What one invite link can use, however often people leave and join again. */
export const PARTY_LIMITS = { people: 8, tryons: 20 } as const;
/** Per network address and hour. A whole family can join from one Wi-Fi. */
export const VISITOR_LIMITS = { parties: 10, joins: 40 } as const;
/** Uploaded ids and result URLs last 24 hours. Stop trusting them an hour early. */
const REUSE_FOR = 23 * HOUR;
/**
 * Two people with the very same photo and outfit, like two judges borrowing one model, share a try-on and its credit.
 * The key changes every 20 hours, so nobody is handed one whose picture has expired at Clothsy.
 */
const SHARED_FOR = 20 * HOUR;

const sha = (v: string | Uint8Array) => createHash("sha256").update(v).digest("hex");
const newToken = () => randomBytes(18).toString("base64url");
const newId = () => randomBytes(9).toString("base64url");

export interface FittingDeps {
  store: Store;
  clothsy: Clothsy;
  catalog: Garment[];
  loadGarmentPhoto: (g: Garment) => Promise<Image>;
  fetch?: typeof fetch;
  now?: () => number;
  /** Fingerprints of the model photos anyone may borrow. Any other photo needs its owner's consent. */
  borrowed?: () => Promise<string[]>;
  /** Credits held back so a public link can't empty the account. */
  creditReserve?: number;
}

export interface JoinInput { name: string; size: Size; line: CoverageLine; model: ModelId; sharePreview: boolean; ownPhoto: boolean; consent: boolean }

export class FittingService {
  private readonly now: () => number;
  private readonly http: typeof fetch;
  private readonly reserve: number;
  private garmentIds = new Map<string, Promise<{ imageId: string; expiresAt: number }>>();
  private credits: { left: number; at: number } | null = null;

  constructor(private readonly d: FittingDeps) {
    this.now = d.now ?? Date.now;
    this.http = d.fetch ?? fetch;
    this.reserve = d.creditReserve ?? 0;
  }

  // ---- parties and people ----

  /** Counts one visit of this kind from an address, and refuses it past the hourly limit. */
  async allow(what: keyof typeof VISITOR_LIMITS, visitor: string) {
    if (!(await this.d.store.takeSlot(`${what}:${sha(visitor)}`, VISITOR_LIMITS[what], HOUR, this.now()))) throw new ApiError("RATE_LIMITED", "That's a lot in one hour. Please try again later.");
  }

  async createParty(input: { garmentId: string; title: string }): Promise<{ token: string }> {
    if (this.garment(input.garmentId).kind !== "dress") throw new ApiError("BAD_REQUEST", "Pick a dress to start with.");
    const token = newToken();
    await this.d.store.addParty({ id: newId(), tokenHash: sha(token), title: input.title, garmentId: input.garmentId, createdAt: this.now(), tryons: 0 });
    return { token };
  }

  /** Runs once a day. Keeps the promise on the privacy page. */
  async cleanUp() { await this.d.store.expireParties(this.now() - KEEP_FOR); }

  async getParty(token: string): Promise<PublicParty> {
    const party = await this.partyFor(token);
    const people = await this.d.store.members(party.id);
    const members = await Promise.all(people.map((m) => this.fullMember(m, (r) => `/api/renders/${r.id}/image?t=${encodeURIComponent(token)}`)));
    return toPublicParty({ token, title: party.title, garmentId: party.garmentId, isDemo: false, members }, this.d.catalog);
  }

  async join(token: string, input: JoinInput): Promise<{ member: Member; secret: string }> {
    if (input.ownPhoto && !input.consent) throw new ApiError("CONSENT_REQUIRED", "Consent is needed before a photo can be used.");
    const party = await this.partyFor(token);
    if ((await this.d.store.members(party.id)).length >= PARTY_LIMITS.people) throw new ApiError("PARTY_FULL", `This party is full. One link works for ${PARTY_LIMITS.people} people.`);
    const secret = newToken();
    const rec: MemberRec = {
      id: newId(), partyId: party.id, secretHash: sha(secret), name: input.name, size: input.size, model: input.model, line: input.line,
      sharePreview: input.sharePreview, shareFit: false, consentAt: input.ownPhoto ? this.now() : null, consentVersion: CONSENT_VERSION, createdAt: this.now(), photo: null,
    };
    await this.d.store.addMember(rec);
    return { member: await this.fullMember(rec), secret };
  }

  /** Someone's own answers and try-ons, so they can come back to them. */
  async mine(memberId: string, secret: string): Promise<Member> { return this.fullMember(await this.owner(memberId, secret)); }

  async update(memberId: string, secret: string, { sharePreview, shareFit, line }: Change) {
    await this.owner(memberId, secret);
    await this.d.store.updateMember(memberId, { ...(sharePreview === undefined ? {} : { sharePreview }), ...(shareFit === undefined ? {} : { shareFit }), ...(line === undefined ? {} : { line }) });
    // The old answers were about the old line.
    if (line) await this.d.store.clearChecks(memberId);
  }

  async remove(memberId: string, secret: string) {
    await this.owner(memberId, secret);
    await this.d.store.removeMember(memberId);
  }

  // ---- try-ons ----

  /** Passes the photo to Clothsy and keeps only its hash and 24-hour id. */
  async uploadPhoto(memberId: string, secret: string, photo: Image) {
    const m = await this.owner(memberId, secret);
    const hash = sha(photo.bytes);
    // Checked here too, so saying "I borrowed a model" can't send a photo of a person who never agreed.
    if (m.consentAt === null && !(await this.d.borrowed?.())?.includes(hash)) throw new ApiError("CONSENT_REQUIRED", "Consent is needed before a photo can be used.");
    if (m.photo?.hash === hash && m.photo.expiresAt > this.now() + HOUR) return;
    const up = await this.upload(photo);
    await this.d.store.updateMember(memberId, { photo: { hash, ...up } });
  }

  async startRender(memberId: string, secret: string, input: { garmentId: string; parentRenderId?: string }): Promise<Render> {
    const { store } = this.d;
    const m = await this.owner(memberId, secret);
    const expired = new ApiError("PHOTO_EXPIRED", "Please add your photo again. We don't keep it longer than a day.");
    if (!m.photo) throw expired;

    const party = (await store.party(m.partyId))!;
    const g = this.garment(input.garmentId);
    let parent: RenderRec | null = null;
    if (g.kind === "layer") {
      parent = input.parentRenderId ? await store.render(input.parentRenderId) : null;
      if (!parent || parent.memberId !== m.id || parent.status !== "success") throw new ApiError("BAD_REQUEST", "A layer needs a finished try-on underneath.");
    } else if (g.family !== this.garment(party.garmentId).family) {
      throw new ApiError("BAD_REQUEST", "That dress isn't part of this party.");
    }

    const all = await store.rendersOf(m.id);
    const base = sha([PIPELINE, m.photo.hash, g.id, g.title, parent?.key ?? ""].join("|")).slice(0, 40);
    const same = all.filter((r) => r.key.startsWith(`cl-${base}`));
    const fresh = !parent && g.id === party.garmentId;
    if (fresh) await store.clearChecks(m.id);
    // A second click, or the same outfit again, reuses the try-on that's already paid for.
    const reuse = same.find((r) => r.status !== "failed");
    if (reuse) return this.view(await this.advance(reuse));
    if (m.photo.expiresAt <= this.now()) throw expired;
    if (all.filter((r) => r.status !== "failed").length >= MAX_TRYONS_PER_PERSON) throw new ApiError("RATE_LIMITED", "That's all the try-ons for one person in this party.");
    if (!(await store.takeTryon(party.id, PARTY_LIMITS.tryons))) throw new ApiError("RATE_LIMITED", "This party has used all its try-ons.");

    const step = fresh ? 0 : (await store.checksOf(m.id)).length;
    const mine: RenderRec = {
      id: newId(), memberId: m.id, step, garmentId: parent ? parent.garmentId : g.id, layerId: g.kind === "layer" ? g.id : null, parentId: parent?.id ?? null,
      key: `cl-${base}-${Math.floor(this.now() / SHARED_FOR)}-${same.length}`, status: "queued", clothsyId: null, attempts: 0, createdAt: this.now(), startedAt: null, polledAt: 0, finishedAt: null, seenAt: this.now(), resultUrl: null, message: null, ms: null,
    };
    const r = await store.addRender(mine);
    // The same click reached two servers. The first one counts.
    if (r.id !== mine.id) await store.returnTryon(party.id);
    return this.view(await this.advance(r));
  }

  /** Each look at a render also moves it forward, so no background worker is needed. */
  async getRender(id: string, secret: string): Promise<Render> {
    const r = await this.d.store.render(id);
    if (!r) throw new ApiError("NOT_FOUND", "This preview has been deleted.");
    await this.owner(r.memberId, secret);
    // Someone who comes back takes their old place in line again.
    if (r.status === "queued" && this.now() - r.seenAt > 10_000) return this.view(await this.advance(await this.save({ ...r, seenAt: this.now() })));
    return this.view(await this.advance(r));
  }

  async saveCheck(renderId: string, secret: string, m: Measurement): Promise<{ verdicts: Verdicts; next: NextStep }> {
    const { store, catalog } = this.d;
    const r = await store.render(renderId);
    if (!r) throw new ApiError("NOT_FOUND", "This preview has been deleted.");
    const member = await this.owner(r.memberId, secret);
    if (r.status !== "success") throw new ApiError("BAD_REQUEST", "This try-on isn't finished yet.");
    const verdicts = judge(m, member.line);
    const [checks, renders] = await Promise.all([store.checksOf(member.id), store.rendersOf(member.id)]);
    const earlier = (await this.fullMember(member)).steps.filter((s) => s.render.id !== renderId && s.render.step < r.step);
    const guess = fitter(catalog, earlier, member.line)?.(r.garmentId, r.layerId).guess ?? null;
    const worn = [...checks.filter((c) => c.renderId !== renderId), { renderId, reading: m }].flatMap((c) => {
      const of = renders.find((x) => x.id === c.renderId);
      return of ? [{ garmentId: of.garmentId, layerId: of.layerId, reading: c.reading }] : [];
    });
    const next = planNext({ catalog, garmentId: r.garmentId, layerId: r.layerId, line: member.line, verdicts, fixes: r.step, worn });
    await store.putCheck({ renderId, memberId: member.id, step: r.step, verdicts, next, reading: m });
    await store.putNote({ id: `a-${sha(renderId)}`, kind: "answer", at: this.now(), data: { overall: overall(verdicts), guess, step: r.step, end: next.action === "done" || next.action === "stop", right: null, own: member.consentAt !== null } });
    return { verdicts, next };
  }

  /** Whether the answer is right, from the person who can see it on themselves. */
  async rate(renderId: string, secret: string, right: boolean) {
    const r = await this.d.store.render(renderId);
    if (!r) throw new ApiError("NOT_FOUND", "This preview has been deleted.");
    const m = await this.owner(r.memberId, secret);
    if (m.consentAt === null) throw new ApiError("BAD_REQUEST", "Only the person in the picture can say that.");
    await this.d.store.rateNote(`a-${sha(renderId)}`, right);
  }

  async proof(): Promise<Proof> { return proofOf(await this.d.store.notes()); }

  /** The owner sees their own image. The group needs the party link and the owner's permission. */
  async getImage(renderId: string, by: { secret?: string; token?: string }): Promise<Image> {
    const { store } = this.d;
    const none = new ApiError("NOT_FOUND", "This preview isn't available.");
    const r = await store.render(renderId);
    const m = r && (await store.member(r.memberId));
    if (!r || !m) throw none;
    const mine = !!by.secret && matches(by.secret, m.secretHash);
    const shared = !!by.token && m.sharePreview && (await store.partyByToken(sha(by.token)))?.id === m.partyId;
    const image = mine || shared ? await store.image(renderId) : null;
    if (!image) throw none;
    return image;
  }

  async creditsLeft(): Promise<number> {
    if (!this.credits || this.now() - this.credits.at > 20_000) this.credits = { left: await this.d.clothsy.account.credits(), at: this.now() };
    return this.credits.left;
  }

  // ---- internals ----

  private async advance(r: RenderRec): Promise<RenderRec> {
    if (r.status === "queued") return this.startNext(r);
    if (r.status === "rendering") return (await this.holding(r.id, () => this.poll(r))) ?? r;
    return r;
  }

  /** Runs `work` only if no other request holds this render. Returns null when one does. */
  private async holding(id: string, work: () => Promise<RenderRec>): Promise<RenderRec | null> {
    if (!(await this.d.store.claim(id, this.now() + MINUTE, this.now()))) return null;
    try { return await work(); } finally { await this.d.store.release(id); }
  }

  private waiting() { return this.d.store.queue(this.now() - AWAY_AFTER); }

  /** First come, first served. Whoever asks also starts people ahead of them. */
  private async startNext(r: RenderRec): Promise<RenderRec> {
    for (const head of await this.waiting()) {
      const after = await this.holding(head.id, async () => {
        const latest = await this.d.store.render(head.id);
        return latest?.status === "queued" ? this.tryStartOne(latest) : latest ?? head;
      });
      if (head.id === r.id) return after ?? r;
      if (after?.status === "queued") break;
    }
    return (await this.d.store.render(r.id)) ?? r;
  }

  private async tryStartOne(r: RenderRec): Promise<RenderRec> {
    const { store, clothsy } = this.d;
    const m = await store.member(r.memberId);
    if (!m?.photo) return this.finish(r, "failed", "The photo for this try-on is gone. Please add it again.");
    try {
      // Clothsy takes the credit when a try-on starts, so the balance already counts the ones still running.
      if ((await this.creditsLeft()) <= this.reserve) {
        return this.finish(r, "failed", "Live try-on has used up its credits. The demo party still works.");
      }
      const garment = this.garment(r.layerId ?? r.garmentId);
      const garmentRef = { imageId: await this.garmentImageId(garment) };
      const person = await this.personFor(r, m);
      if (!(await store.takeSlot("start", LIMITS.start, MINUTE, this.now()))) return r;
      const started = this.now();
      const job = await clothsy.tryons.create({ person, garment: garmentRef, title: garment.title, consent: true, idempotencyKey: r.key });
      this.credits = null;
      return this.save({ ...r, status: "rendering", clothsyId: job.id, startedAt: started, polledAt: job.status === "pending" ? started : 0, attempts: r.attempts + 1 });
    } catch (e) {
      if (e instanceof RateLimitError || e instanceof SlotBusy) return r;
      // Safe to try again: the same key never starts or charges twice.
      if ((e instanceof ServerError || e instanceof ConnectionError) && r.attempts + 1 < MAX_START_ATTEMPTS) return this.save({ ...r, attempts: r.attempts + 1 });
      if (e instanceof InsufficientCreditsError) return this.finish(r, "failed", "Live try-on has used up its credits. The demo party still works.");
      if (e instanceof AuthenticationError) console.error("Clothsy rejected the API key:", e.code);
      if (e instanceof ClothsyError) return this.finish(r, "failed", friendlyMessage(e));
      if (e instanceof ApiError) return this.finish(r, "failed", e.message);
      throw e;
    }
  }

  private async poll(r: RenderRec): Promise<RenderRec> {
    const { store, clothsy } = this.d;
    if (this.now() - r.polledAt < POLL_EVERY) return r;
    if (!(await store.takeSlot("poll", LIMITS.poll, MINUTE, this.now()))) return r;
    try {
      const t = await clothsy.tryons.retrieve(r.clothsyId!);
      if (t.status === "failed") return this.finish(r, "failed", t.message ?? "That try-on did not finish. The credit has been returned.");
      if (t.status === "success" && t.resultUrl) {
        // Seen unfinished a moment ago, so the time is right to within a few seconds. A picture made earlier for someone else is ready at the first look.
        const ms = r.polledAt > r.startedAt! && this.now() - r.polledAt <= WATCHED ? this.now() - r.startedAt! : null;
        await store.putImage(r.id, await this.download(t.resultUrl));
        // Done at the first look, seconds after we asked: Clothsy made it earlier, so it has been counted already.
        if (r.polledAt > r.startedAt! || this.now() - r.startedAt! > AT_ONCE) await store.addNote({ id: `r-${sha(r.clothsyId!)}`, kind: "render", at: this.now(), data: { ok: true, ms } });
        return this.finish({ ...r, resultUrl: t.resultUrl, ms }, "success", null);
      }
    } catch (e) {
      if (e instanceof ClothsyError && !(e instanceof RateLimitError || e instanceof ServerError || e instanceof ConnectionError)) return this.finish(r, "failed", friendlyMessage(e));
      if (e instanceof ApiError) return this.finish(r, "failed", e.message);
      if (!(e instanceof ClothsyError) && !(e instanceof DownloadError)) throw e;
    }
    if (this.now() - r.startedAt! > GIVE_UP_AFTER) return this.finish(r, "failed", "This try-on took too long. Please try again.");
    return this.save({ ...r, polledAt: this.now() });
  }

  /** A layer goes on top of the last result, so the dress underneath stays the same. */
  private async personFor(r: RenderRec, m: MemberRec): Promise<{ url: string } | { imageId: string }> {
    if (!r.parentId) return { imageId: m.photo!.imageId };
    const parent = await this.d.store.render(r.parentId);
    if (parent?.resultUrl && this.now() - parent.finishedAt! < REUSE_FOR) return { url: parent.resultUrl };
    const image = await this.d.store.image(r.parentId);
    if (!image) throw new ApiError("NOT_FOUND", "The outfit underneath has been deleted.");
    return { imageId: (await this.upload(image)).imageId };
  }

  /** Uploaded once and shared, also between requests that ask at the same moment. */
  private async garmentImageId(g: Garment): Promise<string> {
    const known = this.garmentIds.get(g.id);
    if (known) {
      const { imageId, expiresAt } = await known;
      if (expiresAt - HOUR > this.now()) return imageId;
    }
    const uploading = this.d.loadGarmentPhoto(g).then((photo) => this.upload(photo));
    this.garmentIds.set(g.id, uploading);
    uploading.catch(() => { if (this.garmentIds.get(g.id) === uploading) this.garmentIds.delete(g.id); });
    return (await uploading).imageId;
  }

  private async upload(image: Image): Promise<{ imageId: string; expiresAt: number }> {
    if (!(await this.d.store.takeSlot("upload", LIMITS.upload, MINUTE, this.now()))) throw new SlotBusy();
    try {
      const up = await this.d.clothsy.images.upload(image.bytes, { contentType: image.type === "image/png" ? "image/png" : "image/jpeg" });
      return { imageId: up.id, expiresAt: Date.parse(up.expiresAt) };
    } catch (e) {
      if (e instanceof ClothsyError && ["PERSON_PHOTO_REJECTED", "IMAGE_REJECTED", "UNSUPPORTED_IMAGE", "IMAGE_TOO_LARGE"].includes(e.code)) throw new ApiError("PERSON_PHOTO_REJECTED", friendlyMessage(e));
      throw e;
    }
  }

  /** Stored byte for byte: re-encoding would strip the AI content label. */
  private async download(url: string): Promise<Image> {
    const { protocol, hostname } = new URL(url);
    if (protocol !== "https:" || !(hostname === "fabricvton.com" || hostname.endsWith(".fabricvton.com"))) throw new ApiError("FAILED", "The preview came back from an unexpected address, so we didn't open it. Please try again.");
    const res = await this.http(url, { redirect: "error", signal: AbortSignal.timeout(20_000) }).catch(() => null);
    if (!res?.ok) throw new DownloadError("not ready");
    return { bytes: new Uint8Array(await res.arrayBuffer()), type: res.headers.get("content-type") ?? "image/jpeg" };
  }

  private async finish(r: RenderRec, status: "success" | "failed", message: string | null) {
    // A failed try-on costs no credit, so the party gets it back too.
    if (status === "failed" && r.clothsyId) await this.d.store.addNote({ id: `r-${sha(r.clothsyId)}`, kind: "render", at: this.now(), data: { ok: false, ms: null } });
    if (status === "failed") { const m = await this.d.store.member(r.memberId); if (m) await this.d.store.returnTryon(m.partyId); }
    return this.save({ ...r, status, message, finishedAt: this.now() });
  }

  private async save(r: RenderRec): Promise<RenderRec> { await this.d.store.putRender(r); return r; }

  private async view(r: RenderRec): Promise<Render> {
    const place = r.status === "queued" ? (await this.waiting()).findIndex((q) => q.id === r.id) + 1 : 0;
    return {
      id: r.id, memberId: r.memberId, step: r.step, garmentId: r.garmentId, layerId: r.layerId, status: r.status, source: "live",
      imageUrl: r.status === "success" ? `/api/renders/${r.id}/image` : null,
      latencyMs: r.ms,
      queuePosition: place || null, message: r.message,
    };
  }

  private async fullMember(m: MemberRec, imageUrl?: (r: RenderRec) => string): Promise<Member> {
    const checks = await this.d.store.checksOf(m.id);
    const steps = await Promise.all(checks.map(async (c) => {
      const r = (await this.d.store.render(c.renderId))!;
      const render = await this.view(r);
      return { render: imageUrl ? { ...render, imageUrl: imageUrl(r) } : render, verdicts: c.verdicts, next: c.next, reading: c.reading };
    }));
    return { id: m.id, name: m.name, size: m.size, model: m.model, line: m.line, sharePreview: m.sharePreview, shareFit: m.shareFit, ownPhoto: m.consentAt !== null, steps };
  }

  private garment(id: string): Garment {
    const g = this.d.catalog.find((x) => x.id === id);
    if (!g) throw new ApiError("BAD_REQUEST", "That item isn't in the store.");
    return g;
  }

  private async partyFor(token: string): Promise<PartyRec> {
    const p = await this.d.store.partyByToken(sha(token));
    if (!p || p.createdAt < this.now() - KEEP_FOR) throw new ApiError("NOT_FOUND", "We can't find this party. The link may be incomplete or expired.");
    return p;
  }

  private async owner(memberId: string, secret: string): Promise<MemberRec> {
    const m = await this.d.store.member(memberId);
    if (!m || !matches(secret, m.secretHash)) throw new ApiError("NOT_FOUND", "This person is no longer in the party.");
    return m;
  }
}

class SlotBusy extends ApiError { constructor() { super("RATE_LIMITED", "Lots of people are trying things on right now. Try again in a minute."); } }
class DownloadError extends Error {}

function matches(secret: string, hash: string): boolean {
  const a = Buffer.from(sha(secret), "hex"), b = Buffer.from(hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
