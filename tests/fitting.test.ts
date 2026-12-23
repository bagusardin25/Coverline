import { describe, expect, it } from "vitest";
import { planNext } from "@/lib/planner";
import type { CoverageLine, ModelId } from "@/lib/types";
import { judge, limbVerdict, overall } from "@/lib/verdict";
import { CATALOG, garment } from "@/mocks/catalog";
import { simulateMeasurement } from "@/mocks/simulate";

const check = (dressId: string, line: CoverageLine, model: ModelId, layerId: string | null = null) =>
  judge(simulateMeasurement(garment(dressId), layerId ? garment(layerId) : null, model), line);

const plan = (garmentId: string, line: CoverageLine, model: ModelId, fixes = 0) =>
  planNext({ catalog: CATALOG, garmentId, layerId: null, line, verdicts: check(garmentId, line, model), fixes });

describe("limbVerdict", () => {
  it("moves from covered to close to short as the gap grows", () => {
    expect(limbVerdict(0.7, 0.6)).toBe("covered");
    expect(limbVerdict(0.7, 0.75)).toBe("close");
    expect(limbVerdict(0.7, 0.9)).toBe("short");
  });
  it("never guesses when the photo could not be read", () => {
    expect(limbVerdict(null, 0)).toBe("cant_tell");
  });
});

describe("judge", () => {
  it("only looks at hair when the person asked for it", () => {
    const m = { arm: 1, leg: 1, neck: 1, hairVisible: true };
    expect(overall(judge(m, { arm: 0, leg: 0, neck: 0, hair: false }))).toBe("covered");
    expect(judge(m, { arm: 0, leg: 0, neck: 0, hair: true }).hair).toBe("short");
  });
});

describe("planNext", () => {
  const wristAnkle: CoverageLine = { arm: 1, leg: 1, neck: 1, hair: true };

  it("swaps to a longer cut of the same dress, and that cut passes", () => {
    const next = plan("sena-midi", wristAnkle, "aisyah");
    expect(next).toMatchObject({ action: "swap", garmentId: "sena-long" });
    expect(overall(check("sena-long", wristAnkle, "aisyah"))).toBe("covered");
  });
  it("picks the cut that adds the least when several would pass", () => {
    const next = plan("sena-midi", { arm: 0.75, leg: 0.6, neck: 0.3, hair: false }, "priya");
    expect(next).toMatchObject({ action: "swap", garmentId: "sena-sleeve" });
  });
  it("layers when no cut of the dress reaches the wrist", () => {
    const next = plan("livia-column", { arm: 1, leg: 0.9, neck: 0.4, hair: false }, "hannah");
    expect(next).toMatchObject({ action: "layer", layerId: "nila-jacket" });
  });
  it("stops instead of pretending when the store has nothing", () => {
    expect(plan("marga-wrap", { arm: 0.5, leg: 0.5, neck: 1, hair: false }, "maya").action).toBe("stop");
  });
  it("stops after two fixes and when the preview can't be read", () => {
    expect(plan("sena-midi", wristAnkle, "aisyah", 2).action).toBe("stop");
    const unread = judge({ arm: null, leg: 1, neck: 1, hairVisible: false }, wristAnkle);
    expect(planNext({ catalog: CATALOG, garmentId: "sena-midi", layerId: null, line: wristAnkle, verdicts: unread, fixes: 0 }).action).toBe("stop");
  });
});
