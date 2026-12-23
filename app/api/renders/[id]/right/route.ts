import { body, handle, secretOf } from "@/lib/server/http";
import { service } from "@/lib/server/instance";

export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  handle(async () => service().rate((await params).id, secretOf(req), body.right.parse(await req.json()).right));
