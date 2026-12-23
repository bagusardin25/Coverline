"use client";

import Link from "next/link";
import { useRef } from "react";
import { useScrub } from "@/lib/motion/scrub";
import { money, stopName } from "@/lib/parts";
import type { Garment } from "@/lib/types";
import { DRESSES, STORE_NAME } from "@/mocks/catalog";
import { Cast } from "./Cast";

export const cut = (g: Garment) => `${g.covers.arm < 0.04 ? "Thin straps" : `Sleeves to the ${stopName("arm", g.covers.arm).toLowerCase()}`}, hem at the ${stopName("leg", g.covers.leg).toLowerCase()}`;

/** The shop, as a wall you walk past: scrolling down moves it sideways. On a phone you swipe it. */
export function Collection() {
  const track = useRef<HTMLElement>(null), rail = useRef<HTMLDivElement>(null), bar = useRef<HTMLSpanElement>(null);
  const far = () => Math.max(0, rail.current!.scrollWidth - rail.current!.clientWidth);
  const wide = () => window.matchMedia("(min-width: 1024px)").matches;
  useScrub(track, (p) => {
    const r = rail.current!;
    if (!wide()) { r.style.transform = ""; return; }
    r.style.transform = `translate3d(${-p * far()}px,0,0)`;
    if (bar.current) bar.current.style.transform = `scaleX(${p})`;
    // Each picture sits a little deeper than its frame.
    for (const f of r.querySelectorAll<HTMLElement>("[data-deep]")) { const b = f.parentElement!.getBoundingClientRect(); f.style.transform = `translate3d(${((b.left + b.width / 2) / window.innerWidth - 0.5) * -5}%,0,0) scale(1.09)`; }
  }, { mode: "pin", weight: 0.11 });

  /** Tabbing to a dress that's off screen brings it into view. */
  const reach = (e: React.FocusEvent<HTMLAnchorElement>) => {
    if (!wide() || !e.currentTarget.matches(":focus-visible")) return;
    const t = track.current!, x = e.currentTarget.offsetLeft - window.innerWidth * 0.3, p = Math.min(1, Math.max(0, x / far()));
    window.scrollTo({ top: t.offsetTop + p * (t.offsetHeight - window.innerHeight) });
  };

  return (
    <section ref={track} aria-labelledby="collection" className="relative z-10 bg-paper lg:h-[330vh]">
      <div className="overflow-clip py-24 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:justify-center lg:py-0">
        <div ref={rail} className="flex snap-x snap-mandatory scroll-px-5 gap-4 overflow-x-auto px-5 pb-4 [scrollbar-width:none] sm:scroll-px-8 sm:px-8 lg:snap-none lg:gap-[1.6vw] lg:overflow-visible lg:px-12 lg:pb-0">
          <div className="flex w-[78vw] shrink-0 snap-start flex-col justify-center pr-6 sm:w-[340px] lg:w-[34vw]">
            <h2 id="collection" className="text-[clamp(2.5rem,5.6vw,5.4rem)]">When it&apos;s short, there&apos;s a longer one</h2>
            <p className="mt-6 max-w-[34ch] text-lg text-ink-soft">Each dress comes in more than one cut from the same cloth. That&apos;s how one group can match and still cover differently.</p>
          </div>
          {DRESSES.map((g) => (
            <Link key={g.id} href={`/new?dress=${g.id}`} onFocus={reach} className="group w-[70vw] shrink-0 snap-start sm:w-[320px] lg:w-[min(27vw,54vh)]">
              <span className="block aspect-[3/4] overflow-clip bg-stage"><span data-deep className="block size-full scale-[1.09]">
                <Cast id={g.id} sizes="(min-width: 1024px) min(27vw, 54vh), (min-width: 640px) 320px, 70vw" className="size-full object-cover transition-transform duration-[1400ms] ease-[var(--ease-luxe)] group-hover:scale-[1.045]" />
              </span></span>
              <span className="mt-4 flex items-baseline justify-between gap-3"><span className="font-display text-[1.6rem] leading-tight">{g.name}</span><span className="tabular-nums">{money(g.price)}</span></span>
              <span className="mt-1 block text-ink-soft">{cut(g)}</span>
            </Link>
          ))}
        </div>
        <div aria-hidden className="mx-12 mt-[5vh] hidden h-px bg-rule lg:block"><span ref={bar} className="block h-px origin-left scale-x-0 bg-ink" /></div>
        <p className="mt-4 px-5 text-[0.95rem] text-ink-soft sm:px-8 lg:px-12">{STORE_NAME} is a fictional store. Pictures are 3D renders.</p>
      </div>
    </section>
  );
}
