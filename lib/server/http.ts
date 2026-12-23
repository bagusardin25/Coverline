import { ClothsyError, friendlyMessage } from "clothsy-ai";
import { ZodError, z } from "zod";
import { ApiError } from "@/lib/errors";
import type { ApiErrorCode } from "@/lib/types";

const STATUS: Record<ApiErrorCode, number> = {
  NOT_FOUND: 404, CONSENT_REQUIRED: 403, PERSON_PHOTO_REJECTED: 422, INSUFFICIENT_CREDITS: 402, RATE_LIMITED: 429,
  PHOTO_EXPIRED: 410, PARTY_FULL: 409, ACCESS_CODE: 401, LIVE_OFF: 503, BAD_REQUEST: 400, FAILED: 500,
};

const fail = (code: ApiErrorCode, message: string) => Response.json({ code, message }, { status: STATUS[code], headers: { "cache-control": "no-store" } });

/** Runs a handler and turns every error into one shape the browser understands. */
export async function handle(run: () => Promise<unknown>): Promise<Response> {
  try {
    const out = await run();
    if (out instanceof Response) return out;
    return out === undefined ? new Response(null, { status: 204 }) : Response.json(out, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof ApiError) return fail(e.code, e.message);
    if (e instanceof ZodError || e instanceof SyntaxError) return fail("BAD_REQUEST", "Something in that request wasn't right.");
    if (e instanceof ClothsyError) { console.error("clothsy", e.status, e.code); return fail("FAILED", friendlyMessage(e)); }
    console.error(e);
    return fail("FAILED", "Something went wrong. Please try again.");
  }
}

/** The address a request came from. Vercel sets this header itself, so a visitor can't choose it. */
export const visitorOf = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";

export const secretOf = (req: Request) => req.headers.get("x-member-secret") ?? "";

const share = z.number().min(0).max(1);
const reading = share.nullable(), line = z.object({ arm: share, leg: share, neck: share, hair: z.boolean() });
export const body = {
  party: z.object({ garmentId: z.string().max(40), title: z.string().trim().min(1).max(60) }),
  member: z.object({
    name: z.string().trim().min(1).max(40),
    size: z.enum(["XS", "S", "M", "L", "XL", "XXL"]),
    model: z.enum(["aisyah", "maya", "priya", "hannah"]),
    line,
    sharePreview: z.boolean(),
    // Left out, it counts as a photo of a real person, which needs consent.
    ownPhoto: z.boolean().default(true),
    consent: z.boolean(),
  }),
  change: z.object({ sharePreview: z.boolean().optional(), shareFit: z.boolean().optional(), line: line.optional() }),
  right: z.object({ right: z.boolean() }),
  render: z.object({ garmentId: z.string().max(40), parentRenderId: z.string().max(40).optional() }),
  check: z.object({ arm: reading, leg: reading, neck: reading, hairVisible: z.boolean().nullable(), scarfFrom: reading.optional() }),
};

const MAX_PHOTO = 4 * 1024 * 1024;

/** Reads the photo and trusts its first bytes, not the name or type the browser sent. */
export async function readPhoto(req: Request) {
  const file = (await req.formData()).get("photo");
  if (!(file instanceof Blob)) throw new ApiError("BAD_REQUEST", "Add a photo first.");
  if (file.size > MAX_PHOTO) throw new ApiError("PERSON_PHOTO_REJECTED", "This photo is larger than 4 MB. Try a smaller one.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = bytes[0] === 0xff && bytes[1] === 0xd8 ? "image/jpeg" : bytes[0] === 0x89 && bytes[1] === 0x50 ? "image/png" : null;
  if (!type) throw new ApiError("PERSON_PHOTO_REJECTED", "Use a JPEG or PNG photo.");
  return { bytes, type };
}
