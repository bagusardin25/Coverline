import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { connect, PostgresStore } from "@/lib/server/postgres-store";
import type { MemberRec, PartyRec, RenderRec } from "@/lib/server/store";
import { emptyDb, onPostgres, testSql } from "./db";

const party = (id = "p1"): PartyRec => ({ id, tokenHash: `hash-${id}`, title: "Nadia's party ✨", garmentId: "sena-midi", createdAt: 1_798_000_000_000, tryons: 0 });
const member = (id = "m1", partyId = "p1"): MemberRec => ({ id, partyId, secretHash: "s", name: "Sari", size: "M", model: "maya", line: { arm: 0.51, leg: 1, neck: 0, hair: true }, sharePreview: false, shareFit: false, consentAt: 1_798_000_000_001, consentVersion: "v", createdAt: 1_798_000_000_002, photo: null });
const render = (id = "r1", memberId = "m1", over: Partial<RenderRec> = {}): RenderRec => ({ id, memberId, step: 0, garmentId: "sena-midi", layerId: null, parentId: null, key: `cl-${id}`, status: "queued", clothsyId: null, attempts: 0, createdAt: 1_798_000_000_003, startedAt: null, polledAt: 0, finishedAt: null, seenAt: 1_798_000_000_003, resultUrl: null, message: null, ms: null, ...over });

describe.skipIf(!onPostgres)("Postgres storage", () => {
  // Three separate pools stand in for three servers.
  const pools = onPostgres ? [testSql(), connect(process.env.TEST_DATABASE_URL!), connect(process.env.TEST_DATABASE_URL!)] : [], stores = pools.map((s) => new PostgresStore(s)), db = stores[0]!;
  const everywhere = <T>(n: number, run: (s: PostgresStore, i: number) => Promise<T>) => Promise.all(Array.from({ length: n }, (_, i) => run(stores[i % stores.length]!, i)));
  beforeEach(emptyDb);
  afterAll(async () => { await Promise.all(pools.map((p) => p.end())); });

  it("gives back exactly what was stored", async () => {
    const photo = { hash: "h", imageId: "img_1", expiresAt: 1_798_086_400_000 }, done = render("r1", "m1", { status: "success", clothsyId: "j", startedAt: 5, finishedAt: 9, resultUrl: "https://x", attempts: 1, ms: 19_000 });
    await db.addParty(party()); await db.addMember(member());
    expect(await db.partyByToken("hash-p1")).toEqual(party());
    expect(await db.member("m1")).toEqual(member());
    await db.addMember({ ...member("m0"), consentAt: null, createdAt: 1 }); expect((await db.member("m0"))!.consentAt).toBeNull(); await db.removeMember("m0");
    await db.updateMember("m1", { photo }); await db.updateMember("m1", { sharePreview: true }); await db.updateMember("m1", { shareFit: true }); await db.updateMember("m1", { line: { arm: 0, leg: 0.3, neck: 1, hair: false } });
    expect(await db.members("p1")).toEqual([{ ...member(), photo, sharePreview: true, shareFit: true, line: { arm: 0, leg: 0.3, neck: 1, hair: false } }]);
    await db.putRender(render()); await db.putRender(done);
    expect(await db.rendersOf("m1")).toEqual([done]);
    const check = { renderId: "r1", memberId: "m1", step: 0, verdicts: { arm: "short", leg: "covered", neck: "covered", hair: "covered" }, next: { action: "swap", garmentId: "sena-long", reason: "Longer." }, reading: { arm: 0.3, leg: null, neck: 1, hairVisible: false } } as const;
    await db.putCheck({ ...check, reading: null }); expect((await db.checksOf("m1"))[0]!.reading).toBeNull(); await db.putCheck(check);
    expect(await db.checksOf("m1")).toEqual([check]);
    const bytes = Uint8Array.from({ length: 70_000 }, (_, i) => (i * 31) % 256);
    await db.putImage("r1", { bytes, type: "image/jpeg" });
    expect(await db.image("r1")).toEqual({ bytes, type: "image/jpeg" });
  });

  it("keeps the first timing, the latest answer, and what the wearer said", async () => {
    const timing = { id: "r-1", kind: "render", at: 1, data: { ok: true, ms: 19_000 } } as const, answer = { id: "a-1", kind: "answer", at: 2, data: { overall: "short", guess: null, step: 0, end: false, right: null } } as const;
    await everywhere(6, (s) => s.addNote(timing)); await db.addNote({ ...timing, data: { ok: false, ms: null } });
    await db.putNote(answer); await db.putNote({ ...answer, at: 3, data: { ...answer.data, overall: "covered", guess: "likely", end: true } });
    await db.rateNote("a-1", true); await db.rateNote("r-1", true); await db.rateNote("nothing", true);
    expect(await db.notes()).toEqual([{ ...answer, at: 3, data: { overall: "covered", guess: "likely", step: 0, end: true, right: true } }, timing]);
  });

  it("answers null for things that aren't there", async () => {
    expect(await Promise.all([db.party("x"), db.partyByToken("x"), db.member("x"), db.render("x"), db.image("x")])).toEqual([null, null, null, null, null]);
  });

  it("deletes everything about a person at once, and drops late writes", async () => {
    await db.addParty(party()); await db.addMember(member()); await db.putRender(render());
    await db.putImage("r1", { bytes: new Uint8Array([1]), type: "image/jpeg" });
    await db.removeMember("m1");
    await db.putRender(render("r1", "m1", { status: "success" }));
    await db.putImage("r1", { bytes: new Uint8Array([1]), type: "image/jpeg" });
    await db.putCheck({ renderId: "r1", memberId: "m1", step: 0, verdicts: { arm: "covered", leg: "covered", neck: "covered", hair: "covered" }, next: { action: "done", reason: "" }, reading: null });
    await db.updateMember("m1", { sharePreview: true });
    for (const t of ["members", "renders", "checks", "images"]) expect(await testSql()`select 1 from coverline.${testSql()(t)}`).toHaveLength(0);
  });

  it("never lets more calls through than the limit, however many servers ask at once", async () => {
    const now = Date.now(), ok = await everywhere(60, (s) => s.takeSlot("start", 11, 60_000, now));
    expect(ok.filter(Boolean)).toHaveLength(11);
    expect(await db.takeSlot("poll", 1, 60_000, now)).toBe(true);
    expect(await db.takeSlot("start", 11, 60_000, now + 60_001)).toBe(true);
  });

  it("lets one server work on a try-on, and counts a party's try-ons once each", async () => {
    await db.addParty(party()); await db.addMember(member()); await db.putRender(render());
    const now = Date.now();
    expect((await everywhere(30, (s) => s.claim("r1", now + 60_000, now))).filter(Boolean)).toHaveLength(1);
    await db.putRender(render("r1", "m1", { attempts: 1 }));
    expect(await db.claim("r1", now + 60_000, now)).toBe(false);
    await db.release("r1");
    expect(await db.claim("r1", now + 60_000, now)).toBe(true);
    expect((await everywhere(50, (s) => s.takeTryon("p1", 20))).filter(Boolean)).toHaveLength(20);
  });

  it("keeps one try-on per outfit when servers add it at the same moment", async () => {
    await db.addParty(party()); await db.addMember(member());
    const got = await everywhere(30, (s, i) => s.addRender(render(`r${i}`, "m1", { key: "cl-same" })));
    expect(new Set(got.map((r) => r.id)).size).toBe(1);
    expect(await db.rendersOf("m1")).toHaveLength(1);
  });

  it("queues in order and leaves out people who went away", async () => {
    await db.addParty(party()); await db.addMember(member());
    for (const [id, seenAt] of [["b", 100], ["a", 100], ["gone", 10]] as const) await db.putRender(render(id, "m1", { seenAt }));
    expect((await db.queue(50)).map((r) => r.id)).toEqual(["b", "a"]);
  });

  it("removes old parties with everything in them", async () => {
    await db.addParty(party()); await db.addMember(member()); await db.addParty({ ...party("p2"), createdAt: party().createdAt + 10 });
    await db.expireParties(party().createdAt + 1);
    expect(await db.party("p1")).toBeNull();
    expect(await db.member("m1")).toBeNull();
    expect(await db.party("p2")).not.toBeNull();
  });

  it("is closed to every other database user, like Supabase's public roles", async () => {
    const sql = connect(process.env.TEST_OWNER_URL!);
    await sql`create role visitor`;
    for (const q of ["select * from coverline.members", "select coverline.take_slot('x', 1, 1, 1)"]) await expect(sql.begin(async (tx) => { await tx`set local role visitor`; await tx.unsafe(q); })).rejects.toMatchObject({ code: "42501" });
    // Even with the door left open, the rows stay hidden.
    await db.addParty(party());
    await sql`grant usage on schema coverline to visitor`; await sql`grant select on coverline.parties to visitor`;
    expect(await sql.begin(async (tx) => { await tx`set local role visitor`; return tx`select 1 from coverline.parties`; })).toHaveLength(0);
    await sql.end();
  });
});
