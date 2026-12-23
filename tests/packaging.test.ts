import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import config from "@/next.config";
import { CATALOG } from "@/mocks/catalog";
import { MODELS } from "@/mocks/people";

/** On a laptop every file is always there. On Vercel the server only gets what the build packs for it. */
describe("files the server reads", () => {
  const packed = Object.values(config.outputFileTracingIncludes ?? {}).flat(), left = Object.values(config.outputFileTracingExcludes ?? {}).flat();
  const read = [...CATALOG.flatMap((g) => g.photo ?? []), ...Object.values(MODELS).flatMap((m) => m.photo ?? [])];
  it.each(read)("%s is packed with it", (file) => {
    const folder = `./public${file.slice(0, file.lastIndexOf("/"))}/**`;
    expect(existsSync(`public${file}`)).toBe(true);
    expect(packed).toContain(folder);
    expect(left).not.toContain(folder);
  });
});
