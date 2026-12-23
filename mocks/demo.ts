import { planNext } from "@/lib/planner";
import type { CoverageLine, FittingStep, Member, ModelId, Party, Size } from "@/lib/types";
import { judge } from "@/lib/verdict";
import { CATALOG, garment } from "./catalog";
import { simulateMeasurement } from "./simulate";

/** Runs the real check and planner over drawn figures, so the demo can't drift from the logic. */
export function simulateSteps(memberId: string, model: ModelId, line: CoverageLine, startId: string): FittingStep[] {
  const steps: FittingStep[] = [];
  let garmentId = startId;
  let layerId: string | null = null;
  for (let step = 0; ; step++) {
    const reading = simulateMeasurement(garment(garmentId), layerId ? garment(layerId) : null, model), verdicts = judge(reading, line);
    const worn = [...steps.map((s) => ({ garmentId: s.render.garmentId, layerId: s.render.layerId, reading: s.reading })), { garmentId, layerId, reading }];
    const next = planNext({ catalog: CATALOG, garmentId, layerId, line, verdicts, fixes: step, worn });
    steps.push({
      render: { id: `${memberId}-r${step}`, memberId, step, garmentId, layerId, status: "success", source: "simulated", imageUrl: null, latencyMs: null, queuePosition: null, message: null },
      verdicts,
      next,
      reading,
    });
    if (next.action === "swap") garmentId = next.garmentId;
    else if (next.action === "layer") layerId = next.layerId;
    else return steps;
  }
}

const person = (model: ModelId, name: string, size: Size, line: CoverageLine, sharePreview: boolean): Member => ({
  id: `demo-${model}`, name, size, model, line, sharePreview, shareFit: true, ownPhoto: false, steps: simulateSteps(`demo-${model}`, model, line, "sena-midi"),
});

export const DEMO_PARTY: Party = {
  token: "demo",
  title: "Nadia's wedding party",
  garmentId: "sena-midi",
  isDemo: true,
  members: [
    person("maya", "Maya", "L", { arm: 0.26, leg: 0.51, neck: 0.3, hair: false }, true),
    person("aisyah", "Aisyah", "M", { arm: 1, leg: 1, neck: 1, hair: true }, true),
    person("priya", "Priya", "S", { arm: 0.51, leg: 0.6, neck: 0.35, hair: false }, true),
    person("hannah", "Hannah", "XL", { arm: 0.2, leg: 0.6, neck: 0.4, hair: false }, false),
  ],
};
