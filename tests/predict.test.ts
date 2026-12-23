import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { planNext } from "@/lib/planner";
import { bestCuts, onThisPerson, outfitsFor, rankCloths, works } from "@/lib/predict";
import { toPublicParty } from "@/lib/public";
import type { CoverageLine, FittingStep, Garment, Guess, Measurement } from "@/lib/types";
import { judge, overall } from "@/lib/verdict";
import { CATALOG, garment, storeFor } from "@/mocks/catalog";
import { DEMO_PARTY, simulateSteps } from "@/mocks/demo";

const LINE: CoverageLine = { arm: 1, leg: 0.75, neck: 0.4, hair: false };
const step = (garmentId: string, reading: Measurement | null, line: CoverageLine, layerId: string | null = null, n = 0): FittingStep => ({
  render: { id: `r${n}`, memberId: "m", step: n, garmentId, layerId, status: "success", source: "live", imageUrl: null, latencyMs: null, queuePosition: null, message: null },
  verdicts: judge(reading ?? { arm: null, leg: null, neck: null, hairVisible: null }, line), next: { action: "done", reason: "" }, reading,
});
const of = (catalog: Garment[], id: string) => catalog.find((g) => g.id === id)!.covers;
const real = (id: string) => (JSON.parse(readFileSync(`public/real/${id}.json`, "utf8")) as { reading: Measurement }).reading;

describe("what one try-on says about the next", () => {
  it("predicts the second real Clothsy try-on from the first, within 5% of the limb", () => {
    const first = real("sena-midi"), second = real("sena-midi-jacket");
    const { catalog } = onThisPerson(CATALOG, [{ garmentId: "sena-midi", layerId: null, reading: first }]);
    const guess = { arm: Math.max(of(catalog, "sena-midi").arm, of(catalog, "nila-jacket").arm), leg: of(catalog, "sena-midi").leg, neck: of(catalog, "sena-midi").neck };
    for (const p of ["arm", "leg", "neck"] as const) expect(Math.abs(guess[p] - second[p]!)).toBeLessThanOrEqual(0.05);
  });
  it("moves the middle of a limb with the body, and leaves a full-length sleeve at the wrist", () => {
    const { catalog } = onThisPerson(CATALOG, [{ garmentId: "sena-midi", layerId: null, reading: { arm: 0.3, leg: 0.75, neck: 0.45, hairVisible: false } }]);
    expect(of(catalog, "sena-midi").arm).toBeCloseTo(0.3);
    expect(of(catalog, "sena-sleeve")).toMatchObject({ arm: 1 });
    expect(of(catalog, "sena-sleeve").leg).toBeCloseTo(0.75);
    expect(of(catalog, "marga-wrap").arm).toBeLessThan(garment("marga-wrap").covers.arm);
  });
  it("remembers when a full-length sleeve came out short", () => {
    const { catalog } = onThisPerson(CATALOG, [{ garmentId: "sena-sleeve", layerId: null, reading: { arm: 0.9, leg: 0.68, neck: 0.42, hairVisible: false } }]);
    expect(of(catalog, "sena-long").arm).toBeCloseTo(0.9);
  });
  it("never has a longer cut cover less, however odd the readings", () => {
    for (const arm of [0, 0.1, 0.5, 0.97, 1]) for (const long of [0, 0.4, 1]) {
      const { catalog } = onThisPerson(CATALOG, [
        { garmentId: "sena-midi", layerId: null, reading: { arm, leg: 0.7, neck: 0.4, hairVisible: false } }, { garmentId: "sena-long", layerId: null, reading: { arm: long, leg: 1, neck: 0.7, hairVisible: false } },
      ]);
      const order = [...CATALOG].sort((a, b) => a.covers.arm - b.covers.arm).map((g) => of(catalog, g.id).arm);
      order.forEach((v, i) => { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); if (i) expect(v).toBeGreaterThanOrEqual(order[i - 1]! - 1e-9); });
    }
  });
  it("counts a scarf that already covers the neck, for every dress", () => {
    const line = { ...LINE, neck: 1, hair: true }, all = outfitsFor(CATALOG, [step("sena-midi", { arm: 0.3, leg: 0.75, neck: 1, hairVisible: false }, line)], line)!;
    expect(all.find((o) => o.garmentId === "marga-long")!.guess).toBe("likely");
  });
});

describe("outfitsFor", () => {
  const reading = { arm: 0.3, leg: 0.75, neck: 0.45, hairVisible: false };
  it("says what was tried apart from what was worked out", () => {
    const line = { ...LINE, arm: 0.26 }, all = outfitsFor(CATALOG, [step("sena-midi", reading, line)], line)!;
    expect(all[0]).toMatchObject({ garmentId: "sena-midi", guess: "yes" });
    expect(all.filter((o) => o.guess === "yes")).toHaveLength(1);
    expect(all.find((o) => o.garmentId === "sena-sleeve")!.guess).toBe("likely");
  });
  it("adds the jacket only where the sleeves fall short", () => {
    const all = outfitsFor(CATALOG, [step("sena-midi", reading, LINE)], LINE)!;
    expect(all.find((o) => o.garmentId === "sena-midi")).toMatchObject({ layerId: "nila-jacket", guess: "likely" });
    expect(all.find((o) => o.garmentId === "sena-sleeve")).toMatchObject({ layerId: null, guess: "likely" });
  });
  it("trusts a try-on over its own guess", () => {
    const seen = [step("sena-midi", reading, LINE), step("sena-sleeve", { ...reading, arm: 0.8 }, LINE, null, 1)];
    expect(outfitsFor(CATALOG, seen, LINE)!.find((o) => o.garmentId === "sena-sleeve")!.guess).not.toBe("likely");
  });
  it("only says maybe when a part couldn't be read or the reading looks wrong", () => {
    for (const arm of [null, 0.9]) expect(outfitsFor(CATALOG, [step("sena-midi", { ...reading, arm }, LINE)], LINE)!.some((o) => o.guess === "likely")).toBe(false);
  });
  it("has nothing to say without a try-on it can trust", () => {
    const hair = { ...LINE, hair: true };
    expect(outfitsFor(CATALOG, [], LINE)).toBeNull();
    expect(outfitsFor(CATALOG, [step("sena-midi", null, LINE)], LINE)).toBeNull();
    expect(outfitsFor(CATALOG, [step("sena-midi", { ...reading, hairVisible: true }, hair)], hair)).toBeNull();
  });
  it("only suggests garments that can really be tried on in a live party", () => {
    expect(outfitsFor(storeFor(true), [step("sena-midi", reading, LINE)], LINE)!.every((o) => garment(o.garmentId).photo)).toBe(true);
  });
  it("agrees with the check when every dress is then really tried on", () => {
    for (const arm of [0, 0.26, 0.51, 0.76, 1]) for (const leg of [0.25, 0.51, 0.75, 1]) for (const neck of [0, 0.35, 0.62]) {
      const line = { arm, leg, neck, hair: false }, steps = simulateSteps("m", "maya", line, "sena-midi").slice(0, 1);
      for (const o of outfitsFor(CATALOG, steps, line)!) {
        const g = garment(o.garmentId).covers, answer = overall(judge({ arm: Math.max(g.arm, o.layerId ? 1 : 0), leg: g.leg, neck: g.neck, hairVisible: false }, line));
        expect(works(o.guess)).toBe(answer === "covered");
      }
    }
  });
});

describe("the next pick goes by the body", () => {
  it("skips a cut that would fall short on this person", () => {
    const line = { arm: 0.74, leg: 0.6, neck: 0.3, hair: false }, reading = { arm: 0.38, leg: 0.52, neck: 0.22, hairVisible: false }, verdicts = judge(reading, line);
    const store = [...CATALOG, { ...garment("marga-wrap"), id: "marga-three", name: "Marga Three", covers: { arm: 0.76, leg: 0.97, neck: 0.36 } }];
    const plan = (worn?: { garmentId: string; layerId: null; reading: Measurement }[]) => planNext({ catalog: store, garmentId: "marga-wrap", layerId: null, line, verdicts, fixes: 0, worn });
    expect(plan()).toMatchObject({ garmentId: "marga-three" });
    expect(plan([{ garmentId: "marga-wrap", layerId: null, reading }])).toMatchObject({ garmentId: "marga-long" });
  });
});

describe("someone in a headscarf", () => {
  // What the check read for a guest who was told that nothing in the store would do.
  const line: CoverageLine = { arm: 1, leg: 1, neck: 1, hair: true }, reading: Measurement = { arm: 0.3, leg: 0.75, neck: 0.4625, hairVisible: false, scarfFrom: 0.5875 };
  const verdicts = judge(reading, line), worn = [{ garmentId: "sena-midi", layerId: null, reading }];
  it("still sees the bare gap between a low neckline and the scarf", () => {
    expect(verdicts.neck).toBe("short");
    expect(judge({ ...reading, neck: 0.55 }, line).neck).toBe("close");
    expect(judge({ ...reading, neck: 0.57 }, line).neck).toBe("covered");
  });
  it("is offered the dress that reaches the scarf, also in a live party", () => {
    expect(planNext({ catalog: storeFor(true), garmentId: "sena-midi", layerId: null, line, verdicts, fixes: 0, worn })).toMatchObject({ action: "swap", garmentId: "sena-long" });
    expect(outfitsFor(CATALOG, [step("sena-midi", reading, line)], line)!.find((o) => o.garmentId === "sena-long")!.guess).toBe("likely");
  });
  it("was right about the real Sena Long before it was made", () => {
    const first = real("sena-midi"), before = outfitsFor(CATALOG, [step("sena-midi", first, line)], line)!.find((o) => o.garmentId === "sena-long")!;
    expect(before).toMatchObject({ guess: "likely", layerId: null });
    expect(overall(judge(real("sena-long"), line))).toBe("covered");
    expect(overall(judge(first, line))).toBe("short");
    // The jacket only ever helped the arms.
    expect(judge(real("sena-midi-jacket"), line)).toMatchObject({ arm: "covered", leg: "short", neck: "short" });
  });
  it("agrees with what we read from the real try-on", () => {
    expect(real("sena-midi").scarfFrom).toBeCloseTo(real("sena-midi-jacket").scarfFrom!, 1);
    expect(real("sena-midi").scarfFrom!).toBeGreaterThan(real("sena-midi").neck!);
  });
  it("doesn't help someone without one, and says which part falls short", () => {
    const bare = { ...reading, scarfFrom: null }, v = judge(bare, { ...line, hair: false });
    const next = planNext({ catalog: CATALOG, garmentId: "sena-midi", layerId: null, line: { ...line, hair: false }, verdicts: v, fixes: 0, worn: [{ ...worn[0]!, reading: bare }] });
    expect(next).toEqual({ action: "stop", reason: "Nothing in this cloth covers your neck that far." });
  });
});

describe("a cloth for the whole group", () => {
  const members = toPublicParty(DEMO_PARTY, CATALOG).members;
  it("puts the cloth that suits the most people first", () => {
    const ranked = rankCloths(members);
    expect(ranked.map((c) => c.works)).toEqual([...ranked.map((c) => c.works)].sort((a, b) => b - a));
    expect(ranked[0]).toMatchObject({ family: "sena", works: 4 });
    expect(ranked[0]!.people.every((p) => p.fit.guess === "yes")).toBe(true);
  });
  it("leaves out anyone who isn't counted, and copes with nobody", () => {
    expect(rankCloths(members.map((m, i) => (i ? m : { ...m, fits: null })))[0]!.people).toHaveLength(3);
    expect(rankCloths([])).toEqual([]);
  });
  it("offers one cut per cloth", () => {
    const m = DEMO_PARTY.members[1]!, cuts = bestCuts(CATALOG, m.steps, m.line)!;
    expect(cuts.map((c) => c.family)).toEqual(["sena", "livia", "marga"]);
    expect(cuts.every((c) => (["yes", "likely", "maybe", "no"] as Guess[]).includes(c.guess))).toBe(true);
  });
});
