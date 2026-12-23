"use client";

import { useRef, useState } from "react";
import { soft, useScrub } from "@/lib/motion/scrub";
import type { FigureProps } from "@/lib/three/figure";
import { judge } from "@/lib/verdict";
import { garment } from "@/mocks/catalog";
import { DEMO_PARTY } from "@/mocks/demo";
import { simulateMeasurement } from "@/mocks/simulate";
import { Figure3D, Stage3D } from "./Stage3D";
import { SimulatedTag } from "./ui";

const LINE = DEMO_PARTY.members.find((m) => m.model === "aisyah")!.line;
const midi = garment("sena-midi"), long = garment("sena-long");
const read = (g: typeof midi) => judge(simulateMeasurement(g, null, "aisyah"), LINE);
type View = NonNullable<FigureProps["view"]>;

/** Each step sets the scene: what's worn, what's checked, and where the camera stands. On a small screen the menu bar can cover the top of the picture, so `small` keeps her face below it. */
const STEPS: { title: string; text: string; dress: typeof midi | null; line: typeof LINE | null; verdicts: ReturnType<typeof read> | null; view: View; small?: Partial<View> }[] = [
  { title: "Set your line", text: "Drag it on your own photo, on your own phone. Wrists, ankles, neckline: it goes where you want it.", dress: null, line: LINE, verdicts: null, view: { yaw: -0.62, y: 0.9, zoom: 1.06 }, small: { y: 0.915, zoom: 0.92 } },
  { title: "See it on you", text: "Clothsy AI puts the group's dress on your photo.", dress: midi, line: null, verdicts: null, view: { yaw: 0.42, y: 1.16, zoom: 1.62 }, small: { y: 1.2 } },
  { title: "Find what shows", text: "Coverline looks for skin past your line. When it can't tell, it says so.", dress: midi, line: LINE, verdicts: read(midi), view: { yaw: -0.5, y: 0.5, zoom: 1.72 } },
  { title: "Fix and check again", text: "A longer cut or a layer goes on, and the new try-on gets the same check.", dress: long, line: LINE, verdicts: read(long), view: { yaw: 0.2, y: 0.88, zoom: 1.04 }, small: { y: 0.915, zoom: 0.92 } },
];

/** The figure stays put while you scroll: the camera walks around her, and every step changes what she wears. */
export function ScrollStory() {
  const track = useRef<HTMLElement>(null), ticks = useRef<(HTMLSpanElement | null)[]>([]), look = useRef<((v: View) => void) | null>(null);
  const [step, setStep] = useState(0);

  useScrub(track, (p) => {
    const at = p * STEPS.length, i = Math.min(STEPS.length - 1, Math.floor(at * 0.9999)), f = at - i;
    setStep(i);
    ticks.current.forEach((t, k) => { if (t) t.style.transform = `scaleY(${Math.min(1, Math.max(0, at - k))})`; });
    // The camera rests on each step, then glides to the next.
    const small = window.innerWidth < 1024, view = (n: number): View => { const s = STEPS[Math.max(0, Math.min(STEPS.length - 1, n))]!; return small ? { ...s.view, ...s.small } : s.view; };
    const a = view(i), b = view(i + 1), k = soft(Math.min(1, Math.max(0, (f - 0.62) / 0.38))) * 0.5, prev = view(i - 1), j = (1 - soft(Math.min(1, f / 0.38))) * 0.5;
    const mix = (key: keyof View) => a[key] + (b[key] - a[key]) * k + (prev[key] - a[key]) * j;
    look.current?.({ yaw: mix("yaw") + (f - 0.5) * 0.28, y: mix("y"), zoom: mix("zoom") });
  }, { mode: "pin", weight: 0.1 });

  const s = STEPS[step]!;
  return (
    <section ref={track} aria-labelledby="how" className="relative z-10 bg-night text-white" style={{ height: `${STEPS.length * 115}vh` }}>
      <div className="sticky top-0 h-lvh overflow-clip bg-[radial-gradient(90%_50%_at_50%_34%,#523947_0%,transparent_75%)] lg:bg-[radial-gradient(56%_74%_at_72%_46%,#523947_0%,transparent_74%)]">
        {/* svh keeps its height while a phone's address bar slides away, so the canvas isn't made anew on every frame. */}
        <Stage3D className="h-svh [&>div]:h-full">
          <div className="relative grid h-full grid-rows-[minmax(0,1fr)_auto] px-5 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:grid-rows-1 lg:items-center lg:px-12">
            <div className="relative -mx-5 h-full min-h-0 sm:-mx-8 lg:order-2 lg:mx-0">
              <Figure3D model="aisyah" dress={s.dress} line={s.line} verdicts={s.verdicts} control={look} dark label={`3D figure of Aisyah. Step ${step + 1}: ${s.title}`} className="!aspect-auto h-full w-full" />
              <SimulatedTag className="absolute left-5 top-6 !bg-white !text-ink sm:left-8 lg:left-auto lg:right-0 lg:top-auto lg:bottom-10" />
            </div>
            <div className="flex gap-6 pb-10 pt-2 lg:order-1 lg:gap-10 lg:pb-0">
              <div aria-hidden className="grid w-px shrink-0 grid-rows-4 gap-2">{STEPS.map((x, i) => <span key={x.title} className="relative bg-white/25"><span ref={(el) => { ticks.current[i] = el; }} className="absolute inset-0 origin-top scale-y-0 bg-white" /></span>)}</div>
              <div className="min-w-0 flex-1">
                <h2 id="how" className="!font-sans !text-lg !font-medium !tracking-normal text-night-soft">What happens on each phone</h2>
                <ol className="mt-3 grid lg:mt-6">
                  {STEPS.map((x, i) => (
                    <li key={x.title} aria-current={i === step ? "step" : undefined} className={`col-start-1 row-start-1 ${i === step ? "" : "pointer-events-none"}`}>
                      <h3 className="overflow-clip pb-[0.12em] font-display text-[clamp(2.3rem,5.4vw,5.4rem)] leading-[1.02] tracking-[-0.015em]">
                        <span className={`block transition-transform duration-[900ms] ease-[var(--ease-luxe)] ${i === step ? "delay-150" : i < step ? "-translate-y-[115%]" : "translate-y-[115%]"}`}>{x.title}</span>
                      </h3>
                      <p className={`mt-3 min-h-[4.6em] max-w-[36ch] text-lg text-night-soft transition-[opacity,transform] duration-700 ease-[var(--ease-luxe)] lg:mt-5 lg:min-h-0 lg:text-xl ${i === step ? "delay-300" : `opacity-0 ${i < step ? "-translate-y-4" : "translate-y-4"}`}`}>{x.text}</p>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </Stage3D>
      </div>
    </section>
  );
}
