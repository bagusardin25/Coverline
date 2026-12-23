import { handle } from "@/lib/server/http";
import { service } from "@/lib/server/instance";

export const GET = (_: Request, { params }: { params: Promise<{ token: string }> }) => handle(async () => service().getParty((await params).token));
