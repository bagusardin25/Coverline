"use client";

import { useEffect, useRef, useState } from "react";
import type { BodyMap } from "@/lib/body-map";
import { explain } from "@/lib/parts";
import type { CoverageLine, LimbPart } from "@/lib/types";
import { judge } from "@/lib/verdict";
import { LineControls } from "./LineControls";
import { Reveal } from "./Reveal";
import { TryOnPhoto } from "./TryOnPhoto";
import { VerdictChip } from "./ui";

/** Three try-ons Clothsy AI made for us, kept exactly as they came, with what our check read from each. */
const LOOKS = [
  { id: "sena-midi", name: "Sena Midi", alt: "A woman in a headscarf wearing a short-sleeved aubergine midi dress" },
  { id: "sena-midi-jacket", name: "+ Nila Jacket", alt: "The same woman in the same dress, with an ivory jacket over it" },
  { id: "sena-long", name: "Sena Long", alt: "The same woman in a long-sleeved, ankle-length dress from the same cloth, closed up to her headscarf" },
] as const;
const PARTS: LimbPart[] = ["arm", "leg", "neck"];

/** The product on a real photo: move a line, and the skin that shows past it is marked. */
export function RealFitting() {
  const [look, setLook] = useState(0), [maps, setMaps] = useState<(BodyMap | null)[]>([]);
  const [line, setLine] = useState<CoverageLine>({ arm: 1, leg: 1, neck: 1, hair: true });
  const box = useRef<HTMLElement>(null), [near, setNear] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => { if (!e?.isIntersecting) return; watch.disconnect(); setNear(true); void Promise.all(LOOKS.map((l) => fetch(`/real/${l.id}.json`).then((r) => r.json() as Promise<BodyMap>))).then(setMaps, () => {}); }, { rootMargin: "600px 0px" });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);

  const map = maps[look] ?? null, verdicts = map ? judge(map.reading, line) : null, set = (part: LimbPart, value: number) => setLine((l) => ({ ...l, [part]: value }));
  return (
    <section ref={box} aria-labelledby="real" className="relative z-10 bg-paper px-5 py-[16vh] sm:px-8 lg:px-12">
      <div className="mx-auto grid max-w-[1320px] items-center gap-x-[7vw] gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="lg:col-start-2 lg:row-start-1 lg:self-end">
          <Reveal><h2 id="real" className="max-w-[9em] scroll-mt-32 text-[clamp(2.6rem,5.2vw,5rem)]">Now on a real photo</h2></Reveal>
          <Reveal delay={120}><p className="mt-6 max-w-[42ch] text-lg text-ink-soft">These are real try-ons from Clothsy AI. Hana wants to be covered to her wrists, ankles and chin. The first dress falls short, a jacket only helps her arms, and the longer cut does it. Drag a line to set your own.</p></Reveal>
        </div>
        <div className="mx-auto w-full max-w-[min(100%,56vh)] lg:col-start-1 lg:row-span-2 lg:row-start-1">
          {near ? <TryOnPhoto before="/models/hana.jpg" beforeName="Before" src={`/real/${LOOKS[look]!.id}.jpg`} alt={LOOKS[look]!.alt} generated map={map} line={line} verdicts={verdicts} onLineChange={set} /> : <div className="aspect-[2/3] bg-stage" />}
        </div>
        <div className="lg:col-start-2 lg:row-start-2 lg:self-start">
          <div role="group" aria-label="Outfit" className="grid grid-cols-3 border border-control sm:inline-grid">
            {LOOKS.map((l, i) => (
              <button key={l.id} type="button" aria-pressed={i === look} onClick={() => setLook(i)} className={`min-h-12 px-2 py-2 text-[0.95rem] font-medium leading-tight transition-colors duration-500 ease-[var(--ease-luxe)] sm:px-7 ${i === look ? "bg-ink text-white" : "hover:bg-stage"}`}>{l.name}</button>
            ))}
          </div>
          <div className="mt-6 flex min-h-7 flex-wrap gap-2">{verdicts ? PARTS.map((p) => <VerdictChip key={p} verdict={verdicts[p]} part={{ arm: "Arms", leg: "Legs", neck: "Neck" }[p]} />) : null}</div>
          <p aria-live="polite" className="mt-3 min-h-[3.1em] max-w-[44ch]">{verdicts ? explain("Hana", verdicts) : ""}</p>
          <div className="mt-2 max-w-[30rem]"><LineControls line={line} verdicts={verdicts} onChange={set} owner="Hana" /></div>
          <p className="mt-6 max-w-[48ch] text-[0.95rem] text-ink-soft">Hana is AI-generated and doesn&apos;t exist.</p>
        </div>
      </div>
    </section>
  );
}
