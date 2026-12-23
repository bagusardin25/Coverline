import { handle, readPhoto, secretOf } from "@/lib/server/http";
import { service } from "@/lib/server/instance";

export const maxDuration = 60;

export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) => handle(async () => {
  await service().uploadPhoto((await params).id, secretOf(req), await readPhoto(req));
});
