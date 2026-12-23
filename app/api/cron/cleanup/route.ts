import { ApiError } from "@/lib/errors";
import { handle } from "@/lib/server/http";
import { service } from "@/lib/server/instance";

export const dynamic = "force-dynamic";

/** Vercel calls this once a day with CRON_SECRET (see vercel.json). It also keeps a free Supabase project awake. */
export const GET = (req: Request) => handle(async () => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) throw new ApiError("ACCESS_CODE", "Not allowed.");
  await service().cleanUp();
  return { ok: true };
});
