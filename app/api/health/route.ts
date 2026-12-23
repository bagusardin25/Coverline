import { ClothsyError } from "clothsy-ai";
import { handle } from "@/lib/server/http";
import { liveReady, service } from "@/lib/server/instance";

export const dynamic = "force-dynamic";

/** `live` is true only when Clothsy accepts our key, so the site never offers a try-on it can't make. */
export const GET = () => handle(async () => {
  const off = { ok: true, live: false, credits: null };
  if (!liveReady()) return off;
  try { return { ok: true, live: true, credits: await service().creditsLeft() }; }
  catch (e) { if (!(e instanceof ClothsyError)) throw e; console.error("clothsy", e.status, e.code); return off; }
});
