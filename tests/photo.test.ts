import { describe, expect, it } from "vitest";
import { fitWithin } from "@/lib/photo";

describe("fitWithin", () => {
  it("shrinks a phone photo and keeps its shape", () => {
    const { w, h } = fitWithin(3024, 4032);
    expect(h).toBe(2048);
    expect(w / h).toBeCloseTo(3 / 4, 3);
  });
  it("never enlarges a small one", () => { expect(fitWithin(900, 1200)).toEqual({ w: 900, h: 1200 }); });
});
