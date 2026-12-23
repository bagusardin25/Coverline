import { body, handle, secretOf } from "@/lib/server/http";
import { service } from "@/lib/server/instance";

type Ctx = { params: Promise<{ id: string }> };

export const GET = (req: Request, { params }: Ctx) => handle(async () => service().mine((await params).id, secretOf(req)));

export const PATCH = (req: Request, { params }: Ctx) =>
  handle(async () => service().setSharing((await params).id, secretOf(req), body.sharing.parse(await req.json())));

export const DELETE = (req: Request, { params }: Ctx) => handle(async () => service().remove((await params).id, secretOf(req)));
