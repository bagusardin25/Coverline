import { handle, secretOf } from "@/lib/server/http";
import { service } from "@/lib/server/instance";

export const maxDuration = 60;

export const GET = (req: Request, { params }: { params: Promise<{ id: string }> }) => handle(async () => service().getRender((await params).id, secretOf(req)));
