import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import type { CoverlineApi } from "@/lib/api";
import { runFitting } from "@/lib/fitting";
import { FittingService, LIMITS, PARTY_LIMITS, VISITOR_LIMITS, type JoinInput } from "@/lib/server/fitting-service";
import { FIRST_FAILED, FIRST_RUNS } from "@/lib/proof";
import type { CoverageLine, Measurement, Render } from "@/lib/types";
import { CATALOG, garment } from "@/mocks/catalog";
import { emptyDb, newStore, onPostgres } from "./db";
import { FakeClothsy, RESULT_BYTES } from "./fake-clothsy";

const LINE: CoverageLine = { arm: 1, leg: 1, neck: 0.4, hair: false };
const person = (over: Partial<JoinInput> = {}): JoinInput => ({ name: "Sari", size: "M", model: "maya", line: LINE, sharePreview: false, ownPhoto: true, consent: true, ...over });
const photo = (n = 1) => ({ bytes: new Uint8Array([0xff, 0xd8, n]), type: "image/jpeg" });
const ALL: Measurement = { arm: 1, leg: 1, neck: 1, hairVisible: false };

function setup(over: { creditReserve?: number; borrowed?: () => Promise<string[]> } = {}) {
  const fake = new FakeClothsy(), store = newStore();
  const svc = new FittingService({
    store, clothsy: fake.client(), catalog: CATALOG, now: () => fake.now, fetch: fake.fetch as typeof fetch,
    loadGarmentPhoto: async (g) => ({ bytes: new TextEncoder().encode(g.id), type: "image/jpeg" }), ...over,
  });
  const join = async (token: string, n = 1, input = person()) => {
    const { member, secret } = await svc.join(token, input);
    await svc.uploadPhoto(member.id, secret, photo(n));
    return { id: member.id, secret };
  };
  const settle = async (r: Render, secret: string) => {
    for (let i = 0; i < 80 && (r.status === "queued" || r.status === "rendering"); i++) { fake.tick(3_000); r = await svc.getRender(r.id, secret); }
    return r;
  };
  return { fake, store, svc, join, settle };
}
beforeEach(emptyDb);
const party = (svc: FittingService, garmentId = "sena-midi") => svc.createParty({ garmentId, title: "Test party" });

describe("one try-on", () => {
  it("renders, keeps the bytes untouched, reports latency and spends one credit", async () => {
    const { fake, svc, join, settle } = setup();
    const { token } = await party(svc), me = await join(token);
    const done = await settle(await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" }), me.secret);
    expect(done).toMatchObject({ status: "success", source: "live", message: null });
    expect(done.latencyMs).toBeGreaterThanOrEqual(fake.renderMs);
    expect((await svc.getImage(done.id, { secret: me.secret })).bytes).toEqual(RESULT_BYTES);
    expect(fake.credits).toBe(99);
    expect(fake.jobs[0]!.body).toMatchObject({ consent: true, title: garment("sena-midi").title });
  });

  it("charges once for a double click", async () => {
    const { fake, svc, join } = setup();
    const { token } = await party(svc), me = await join(token);
    const a = await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" });
    const b = await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" });
    expect(b.id).toBe(a.id);
    expect(fake.jobs).toHaveLength(1);
  });

  it("makes one try-on when the same click arrives twice at once", async () => {
    const { fake, store, svc, join } = setup();
    const { token } = await party(svc), me = await join(token);
    const all = await Promise.all(Array.from({ length: 6 }, () => svc.startRender(me.id, me.secret, { garmentId: "sena-midi" })));
    expect(new Set(all.map((r) => r.id)).size).toBe(1);
    expect(fake.jobs).toHaveLength(1);
    expect((await store.party((await store.member(me.id))!.partyId))!.tryons).toBe(1);
  });

  it("charges once when Clothsy starts the job but the answer is lost", async () => {
    const { fake, svc, join, settle } = setup();
    const { token } = await party(svc), me = await join(token);
    fake.nextStartErrors = [{ status: 503, code: "LOST_RESPONSE" }];
    const first = await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" });
    expect(first.status).toBe("queued");
    expect((await settle(first, me.secret)).status).toBe("success");
    expect(fake.jobs).toHaveLength(1);
    expect(fake.credits).toBe(99);
  });

  it("explains a refused garment and spends nothing", async () => {
    const { fake, svc, join } = setup();
    const { token } = await party(svc), me = await join(token);
    fake.nextStartErrors = [{ status: 422, code: "GARMENT_REJECTED" }];
    const r = await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" });
    expect(r.status).toBe("failed");
    expect(r.message).not.toContain("GARMENT_REJECTED");
    expect(fake.credits).toBe(100);
  });

  it("shares a try-on between two people with the same photo, but never one that has expired", async () => {
    const { fake, svc, join, settle } = setup();
    const wear = async () => { const { token } = await party(svc), me = await join(token, 7); return settle(await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" }), me.secret); };
    fake.now = Math.ceil(fake.now / (20 * 3_600_000)) * 20 * 3_600_000;
    expect((await wear()).status).toBe("success");
    fake.tick(19 * 3_600_000);
    expect((await wear()).status).toBe("success");
    expect(fake.credits).toBe(99);
    for (const hours of [2, 25, 30]) { fake.tick(hours * 3_600_000); expect((await wear()).status).toBe("success"); }
    expect(fake.credits).toBe(96);
  });

  it("retries a failed try-on under a new key after the refund", async () => {
    const { fake, svc, join, settle } = setup();
    const { token } = await party(svc), me = await join(token);
    fake.failNext = 1;
    const bad = await settle(await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" }), me.secret);
    expect(bad).toMatchObject({ status: "failed" });
    expect(fake.credits).toBe(100);
    const good = await settle(await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" }), me.secret);
    expect(good.status).toBe("success");
    expect(new Set(fake.jobs.map((j) => j.key)).size).toBe(2);
  });

  it("asks for another photo when Clothsy can't use this one", async () => {
    const { fake, svc } = setup();
    const { token } = await party(svc), { member, secret } = await svc.join(token, person());
    fake.rejectUpload = true;
    await expect(svc.uploadPhoto(member.id, secret, photo())).rejects.toMatchObject({ code: "PERSON_PHOTO_REJECTED" });
  });

  it("won't download a result from an unknown host", async () => {
    const { fake, svc, join, settle } = setup();
    const { token } = await party(svc), me = await join(token);
    fake.resultHost = "https://fabricvton.com.evil.example";
    const r = await settle(await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" }), me.secret);
    expect(r).toMatchObject({ status: "failed", imageUrl: null });
  });
});

describe("a whole group on one account", () => {
  it("queues 30 people without ever hitting Clothsy's limits, in order, at one credit each", async () => {
    const { fake, svc, join } = setup();
    const tokens = await Promise.all(Array.from({ length: 5 }, async () => (await party(svc)).token));
    const people: { id: string; secret: string }[] = [];
    for (let i = 0; i < 30; i++) { people.push(await join(tokens[i % 5]!, i)); fake.tick(2_500); }
    fake.tick(60_000);
    let renders = await Promise.all(people.map((p) => svc.startRender(p.id, p.secret, { garmentId: "sena-midi" })));
    expect(fake.jobs).toHaveLength(LIMITS.start);
    renders = await Promise.all(renders.map((r, n) => svc.getRender(r.id, people[n]!.secret)));
    expect(renders.filter((r) => r.status === "rendering")).toHaveLength(LIMITS.start);
    expect(Math.max(...renders.map((r) => r.queuePosition ?? 0))).toBe(30 - LIMITS.start);
    // Everyone here asked in the same millisecond. With a real database, people right at the cut-off may trade places.
    if (!onPostgres) expect(renders.map((r) => r.status)).toEqual(people.map((_, n) => (n < LIMITS.start ? "rendering" : "queued")));

    for (let i = 0; i < 200 && renders.some((r) => r.status !== "success"); i++) {
      fake.tick(2_500);
      renders = await Promise.all(renders.map((r, n) => svc.getRender(r.id, people[n]!.secret)));
    }
    expect(renders.every((r) => r.status === "success")).toBe(true);
    expect(fake.limited).toBe(0);
    expect(fake.jobs).toHaveLength(30);
    expect(fake.credits).toBe(70);
  }, 30_000);

  it("holds back the credit reserve", async () => {
    const { fake, svc, join } = setup({ creditReserve: 2 });
    fake.credits = 2;
    const { token } = await party(svc), me = await join(token);
    const r = await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" });
    expect(r.status).toBe("failed");
    expect(fake.jobs).toHaveLength(0);
  });
});

describe("spending down to the reserve", () => {
  it("uses every credit above it, also while other try-ons are still running", async () => {
    const { fake, svc, join } = setup({ creditReserve: 2 });
    fake.credits = 5;
    const { token } = await party(svc), started: string[] = [];
    for (let i = 0; i < 4; i++) { const me = await join(token, i); started.push((await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" })).status); }
    expect(started).toEqual(["rendering", "rendering", "rendering", "failed"]);
    expect(fake.credits).toBe(2);
  });
});

describe("people who close the page", () => {
  it("stops counting their try-ons after a while, so the next person can start", async () => {
    const { fake, svc, join } = setup({ creditReserve: 2 });
    fake.credits = 20;
    for (let i = 0; i < 9; i++) {
      const { token } = await party(svc), gone = await join(token, i);
      expect((await svc.startRender(gone.id, gone.secret, { garmentId: "sena-midi" })).status).toBe("rendering");
    }
    fake.tick(24 * 3_600_000);
    expect(fake.credits).toBe(11);
    const { token } = await party(svc), me = await join(token, 99);
    expect((await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" })).status).toBe("rendering");
  });

  it("gives their turn away, and gives it back when they return", async () => {
    const { fake, svc, join, settle } = setup();
    const { token } = await party(svc);
    fake.nextStartErrors = [{ status: 429, code: "RATE_LIMITED" }];
    const gone = await join(token, 1), waiting = await svc.startRender(gone.id, gone.secret, { garmentId: "sena-midi" });
    expect(waiting.status).toBe("queued");
    fake.tick(5 * 60_000);
    const me = await join(token, 2);
    expect((await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" })).status).toBe("rendering");
    expect(fake.jobs).toHaveLength(1);
    expect((await settle(await svc.getRender(waiting.id, gone.secret), gone.secret)).status).toBe("success");
    expect(fake.jobs).toHaveLength(2);
  });
});

describe("limits on one link", () => {
  it("can't be reset by leaving and joining again", async () => {
    const { fake, svc, join } = setup();
    const { token } = await party(svc);
    let refused = 0;
    for (let i = 0; i < 30; i++) {
      const me = await join(token, i);
      await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" }).catch((e: { code: string }) => { expect(e.code).toBe("RATE_LIMITED"); refused++; });
      await svc.remove(me.id, me.secret);
      fake.tick(10_000);
    }
    expect(fake.jobs).toHaveLength(PARTY_LIMITS.tryons);
    expect(refused).toBe(30 - PARTY_LIMITS.tryons);
  });

  it("doesn't count a try-on that failed", async () => {
    const { fake, svc, join, settle } = setup();
    const { token } = await party(svc);
    for (let i = 0; i < PARTY_LIMITS.tryons + 2; i++) {
      fake.failNext = 1;
      const me = await join(token, i);
      expect((await settle(await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" }), me.secret)).status).toBe("failed");
      await svc.remove(me.id, me.secret);
    }
  });

  it("closes a full party and slows down one address", async () => {
    const { fake, svc } = setup();
    const { token } = await party(svc);
    for (let i = 0; i < PARTY_LIMITS.people; i++) await svc.join(token, person());
    await expect(svc.join(token, person())).rejects.toMatchObject({ code: "PARTY_FULL" });

    for (let i = 0; i < VISITOR_LIMITS.parties; i++) await svc.allow("parties", "203.0.113.7");
    await expect(svc.allow("parties", "203.0.113.7")).rejects.toMatchObject({ code: "RATE_LIMITED" });
    await svc.allow("parties", "203.0.113.8");
    fake.tick(61 * 60_000);
    await svc.allow("parties", "203.0.113.7");
  });
});

describe("render, check, fix, render again", () => {
  const asApi = (svc: FittingService, secret: string) => ({
    startRender: (id: string, i: { garmentId: string; parentRenderId?: string }) => svc.startRender(id, secret, i),
    getRender: (id: string) => svc.getRender(id, secret),
    saveCheck: (id: string, m: Measurement) => svc.saveCheck(id, secret, m),
  }) as unknown as CoverlineApi;
  const read = async (r: Render): Promise<Measurement> => {
    const d = garment(r.garmentId).covers, l = r.layerId ? garment(r.layerId).covers.arm : 0;
    return { arm: Math.max(d.arm, l), leg: d.leg, neck: d.neck, hairVisible: false };
  };

  async function fit(garmentId: string, line: CoverageLine) {
    const t = setup();
    const { token } = await party(t.svc, garmentId);
    const { member, secret } = await t.svc.join(token, person({ line }));
    await t.svc.uploadPhoto(member.id, secret, photo());
    t.fake.renderMs = 0;
    const clock = setInterval(() => t.fake.tick(3_000), 1);
    try {
      return { ...t, token, secret, steps: await runFitting({ api: asApi(t.svc, secret), member, garmentId, measure: read, onEvent: () => {}, pollMs: 1 }) };
    } finally { clearInterval(clock); }
  }

  it("swaps to the longer cut and ends covered, for two credits", async () => {
    const { fake, steps } = await fit("sena-midi", LINE);
    expect(steps.map((s) => s.next.action)).toEqual(["swap", "done"]);
    expect(fake.credits).toBe(98);
  });

  it("puts a layer on top of the last result, not on the original photo", async () => {
    const { fake, steps } = await fit("livia-column", { arm: 1, leg: 0.9, neck: 0.4, hair: false });
    expect(steps.map((s) => s.next.action)).toEqual(["layer", "done"]);
    expect(fake.jobs[1]!.body.personImageUrl).toBe("https://api.clothsyai.fabricvton.com/i/job-1");
    expect(fake.jobs[1]!.body.personImageId).toBeUndefined();
    expect(steps[1]!.render).toMatchObject({ garmentId: "livia-column", layerId: "nila-jacket" });
  });
});

describe("privacy", () => {
  it("needs consent before anything is stored", async () => {
    const { svc } = setup();
    const { token } = await party(svc);
    await expect(svc.join(token, person({ consent: false }))).rejects.toMatchObject({ code: "CONSENT_REQUIRED" });
    expect((await svc.getParty(token)).members).toHaveLength(0);
  });

  it("asks nothing of someone who borrows a model, and refuses any other photo from them", async () => {
    const { fake, svc } = setup({ borrowed: async () => [createHash("sha256").update(photo(1).bytes).digest("hex")] });
    const { token } = await party(svc), { member, secret } = await svc.join(token, person({ ownPhoto: false, consent: false }));
    expect(member.ownPhoto).toBe(false);
    await expect(svc.uploadPhoto(member.id, secret, photo(2))).rejects.toMatchObject({ code: "CONSENT_REQUIRED" });
    expect(fake.jobs).toHaveLength(0);
    await svc.uploadPhoto(member.id, secret, photo(1));
  });

  it("clears the old answers when someone moves their line, and reuses the paid try-on", async () => {
    const { fake, svc, join, settle } = setup();
    const { token } = await party(svc), me = await join(token);
    const r = await settle(await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" }), me.secret);
    await svc.saveCheck(r.id, me.secret, { ...ALL, arm: 0.3 });
    const line = { ...LINE, arm: 0.2 };
    await svc.update(me.id, me.secret, { line });
    expect(await svc.mine(me.id, me.secret)).toMatchObject({ line, steps: [] });
    // Even after the photo's id has run out, because nothing new has to be made.
    fake.tick(25 * 3_600_000);
    expect(await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" })).toMatchObject({ id: r.id, status: "success" });
    expect((await svc.saveCheck(r.id, me.secret, { ...ALL, arm: 0.3 })).next.action).toBe("done");
    expect(fake.jobs).toHaveLength(1);
  });

  it("lets someone come back to their own result, and nobody else", async () => {
    const { svc, join, settle } = setup();
    const { token } = await party(svc), me = await join(token, 1), other = await join(token, 2);
    const r = await settle(await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" }), me.secret);
    await svc.saveCheck(r.id, me.secret, { ...ALL, arm: 0.3 });
    expect(await svc.mine(me.id, me.secret)).toMatchObject({ id: me.id, line: LINE, steps: [{ render: { garmentId: "sena-midi" }, reading: { arm: 0.3 } }] });
    await expect(svc.mine(me.id, other.secret)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await svc.remove(me.id, me.secret);
    await expect(svc.mine(me.id, me.secret)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("shows the group only the answer until the owner shares", async () => {
    const { svc, join, settle } = setup();
    const { token } = await party(svc), me = await join(token);
    const r = await settle(await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" }), me.secret);
    await svc.saveCheck(r.id, me.secret, { ...ALL, arm: 0.3 });

    const hidden = (await svc.getParty(token)).members[0]!;
    expect(hidden).toMatchObject({ line: null, steps: [{ overall: "short", verdicts: null, imageUrl: null }] });
    expect(JSON.stringify(hidden)).not.toContain(r.id);
    await expect(svc.getImage(r.id, { token })).rejects.toMatchObject({ code: "NOT_FOUND" });

    await svc.update(me.id, me.secret, { sharePreview: true });
    expect((await svc.getParty(token)).members[0]).toMatchObject({ line: LINE, steps: [{ verdicts: { arm: "short" } }] });
    expect((await svc.getImage(r.id, { token })).bytes).toEqual(RESULT_BYTES);
  });

  it("counts someone in the group's choice only when they say so, and never names the cut", async () => {
    const { svc, join, settle } = setup();
    const { token } = await party(svc), me = await join(token), fits = async () => (await svc.getParty(token)).members[0]!.fits;
    const r = await settle(await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" }), me.secret);
    await svc.saveCheck(r.id, me.secret, { arm: 0.3, leg: 0.75, neck: 1, hairVisible: false });
    expect(await fits()).toBeNull();

    await svc.update(me.id, me.secret, { shareFit: true });
    expect((await fits())!.find((f) => f.family === "sena")).toEqual({ family: "sena", garmentId: null, layerId: null, guess: "likely" });
    expect((await svc.getParty(token)).members[0]).toMatchObject({ line: null, steps: [{ verdicts: null, imageUrl: null }] });

    await svc.update(me.id, me.secret, { sharePreview: true });
    expect((await fits())!.find((f) => f.family === "sena")).toMatchObject({ garmentId: "sena-long", guess: "likely" });
  });

  it("keeps people out of each other's fittings", async () => {
    const { svc, join } = setup();
    const { token } = await party(svc), a = await join(token, 1), b = await join(token, 2);
    const r = await svc.startRender(a.id, a.secret, { garmentId: "sena-midi" });
    await expect(svc.getRender(r.id, b.secret)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(svc.saveCheck(r.id, b.secret, ALL)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(svc.remove(a.id, b.secret)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("deletes everything and stops trusting an old photo", async () => {
    const { fake, svc, join, settle } = setup();
    const { token } = await party(svc), a = await join(token, 1), b = await join(token, 2);
    const r = await settle(await svc.startRender(a.id, a.secret, { garmentId: "sena-midi" }), a.secret);
    await svc.remove(a.id, a.secret);
    await expect(svc.getImage(r.id, { secret: a.secret })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await svc.getParty(token)).members.map((m) => m.id)).toEqual([b.id]);
    fake.tick(25 * 3_600_000);
    await expect(svc.startRender(b.id, b.secret, { garmentId: "sena-midi" })).rejects.toMatchObject({ code: "PHOTO_EXPIRED" });
  });

  it("keeps nothing when someone deletes their data while Clothsy is still answering", async () => {
    const { fake, store, svc, join } = setup();
    const { token } = await party(svc), me = await join(token);
    const r = await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" });
    fake.tick(30_000);
    fake.beforeResult = () => svc.remove(me.id, me.secret);
    await svc.getRender(r.id, me.secret);
    expect(await store.member(me.id)).toBeNull();
    expect(await store.render(r.id)).toBeNull();
    expect(await store.image(r.id)).toBeNull();
  });

  it("doesn't bring someone back when their photo finishes uploading after they left", async () => {
    const { fake, store, svc } = setup();
    const { token } = await party(svc), { member, secret } = await svc.join(token, person());
    fake.beforeUpload = () => svc.remove(member.id, secret);
    await svc.uploadPhoto(member.id, secret, photo());
    expect(await store.member(member.id)).toBeNull();
  });

  it("forgets a party after 14 days", async () => {
    const { fake, store, svc, join, settle } = setup();
    const { token } = await party(svc), me = await join(token);
    const r = await settle(await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" }), me.secret);
    fake.tick(15 * 24 * 3_600_000);
    await expect(svc.getParty(token)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await svc.cleanUp();
    expect(await store.member(me.id)).toBeNull();
    expect(await store.image(r.id)).toBeNull();
  });
});

describe("what we measure", () => {
  it("times a try-on once, and never one made earlier or left alone", async () => {
    const { fake, svc, join, settle } = setup();
    const { token } = await party(svc), a = await join(token, 1), b = await join(token, 1), c = await join(token, 2);
    const first = await settle(await svc.startRender(a.id, a.secret, { garmentId: "sena-midi" }), a.secret);
    expect(first.latencyMs).toBeGreaterThanOrEqual(fake.renderMs);
    expect(first.latencyMs).toBeLessThanOrEqual(fake.renderMs + 3_000);
    // The same photo gets the same picture back at once. That's not how long one takes.
    expect((await settle(await svc.startRender(b.id, b.secret, { garmentId: "sena-midi" }), b.secret)).latencyMs).toBeNull();
    // A phone that slept through it.
    const asleep = await svc.startRender(c.id, c.secret, { garmentId: "sena-midi" });
    fake.tick(10 * 60_000);
    expect(await svc.getRender(asleep.id, c.secret)).toMatchObject({ status: "success", latencyMs: null });
    expect(await svc.proof()).toMatchObject({ done: FIRST_RUNS.length + 2, timed: FIRST_RUNS.length + 1, failed: FIRST_FAILED });
  });

  it("only lets the person in the picture say whether we got it right", async () => {
    const { store, svc, settle } = setup({ borrowed: async () => [createHash("sha256").update(photo(1).bytes).digest("hex")] });
    const { token } = await party(svc), { member, secret } = await svc.join(token, person({ ownPhoto: false, consent: false }));
    await svc.uploadPhoto(member.id, secret, photo(1));
    const r = await settle(await svc.startRender(member.id, secret, { garmentId: "sena-midi" }), secret);
    await svc.saveCheck(r.id, secret, ALL);
    await expect(svc.rate(r.id, secret, true)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    // An answer from before we kept them apart doesn't count either.
    await store.putNote({ id: "a-old", kind: "answer", at: 1, data: { overall: "short", guess: null, step: 0, end: true, right: true } });
    expect(await svc.proof()).toMatchObject({ asked: 0, right: 0, answers: 2 });
  });

  it("doesn't count a picture that was made before we kept notes", async () => {
    const { fake, store, svc, join, settle } = setup();
    const { token } = await party(svc), a = await join(token, 1), b = await join(token, 1);
    await settle(await svc.startRender(a.id, a.secret, { garmentId: "sena-midi" }), a.secret);
    store.notes = async () => [];
    const seen: string[] = []; store.addNote = async (n) => { seen.push(n.id); };
    // On a real connection the first look comes a while after we asked.
    const again = await svc.startRender(b.id, b.secret, { garmentId: "sena-midi" });
    fake.tick(8_000);
    expect(await svc.getRender(again.id, b.secret)).toMatchObject({ status: "success", latencyMs: null });
    expect(fake.jobs).toHaveLength(1);
    expect(seen).toEqual([]);
  });

  it("waits through a busy queue instead of giving up on a paid try-on", async () => {
    const { fake, svc, join } = setup();
    fake.renderMs = 17 * 60_000;
    const { token } = await party(svc), me = await join(token);
    let r = await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" });
    for (let i = 0; i < 30 && r.status !== "success"; i++) { fake.tick(60_000); r = await svc.getRender(r.id, me.secret); expect(r.status).not.toBe("failed"); }
    expect(r.status).toBe("success");
  });

  it("counts answers, predictions and what the wearer says, and keeps them after a delete without anything personal", async () => {
    const { store, svc, join, settle } = setup();
    const { token } = await party(svc), me = await join(token), other = await join(token, 2);
    const first = await settle(await svc.startRender(me.id, me.secret, { garmentId: "sena-midi" }), me.secret);
    await svc.saveCheck(first.id, me.secret, { arm: 0.3, leg: 0.75, neck: 0.45, hairVisible: false });
    const next = await settle(await svc.startRender(me.id, me.secret, { garmentId: "sena-long" }), me.secret);
    await svc.saveCheck(next.id, me.secret, ALL);
    await expect(svc.rate(next.id, other.secret, false)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await svc.rate(next.id, me.secret, true);
    const counted = { people: 1, perPerson: 2, covered: 1, asked: 1, right: 1, predicted: 1, predictedRight: 1, answers: 2, cantTell: 0 };
    expect(await svc.proof()).toMatchObject(counted);

    await svc.remove(me.id, me.secret);
    expect(await svc.proof()).toMatchObject(counted);
    const kept = JSON.stringify(await store.notes());
    for (const secret of [me.id, me.secret, next.id, first.id, "Sari", token]) expect(kept).not.toContain(secret);
  });
});
