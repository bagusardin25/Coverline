import { handle, secretOf } from "@/lib/server/http";
import { service } from "@/lib/server/instance";

/** Sends the bytes exactly as Clothsy made them, so the AI content label stays inside. */
export const GET = (req: Request, { params }: { params: Promise<{ id: string }> }) => handle(async () => {
  const token = new URL(req.url).searchParams.get("t") ?? undefined;
  const image = await service().getImage((await params).id, { secret: secretOf(req) || undefined, token });
  return new Response(Buffer.from(image.bytes), { headers: { "content-type": image.type, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
});
