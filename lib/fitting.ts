import type { CoverlineApi } from "./api";
import type { FittingStep, Measurement, Member, Render } from "./types";

export type FittingEvent =
  | { phase: "waiting" | "rendering"; step: number; render: Render }
  | { phase: "checking"; step: number; render: Render }
  | { phase: "step"; step: number; result: FittingStep };

export const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const id = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => { clearTimeout(id); reject(signal.reason); }, { once: true });
  });

/** Render, check, fix, repeat. The same loop runs on mock data and on Clothsy. */
export async function runFitting(input: {
  api: CoverlineApi;
  member: Member;
  garmentId: string;
  measure: (render: Render) => Promise<Measurement>;
  onEvent: (e: FittingEvent) => void;
  pollMs: number;
  signal?: AbortSignal;
}): Promise<FittingStep[]> {
  const { api, member, measure, onEvent, pollMs, signal } = input;
  const steps: FittingStep[] = [];
  let garmentId = input.garmentId;
  let parentRenderId: string | undefined;

  for (let step = 0; ; step++) {
    const began = Date.now();
    let render = await api.startRender(member.id, { garmentId, parentRenderId });
    while (render.status === "queued" || render.status === "rendering") {
      onEvent({ phase: render.status === "queued" ? "waiting" : "rendering", step, render });
      // On a busy evening this can take a quarter of an hour. After two minutes there's no need to ask so often.
      await sleep(Date.now() - began > 120_000 ? pollMs * 3 : pollMs, signal);
      render = await api.getRender(render.id);
    }
    if (render.status === "failed") throw new Error(render.message ?? "The try-on did not finish.");

    onEvent({ phase: "checking", step, render });
    const reading = await measure(render), { verdicts, next } = await api.saveCheck(render.id, reading);
    const result: FittingStep = { render, verdicts, next, reading };
    steps.push(result);
    onEvent({ phase: "step", step, result });

    if (next.action === "swap") { garmentId = next.garmentId; parentRenderId = undefined; }
    else if (next.action === "layer") { garmentId = next.layerId; parentRenderId = render.id; }
    else return steps;
  }
}
