import { createHash, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Clothsy } from "clothsy-ai";
import { ApiError } from "@/lib/errors";
import { CATALOG } from "@/mocks/catalog";
import { FittingService } from "./fitting-service";
import { MemoryStore } from "./store";

const held = globalThis as typeof globalThis & { __coverline?: FittingService };

/** One service per server process. Memory storage only suits a single process, so stage 2 moves it to Postgres. */
export function service(): FittingService {
  if (!process.env.CLOTHSY_API_KEY) throw new ApiError("LIVE_OFF", "Live try-on isn't switched on here. The demo party still works.");
  return (held.__coverline ??= new FittingService({
    store: new MemoryStore(),
    clothsy: new Clothsy(),
    // Clothsy needs a product photo, so a garment without one is never offered as a try-on or a fix.
    catalog: CATALOG.filter((g) => g.photo),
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
