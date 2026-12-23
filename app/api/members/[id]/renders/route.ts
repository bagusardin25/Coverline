import { body, handle, secretOf } from "@/lib/server/http";
import { service } from "@/lib/server/instance";

export const maxDuration = 60;

export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) => handle(async () => {
  return service().startRender((await params).id, secretOf(req), body.render.parse(await req.json()));
});
