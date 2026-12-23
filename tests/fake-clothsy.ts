import { Clothsy } from "clothsy-ai";

interface Job { id: string; key: string; body: { personImageUrl?: string; personImageId?: string; garmentImageId?: string; title?: string; consent: boolean }; startedAt: number; fails: boolean }

const HOST = "https://api.clothsyai.fabricvton.com";
export const RESULT_BYTES = new Uint8Array([0xff, 0xd8, 0x01, 0x02, 0x03, 0xff, 0xd9]);

/**
 * In-memory Clothsy API that follows the public docs: idempotency keys, one credit
 * per finished try-on, refunds, 24-hour ids, and the stricter per-minute limits.
 */
export class FakeClothsy {
  now = Date.parse("2026-12-24T03:00:00Z");
  credits = 100;
  renderMs = 18_000;
  jobs: Job[] = [];
  uploads = new Map<string, number>();
  seen = { start: [] as number[], poll: [] as number[], upload: [] as number[] };
  limited = 0;
  /** Answers to hand out before behaving normally. */
  nextStartErrors: { status: number; code: string }[] = [];
  failNext = 0;
  rejectUpload = false;
  resultHost = HOST;
  /** Something that happens while we wait for an answer. */
  beforeResult: (() => Promise<void>) | null = null;
  beforeUpload: (() => Promise<void>) | null = null;

  tick(ms: number) { this.now += ms; }

  client() { return new Clothsy({ apiKey: "clothsy_live_test", fetch: this.fetch, maxRetries: 0 }); }

  private slot(kind: "start" | "poll" | "upload", limit: number) {
    const list = (this.seen[kind] = this.seen[kind].filter((t) => t > this.now - 60_000));
    if (list.length >= limit) { this.limited++; return false; }
    list.push(this.now);
    return true;
  }

  fetch = async (input: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(String(input)), route = `${init.method ?? "GET"} ${url.pathname.replace("/api/v1", "")}`;
    const err = (status: number, code: string) => Response.json({ error: code, code }, { status, headers: status === 429 ? { "retry-after": "5" } : {} });

    if (route === "GET /account") return Response.json({ credits: this.credits, scope: "account" });
    if (route === "POST /images") {
      if (!this.slot("upload", 30)) return err(429, "RATE_LIMITED");
      await this.beforeUpload?.();
      if (this.rejectUpload) return err(422, "PERSON_PHOTO_REJECTED");
      const id = `img_${this.uploads.size + 1}`, until = this.now + 24 * 3_600_000;
      this.uploads.set(id, until);
      return Response.json({ id, expiresAt: new Date(until).toISOString() }, { status: 201 });
    }
    if (route === "POST /tryons") {
      const key = new Headers(init.headers).get("idempotency-key") ?? "";
      const body = JSON.parse(String(init.body)) as Job["body"];
      if (!/^[A-Za-z0-9_-]{8,128}$/.test(key)) return err(400, "MISSING_IDEMPOTENCY_KEY");
      if (body.consent !== true) return err(403, "CONSENT_REQUIRED");
      const known = this.jobs.find((j) => j.key === key);
      const queued = this.nextStartErrors.shift();
      if (known) return Response.json({ id: known.id, status: this.now - known.startedAt < this.renderMs ? "pending" : "success", pollUrl: `/api/v1/tryons/${known.id}` }, { status: 202 });
      if (queued && queued.code !== "LOST_RESPONSE") return err(queued.status, queued.code);
      if (!this.slot("start", 12)) return err(429, "RATE_LIMITED");
      for (const id of [body.personImageId, body.garmentImageId]) if (id && (this.uploads.get(id) ?? 0) <= this.now) return err(400, "INVALID_IMAGE_ID");
      if (this.credits < 1) return err(402, "INSUFFICIENT_CREDITS");
      this.credits--;
      const job: Job = { id: `job-${this.jobs.length + 1}`, key, body, startedAt: this.now, fails: this.failNext-- > 0 };
      this.jobs.push(job);
      // The try-on started, but the answer never reached us.
      if (queued) return err(503, "UNAVAILABLE");
      return Response.json({ id: job.id, status: "pending", pollUrl: `/api/v1/tryons/${job.id}` }, { status: 202 });
    }
    const job = this.jobs.find((j) => url.pathname.endsWith(`/tryons/${j.id}`));
    if (job) {
      if (!this.slot("poll", 60)) return err(429, "RATE_LIMITED");
      if (this.now - job.startedAt < this.renderMs) return Response.json({ id: job.id, status: "pending", resultUrl: null });
      if (job.fails) {
        this.credits++;
        return Response.json({ id: job.id, status: "failed", resultUrl: null, message: "That try-on did not finish. Your credit has been returned." });
      }
      return Response.json({ id: job.id, status: "success", resultUrl: `${this.resultHost}/i/${job.id}` });
    }
    if (url.pathname.startsWith("/i/")) await this.beforeResult?.();
    if (url.pathname.startsWith("/i/") && this.now - this.jobs.find((j) => url.pathname.endsWith(`/${j.id}`))!.startedAt > 24 * 3_600_000) return err(404, "NOT_FOUND");
    if (url.pathname.startsWith("/i/")) return new Response(RESULT_BYTES, { headers: { "content-type": "image/jpeg" } });
    return err(404, "NOT_FOUND");
  };
}
