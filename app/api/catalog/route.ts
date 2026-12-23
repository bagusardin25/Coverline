import { handle } from "@/lib/server/http";
import { CATALOG } from "@/mocks/catalog";

export const GET = () => handle(async () => CATALOG);
