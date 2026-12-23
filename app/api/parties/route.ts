import { body, handle, visitorOf } from "@/lib/server/http";
import { requireAccess, service } from "@/lib/server/instance";

export const POST = (req: Request) => handle(async () => {
  // Counted before the code is read, so nobody can keep guessing it.
  await service().allow("parties", visitorOf(req));
  requireAccess(req);
  return service().createParty(body.party.parse(await req.json()));
});
