import { createHash, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Clothsy } from "clothsy-ai";
import { ApiError } from "@/lib/errors";
import { storeFor } from "@/mocks/catalog";
import { MODELS } from "@/mocks/people";
import { FittingService } from "./fitting-service";
import { connect, PostgresStore } from "./postgres-store";
import { MemoryStore } from "./store";

const held = globalThis as typeof globalThis & { __coverline?: FittingService };

/** Ours, or the name Vercel's Supabase integration uses. */
const databaseUrl = () => process.env.DATABASE_URL || process.env.POSTGRES_URL;

/**
 * Live try-on needs a key and, in production, a database and a code. Memory only suits one process, and a public
 * site has many, so a party would vanish between two phones.
 */
export function liveReady(): boolean {
  if (!process.env.CLOTHSY_API_KEY) return false;
  return process.env.NODE_ENV !== "production" || (!!databaseUrl() && !!process.env.LIVE_ACCESS_CODE);
}

/** One service per server process. */
export function service(): FittingService {
  if (!liveReady()) throw new ApiError("LIVE_OFF", "Live try-on isn't switched on here. The demo party still works.");
  const url = databaseUrl();
  return (held.__coverline ??= new FittingService({
    store: url ? new PostgresStore(connect(url)) : new MemoryStore(),
    clothsy: new Clothsy(),
    catalog: storeFor(true),
    borrowed: async () => Promise.all(Object.values(MODELS).flatMap((m) => (m.photo ? [readFile(path.join(process.cwd(), "public", m.photo)).then((b) => createHash("sha256").update(b).digest("hex"))] : []))),
    creditReserve: Number(process.env.CLOTHSY_CREDIT_RESERVE ?? 2),
    loadGarmentPhoto: async (g) => {
      if (!g.photo) throw new ApiError("BAD_REQUEST", `${g.name} has no product photo yet.`);
      const bytes = await readFile(path.join(process.cwd(), "public", g.photo));
      return { bytes: new Uint8Array(bytes), type: g.photo.endsWith(".png") ? "image/png" : "image/jpeg" };
    },
  }));
}

/**
 * Starting a live party needs the code, because everyone invited to it spends our credits.
 * People who join don't need it: the party link is their pass, and each party has its own limits.
 */
export function requireAccess(req: Request) {
  const code = process.env.LIVE_ACCESS_CODE;
  if (!code) {
    // Forgetting to set a code must not open the account to everyone.
    if (process.env.NODE_ENV === "production") throw new ApiError("LIVE_OFF", "Live try-on isn't open right now. The demo party still works.");
    return;
  }
  const hash = (v: string) => createHash("sha256").update(v).digest();
  if (!timingSafeEqual(hash(req.headers.get("x-access-code") ?? ""), hash(code))) throw new ApiError("ACCESS_CODE", "That try-on code didn't work. Check it and try again.");
}
