import { afterEach, describe, expect, it, vi } from "vitest";
import { requireAccess } from "@/lib/server/instance";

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
