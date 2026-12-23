import { body, handle, visitorOf } from "@/lib/server/http";
import { service } from "@/lib/server/instance";

export const POST = (req: Request, { params }: { params: Promise<{ token: string }> }) => handle(async () => {
  await service().allow("joins", visitorOf(req));
  return service().join((await params).token, body.member.parse(await req.json()));
});
