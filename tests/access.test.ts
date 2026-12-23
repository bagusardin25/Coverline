import { afterEach, describe, expect, it, vi } from "vitest";
import { liveReady, requireAccess } from "@/lib/server/instance";

const ask = (code?: string) => () => requireAccess(new Request("https://coverline.test", { headers: code ? { "x-access-code": code } : {} }));
afterEach(() => vi.unstubAllEnvs());

describe("the live try-on code", () => {
  it("keeps live try-on shut in production when no code was set", () => {
    vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("LIVE_ACCESS_CODE", "");
    expect(ask()).toThrow(/isn't open/);
    expect(ask("anything")).toThrow(/isn't open/);
  });
  it("lets only the right code through", () => {
    vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("LIVE_ACCESS_CODE", "a-test-code");
    expect(ask()).toThrow(/didn't work/);
    expect(ask("a-test-cod")).toThrow(/didn't work/);
    expect(ask("a-test-code")).not.toThrow();
  });
  it("needs no code on a developer's own machine", () => {
    vi.stubEnv("NODE_ENV", "development"); vi.stubEnv("LIVE_ACCESS_CODE", "");
    expect(ask()).not.toThrow();
  });
});

describe("when live try-on is on", () => {
  const set = (env: Record<string, string>) => { for (const k of ["NODE_ENV", "CLOTHSY_API_KEY", "DATABASE_URL", "POSTGRES_URL", "LIVE_ACCESS_CODE"]) vi.stubEnv(k, env[k] ?? ""); };
  const all = { NODE_ENV: "production", CLOTHSY_API_KEY: "k", DATABASE_URL: "postgres://x", LIVE_ACCESS_CODE: "c" };
  it("needs a key, a database and a code in production", () => {
    set(all); expect(liveReady()).toBe(true);
    for (const missing of ["CLOTHSY_API_KEY", "DATABASE_URL", "LIVE_ACCESS_CODE"]) { set({ ...all, [missing]: "" }); expect(liveReady(), missing).toBe(false); }
    set({ ...all, DATABASE_URL: "", POSTGRES_URL: "postgres://x" }); expect(liveReady()).toBe(true);
  });
  it("runs from memory on a developer's own machine", () => { set({ NODE_ENV: "development", CLOTHSY_API_KEY: "k" }); expect(liveReady()).toBe(true); });
});
