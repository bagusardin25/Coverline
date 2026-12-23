import type { CoverlineApi } from "@/lib/api";
import { ApiError } from "@/lib/errors";
import { planNext } from "@/lib/planner";
import { toPublicParty } from "@/lib/public";
import type { Member, Party, Render } from "@/lib/types";
import { judge } from "@/lib/verdict";
import { CATALOG, garment } from "./catalog";
import { DEMO_PARTY } from "./demo";

const KEY = "coverline.mock.v1";
const QUEUE_MS = 700;
const RENDER_MS = 2600;

interface Store { parties: Record<string, Party>; renders: Record<string, Render & { startedAt: number }> }

let memory: Store | null = null;

function load(): Store {
  if (typeof window === "undefined") return (memory ??= { parties: {}, renders: {} });
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Store;
  } catch { /* storage blocked: fall back to memory */ }
  return (memory ??= { parties: {}, renders: {} });
}

function save(s: Store) {
  memory = s;
  try { window.localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* keep the in-memory copy */ }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const id = () => crypto.randomUUID().slice(0, 8);
const sim = () => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("sim"));

const partyOf = (s: Store, token: string): Party | undefined => s.parties[token] ?? (token === "demo" ? structuredClone(DEMO_PARTY) : undefined);

function findMember(s: Store, memberId: string): { party: Party; member: Member } {
  for (const party of Object.values(s.parties)) {
    const member = party.members.find((m) => m.id === memberId);
    if (member) return { party, member };
  }
  throw new ApiError("NOT_FOUND", "This person is no longer in the party.");
}

/** Browser-only stand-in for the server. Nothing leaves the device. */
export const mockApi: CoverlineApi = {
  async getCatalog() { await wait(250); return CATALOG; },

  async createParty({ garmentId, title }) {
    await wait(500);
    const s = load(), token = id();
    s.parties[token] = { token, title, garmentId, isDemo: false, members: [] };
    save(s);
    return { token, organizerPath: `/p/${token}`, memberPath: `/j/${token}` };
  },

  async getParty(token) {
    await wait(200);
    const party = partyOf(load(), token);
    if (!party) throw new ApiError("NOT_FOUND", "We can't find this party. The link may be incomplete or expired.");
    return toPublicParty(party, CATALOG);
  },

  async addMember(token, input) {
    await wait(300);
    if (input.ownPhoto && !input.consent) throw new ApiError("CONSENT_REQUIRED", "Consent is needed before a photo can be used.");
    const s = load(), party = partyOf(s, token);
    if (!party) throw new ApiError("NOT_FOUND", "We can't find this party.");
    const member: Member = { id: id(), name: input.name, size: input.size, model: input.model, line: input.line, sharePreview: input.sharePreview, shareFit: false, ownPhoto: input.ownPhoto, steps: [] };
    party.members.push(member);
    s.parties[token] = party;
    save(s);
    return member;
  },

  async getMember(memberId) { return structuredClone(findMember(load(), memberId).member); },

  async uploadPhoto() {
    await wait(400);
    if (sim() === "rejected") throw new ApiError("PERSON_PHOTO_REJECTED", "Please use a clear photo of one adult, head to feet, facing the camera.");
  },

  async startRender(memberId, { garmentId, parentRenderId }) {
    await wait(150);
    if (sim() === "credits") throw new ApiError("INSUFFICIENT_CREDITS", "Live try-on has used up its credits. The demo party still works.");
    const s = load(), { party, member } = findMember(s, memberId), g = garment(garmentId);
    if (garmentId === party.garmentId && !parentRenderId) member.steps = [];
    const parent = parentRenderId ? s.renders[parentRenderId] : undefined;
    const render: Render & { startedAt: number } = {
      id: id(), memberId, step: member.steps.length, status: "queued", source: "simulated", imageUrl: null, latencyMs: null, queuePosition: 1, message: null, startedAt: Date.now(),
      garmentId: g.kind === "layer" && parent ? parent.garmentId : garmentId,
      layerId: g.kind === "layer" ? garmentId : null,
    };
    s.renders[render.id] = render;
    save(s);
    return render;
  },

  async getRender(renderId) {
    const s = load(), r = s.renders[renderId];
    if (!r) throw new ApiError("NOT_FOUND", "This preview has been deleted.");
    const age = Date.now() - r.startedAt;
    if (age > RENDER_MS) {
      r.status = sim() === "failed" ? "failed" : "success";
      if (r.status === "failed") r.message = "That try-on did not finish. The credit has been returned.";
    } else r.status = age > QUEUE_MS ? "rendering" : "queued";
    r.queuePosition = r.status === "queued" ? 1 : null;
    save(s);
    return { ...r };
  },

  async getImage() { return null; },

  async saveCheck(renderId, m) {
    await wait(500);
    const s = load(), r = s.renders[renderId];
    if (!r) throw new ApiError("NOT_FOUND", "This preview has been deleted.");
    const { member } = findMember(s, r.memberId);
    const reading = sim() === "unsure" ? { ...m, arm: null } : m, verdicts = judge(reading, member.line);
    const worn = [...member.steps.map((x) => ({ garmentId: x.render.garmentId, layerId: x.render.layerId, reading: x.reading })), { garmentId: r.garmentId, layerId: r.layerId, reading }];
    const next = planNext({ catalog: CATALOG, garmentId: r.garmentId, layerId: r.layerId, line: member.line, verdicts, fixes: member.steps.length, worn });
    member.steps.push({ render: { ...r }, verdicts, next, reading });
    save(s);
    return { verdicts, next };
  },

  async rate() { /* Nothing real was tried on, so there's nothing to learn from it. */ },

  async update(memberId, change) {
    const s = load();
    Object.assign(findMember(s, memberId).member, change, change.line ? { steps: [] } : {});
    save(s);
  },

  async deleteMember(memberId) {
    await wait(300);
    const s = load(), { party } = findMember(s, memberId);
    party.members = party.members.filter((m) => m.id !== memberId);
    for (const r of Object.values(s.renders)) if (r.memberId === memberId) delete s.renders[r.id];
    save(s);
  },
};
