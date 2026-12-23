"use client";

import { useEffect, useRef, useState } from "react";
import { explain, outfitName } from "@/lib/parts";
import { planNext } from "@/lib/planner";
import type { CoverageLine, LimbPart, Member } from "@/lib/types";
import { judge, overall } from "@/lib/verdict";
import { CATALOG, garment } from "@/mocks/catalog";
import { DEMO_PARTY } from "@/mocks/demo";
import { simulateMeasurement } from "@/mocks/simulate";
import { Reveal } from "./Reveal";
import { Figure3D, Stage3D } from "./Stage3D";
import { LineControls } from "./LineControls";
import { SimulatedTag, VerdictChip } from "./ui";

interface Person { member: Member; line: CoverageLine; dressId: string; layerId: string | null; fixes: number; busy: boolean }

const START = DEMO_PARTY.garmentId;
const fresh = (member: Member): Person => ({ member, line: member.line, dressId: START, layerId: null, fixes: 0, busy: false });

/** The product in one screen: drag a line, see what shows, fix it. */
export function HeroFitting() {
  const [people, setPeople] = useState(() => DEMO_PARTY.members.map(fresh));
  const [selected, setSelected] = useState("demo-aisyah");
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const patch = (id: string, change: (p: Person) => Person) => setPeople((all) => all.map((p) => (p.member.id === id ? change(p) : p)));
  const read = (p: Person) => judge(simulateMeasurement(garment(p.dressId), p.layerId ? garment(p.layerId) : null, p.member.model), p.line);

  const active = people.find((p) => p.member.id === selected)!;
  const verdicts = read(active);
  const state = overall(verdicts);
  const plan = planNext({ catalog: CATALOG, garmentId: active.dressId, layerId: active.layerId, line: active.line, verdicts, fixes: active.fixes });
  const name = active.member.name;

  const setLine = (part: LimbPart, value: number) => patch(selected, (p) => ({ ...p, line: { ...p.line, [part]: value }, fixes: 0 }));

  function fix() {
    if (plan.action !== "swap" && plan.action !== "layer") return;
    const id = selected;
    patch(id, (p) => ({ ...p, busy: true }));
    timers.current.push(setTimeout(() => patch(id, (p) => ({
      ...p, busy: false, fixes: p.fixes + 1, dressId: plan.garmentId, layerId: plan.action === "layer" ? plan.layerId : null,
    })), 1300));
  }

  const parts: LimbPart[] = active.line.hair ? ["arm", "leg"] : ["arm", "leg", "neck"];
  const changed = active.dressId !== START || active.layerId !== null;

  return (
    <section aria-labelledby="try" className="relative z-10 bg-stage">
      <Stage3D>
        <div className="px-3 pt-14 sm:px-8 lg:px-12 lg:pt-16">
          <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4 px-2 sm:px-0">
            <Reveal><h2 id="try" className="text-[clamp(2.3rem,4.4vw,4rem)]">Drag a line, see what shows</h2></Reveal>
            <SimulatedTag className="mb-2" />
          </div>
          <div className="mx-auto mt-4 grid max-w-[1500px] grid-cols-4 gap-x-1 sm:gap-x-4">
            {people.map((p) => {
              const v = read(p), on = p.member.id === selected;
              return (
                <div key={p.member.id} className="relative min-w-0 text-center">
                  <div className="relative">
                    <Figure3D
                      model={p.member.model} dress={garment(p.dressId)} layer={p.layerId ? garment(p.layerId) : null} line={p.line} verdicts={v}
                      onLineChange={on && !p.busy ? setLine : undefined}
                      label={`3D figure of ${p.member.name} in ${outfitName(garment(p.dressId), p.layerId ? garment(p.layerId) : null)}. ${explain(p.member.name, v)}`}
                      className="mx-auto w-full lg:!aspect-auto lg:h-[min(56vh,620px)]"
                    />
                    {p.busy ? <span aria-hidden className="scan" /> : null}
                  </div>
                  <button
                    type="button" aria-pressed={on} onClick={() => setSelected(p.member.id)}
                    className={`group relative mt-2 flex min-h-[82px] w-full flex-col items-center justify-start gap-1.5 pt-3 transition-opacity duration-500 ${on ? "" : "opacity-80 hover:opacity-100"}`}
                  >
                    <span aria-hidden className={`absolute inset-x-0 top-0 h-px origin-center bg-ink transition-transform duration-700 ease-[var(--ease-draw)] ${on ? "scale-x-100" : "scale-x-0 group-hover:scale-x-[0.3]"}`} />
                    <span className="font-display text-[1.25rem] leading-tight sm:text-[1.7rem]">{p.member.name}</span>
                    <VerdictChip verdict={overall(v)} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </Stage3D>

      <div className="border-t border-rule bg-paper">
        <div className="mx-auto grid max-w-[1500px] gap-x-14 gap-y-7 px-5 py-8 sm:px-8 md:grid-cols-2 lg:grid-cols-[5fr_6fr_auto] lg:items-center lg:px-12">
          <div>
            <p className="font-display text-[1.6rem] leading-tight">{outfitName(garment(active.dressId), active.layerId ? garment(active.layerId) : null)} on {name}</p>
            <p aria-live="polite" className="mt-2 min-h-[3em] max-w-[44ch] text-ink-soft">{active.busy ? "Rendering the new outfit and checking it again." : explain(name, verdicts)}</p>
          </div>
          <div className={parts.length > 2 ? "grid gap-x-8 sm:grid-cols-3 [&>div]:contents" : "grid gap-x-8 sm:grid-cols-2 [&>div]:contents"}><LineControls line={active.line} parts={parts} verdicts={verdicts} onChange={setLine} owner={name} /></div>
          <div className="md:col-span-2 lg:col-span-1 lg:w-[13.5rem] lg:text-right">
            {state === "covered" && !active.busy ? (
              changed ? <button type="button" className="btn btn-secondary" onClick={() => patch(selected, (p) => fresh(p.member))}>Start {name} over</button> : <p className="text-ink-soft lg:text-left">Drag a line on {name} to change what counts.</p>
            ) : plan.action === "stop" ? (
              <p className="font-medium lg:text-left">{plan.reason}</p>
            ) : (
              <button type="button" className="btn btn-primary" disabled={active.busy} onClick={fix}>{active.busy ? "Fixing…" : "Fix this outfit"}</button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
