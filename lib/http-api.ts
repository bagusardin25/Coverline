import type { CoverlineApi } from "./api";
import { ApiError } from "./errors";
import type { ApiErrorCode, Member } from "./types";

const SECRETS = "coverline.secrets.v1";
export const ACCESS_CODE_KEY = "coverline.code";

const secrets = (): Record<string, string> => JSON.parse(localStorage.getItem(SECRETS) ?? "{}") as Record<string, string>;
const remember = (id: string, secret: string) => localStorage.setItem(SECRETS, JSON.stringify({ ...secrets(), [id]: secret }));

/** Headers that prove this browser owns the member it's asking about. */
export const ownerHeaders = (memberId: string): Record<string, string> => ({ "x-member-secret": secrets()[memberId] ?? "" });

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, init);
  } catch {
    throw new ApiError("FAILED", "You seem to be offline. Check your connection and try again.");
  }
  if (res.status === 204) return undefined as T;
  const body = (await res.json().catch(() => null)) as (T & { code?: ApiErrorCode; message?: string }) | null;
  if (!res.ok || !body) throw new ApiError(body?.code ?? "FAILED", body?.message ?? "Something went wrong. Please try again.");
  return body;
}

const json = (method: string, body: unknown, headers: Record<string, string> = {}): RequestInit => ({
  method, body: JSON.stringify(body), headers: { "content-type": "application/json", ...headers },
});

/** Which member each render belongs to, so later calls send the right secret. */
const ownerOf = new Map<string, string>();

export const httpApi: CoverlineApi = {
  getCatalog: () => call("/catalog"),
  createParty: async (input) => {
    const { token } = await call<{ token: string }>("/parties", json("POST", input, { "x-access-code": sessionStorage.getItem(ACCESS_CODE_KEY) ?? "" }));
    return { token, organizerPath: `/p/${token}`, memberPath: `/j/${token}` };
  },
  getParty: (token) => call(`/parties/${encodeURIComponent(token)}`),
  addMember: async (token, input) => {
    const { member, secret } = await call<{ member: Member; secret: string }>(`/parties/${encodeURIComponent(token)}/members`, json("POST", input));
    remember(member.id, secret);
    return member;
  },
  getMember: async (memberId) => {
    const m = await call<Member>(`/members/${memberId}`, { headers: ownerHeaders(memberId) });
    for (const s of m.steps) ownerOf.set(s.render.id, memberId);
    return m;
  },
  uploadPhoto: async (memberId, photo) => {
    if (!photo) throw new ApiError("BAD_REQUEST", "Add a photo first.");
    const body = new FormData();
    body.append("photo", photo);
    await call(`/members/${memberId}/photo`, { method: "POST", body, headers: ownerHeaders(memberId) });
  },
  startRender: async (memberId, input) => {
    const r = await call<Awaited<ReturnType<CoverlineApi["startRender"]>>>(`/members/${memberId}/renders`, json("POST", input, ownerHeaders(memberId)));
    ownerOf.set(r.id, memberId);
    return r;
  },
  getRender: (id) => call(`/renders/${id}`, { headers: ownerHeaders(ownerOf.get(id) ?? "") }),
  getImage: async (r) => {
    const res = r.imageUrl ? await fetch(r.imageUrl, { headers: ownerHeaders(r.memberId) }).catch(() => null) : null;
    if (!res?.ok) throw new ApiError("FAILED", "Your try-on is ready, but the picture didn't load. Try again, it won't cost another try-on.");
    return res.blob();
  },
  saveCheck: (id, m) => call(`/renders/${id}/check`, json("POST", m, ownerHeaders(ownerOf.get(id) ?? ""))),
  rate: (id, right) => call(`/renders/${id}/right`, json("POST", { right }, ownerHeaders(ownerOf.get(id) ?? ""))),
  update: (memberId, change) => call(`/members/${memberId}`, json("PATCH", change, ownerHeaders(memberId))),
  deleteMember: (memberId) => call(`/members/${memberId}`, { method: "DELETE", headers: ownerHeaders(memberId) }),
};
