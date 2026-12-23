import postgres from "postgres";
import type { Note } from "@/lib/proof";
import type { CheckRec, Image, MemberRec, PartyRec, RenderRec, Store } from "./store";

const PARTY = ["id", "tokenHash", "title", "garmentId", "createdAt", "tryons"] as const satisfies (keyof PartyRec)[];
const MEMBER = ["id", "partyId", "secretHash", "name", "size", "model", "line", "sharePreview", "shareFit", "consentAt", "consentVersion", "createdAt", "photo"] as const satisfies (keyof MemberRec)[];
const RENDER = ["id", "memberId", "step", "garmentId", "layerId", "parentId", "key", "status", "clothsyId", "attempts", "createdAt", "startedAt", "polledAt", "finishedAt", "seenAt", "resultUrl", "message", "ms"] as const satisfies (keyof RenderRec)[];
const CHECK = ["renderId", "memberId", "step", "verdicts", "next", "reading"] as const satisfies (keyof CheckRec)[];

const LOCAL = ["localhost", "127.0.0.1", "[::1]"];
export const isLocal = (url: string) => LOCAL.includes(new URL(url).hostname);

/**
 * Settings for Supabase's transaction pooler: it has no prepared statements, and older versions
 * can't take a second query before the first is answered. A few connections serve one warm server.
 */
export function connect(url: string) {
  const u = new URL(url);
  // Vercel's Supabase integration adds options here that Postgres itself doesn't know.
  u.search = "";
  return postgres(u.toString(), {
    max: 3, max_pipeline: 1, prepare: false, fetch_types: false, idle_timeout: 20, connect_timeout: 10, ssl: isLocal(url) ? false : "require", onnotice: false,
    // Times are whole milliseconds, far below what a number can hold.
    types: { ms: { to: 20, from: [20], serialize: String, parse: Number } },
    transform: { column: { to: postgres.fromCamel, from: postgres.toCamel } },
  });
}
export type Sql = ReturnType<typeof connect>;

/** The row this one belongs to is gone. Someone deleted their data while we were working. */
const ownerGone = (e: unknown) => (e as { code?: string } | null)?.code === "23503";
const unlessGone = async (write: Promise<unknown>) => { try { await write; } catch (e) { if (!ownerGone(e)) throw e; } };

/** Shared storage, so every server and every phone sees the same party. */
export class PostgresStore implements Store {
  private readonly sql: Sql;
  constructor(sql: Sql) { this.sql = sql; }

  async addParty(p: PartyRec) { const { sql } = this; await sql`insert into coverline.parties ${sql(p, ...PARTY)}`; }
  async partyByToken(tokenHash: string) { const { sql } = this; return one(await sql<PartyRec[]>`select ${sql(PARTY)} from coverline.parties where token_hash = ${tokenHash}`); }
  async party(id: string) { const { sql } = this; return one(await sql<PartyRec[]>`select ${sql(PARTY)} from coverline.parties where id = ${id}`); }
  async expireParties(before: number) {
    const { sql } = this;
    await sql`delete from coverline.parties where created_at < ${before}`;
    await sql`delete from coverline.slots where at < ${before}`;
  }

  async members(partyId: string) { const { sql } = this; return [...(await sql<MemberRec[]>`select ${sql(MEMBER)} from coverline.members where party_id = ${partyId} order by created_at, seq`)]; }
  async member(id: string) { const { sql } = this; return one(await sql<MemberRec[]>`select ${sql(MEMBER)} from coverline.members where id = ${id}`); }
  async addMember(m: MemberRec) {
    const { sql } = this;
    await sql`insert into coverline.members ${sql({ ...m, line: sql.json({ ...m.line }), photo: m.photo && sql.json(m.photo) }, ...MEMBER)}`;
  }
  async updateMember(id: string, change: Partial<Pick<MemberRec, "photo" | "sharePreview" | "shareFit" | "line">>) {
    const { sql } = this;
    if (change.photo !== undefined) await sql`update coverline.members set photo = ${change.photo && sql.json(change.photo)} where id = ${id}`;
    if (change.sharePreview !== undefined) await sql`update coverline.members set share_preview = ${change.sharePreview} where id = ${id}`;
    if (change.line !== undefined) await sql`update coverline.members set line = ${sql.json({ ...change.line })} where id = ${id}`;
    if (change.shareFit !== undefined) await sql`update coverline.members set share_fit = ${change.shareFit} where id = ${id}`;
  }
  async removeMember(id: string) { const { sql } = this; await sql`delete from coverline.members where id = ${id}`; }

  async render(id: string) { const { sql } = this; return one(await sql<RenderRec[]>`select ${sql(RENDER)} from coverline.renders where id = ${id}`); }
  async rendersOf(memberId: string) { const { sql } = this; return [...(await sql<RenderRec[]>`select ${sql(RENDER)} from coverline.renders where member_id = ${memberId} order by created_at, seq`)]; }
  async queue(seenSince: number) { const { sql } = this; return [...(await sql<RenderRec[]>`select ${sql(RENDER)} from coverline.renders where status = 'queued' and seen_at >= ${seenSince} order by created_at, seq`)]; }
  async addRender(r: RenderRec) {
    const { sql } = this;
    await unlessGone(sql`insert into coverline.renders ${sql(r, ...RENDER)} on conflict (member_id, key) do nothing`);
    return one(await sql<RenderRec[]>`select ${sql(RENDER)} from coverline.renders where member_id = ${r.memberId} and key = ${r.key}`) ?? r;
  }
  async putRender(r: RenderRec) {
    const { sql } = this;
    await unlessGone(sql`insert into coverline.renders ${sql(r, ...RENDER)} on conflict (id) do update set ${sql(r, "status", "clothsyId", "attempts", "startedAt", "polledAt", "finishedAt", "seenAt", "resultUrl", "message", "ms")}`);
  }

  async checksOf(memberId: string) { const { sql } = this; return [...(await sql<CheckRec[]>`select ${sql(CHECK)} from coverline.checks where member_id = ${memberId} order by step`)]; }
  async putCheck(c: CheckRec) {
    const { sql } = this, verdicts = sql.json({ ...c.verdicts }), next = sql.json({ ...c.next }), reading = c.reading && sql.json({ ...c.reading });
    await unlessGone(sql`insert into coverline.checks ${sql({ ...c, verdicts, next, reading }, ...CHECK)} on conflict (render_id) do update set step = ${c.step}, verdicts = ${verdicts}, next = ${next}, reading = ${reading}`);
  }
  async clearChecks(memberId: string) { const { sql } = this; await sql`delete from coverline.checks where member_id = ${memberId}`; }

  async image(renderId: string): Promise<Image | null> {
    const { sql } = this, row = one(await sql<{ bytes: Uint8Array; type: string }[]>`select bytes, type from coverline.images where render_id = ${renderId}`);
    return row && { bytes: new Uint8Array(row.bytes), type: row.type };
  }
  async putImage(renderId: string, { bytes, type }: Image) {
    const { sql } = this, data = Buffer.from(bytes);
    await unlessGone(sql`insert into coverline.images (render_id, bytes, type) values (${renderId}, ${data}, ${type}) on conflict (render_id) do update set bytes = excluded.bytes, type = excluded.type`);
  }

  async claim(renderId: string, until: number, now: number) { const { sql } = this; return (await sql`update coverline.renders set claimed_until = ${until} where id = ${renderId} and claimed_until <= ${now} returning id`).length > 0; }
  async release(renderId: string) { const { sql } = this; await sql`update coverline.renders set claimed_until = 0 where id = ${renderId}`; }
  async takeSlot(bucket: string, limit: number, windowMs: number, now: number) { const { sql } = this; return !!one(await sql<{ ok: boolean }[]>`select coverline.take_slot(${bucket}, ${limit}, ${windowMs}, ${now}) as ok`)?.ok; }
  async takeTryon(partyId: string, limit: number) { const { sql } = this; return (await sql`update coverline.parties set tryons = tryons + 1 where id = ${partyId} and tryons < ${limit} returning id`).length > 0; }
  async returnTryon(partyId: string) { const { sql } = this; await sql`update coverline.parties set tryons = tryons - 1 where id = ${partyId} and tryons > 0`; }

  async addNote(n: Note) { const { sql } = this; await sql`insert into coverline.notes (id, kind, at, data) values (${n.id}, ${n.kind}, ${n.at}, ${sql.json({ ...n.data })}) on conflict (id) do nothing`; }
  async putNote(n: Note) { const { sql } = this; await sql`insert into coverline.notes (id, kind, at, data) values (${n.id}, ${n.kind}, ${n.at}, ${sql.json({ ...n.data })}) on conflict (id) do update set at = excluded.at, data = excluded.data`; }
  async rateNote(id: string, right: boolean) { const { sql } = this; await sql`update coverline.notes set data = data || ${sql.json({ right })} where id = ${id} and kind = 'answer'`; }
  async notes() { const { sql } = this; return [...(await sql<Note[]>`select id, kind, at, data from coverline.notes order by at desc limit 5000`)]; }
}

const one = <T>(rows: readonly T[]): T | null => (rows[0] ? { ...rows[0] } : null);
