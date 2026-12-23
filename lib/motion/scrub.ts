"use client";

import { useEffect, useRef, type RefObject } from "react";

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Ties something to the scroll position. `pin` runs 0 → 1 while a tall section holds still,
 * `pass` runs 0 → 1 from the moment an element enters the screen until it has left.
 * The value trails the scroll a little, which is what makes it feel like it has weight.
 */
export function useScrub(el: RefObject<HTMLElement | null>, run: (p: number) => void, { mode = "pass", weight = 0.13 }: { mode?: "pin" | "pass"; weight?: number } = {}) {
  const act = useRef(run); act.current = run;
  useEffect(() => {
    let frame = 0, now = -1;
    const quiet = still();
    const goal = () => {
      const r = el.current?.getBoundingClientRect(), h = window.innerHeight; if (!r) return 0;
      return Math.min(1, Math.max(0, mode === "pin" ? -r.top / Math.max(1, r.height - h) : (h - r.top) / (h + r.height)));
    };
    const tick = () => {
      frame = 0;
      const to = goal();
      now = now < 0 || quiet ? to : now + (to - now) * weight;
      if (Math.abs(to - now) < 0.0004) now = to;
      act.current(now);
      if (now !== to) frame = requestAnimationFrame(tick);
    };
    const ask = () => { frame ||= requestAnimationFrame(tick); };
    ask();
    window.addEventListener("scroll", ask, { passive: true }); window.addEventListener("resize", ask);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("scroll", ask); window.removeEventListener("resize", ask); };
  }, [el, mode, weight]);
}
export const span = (p: number, a: number, b: number) => Math.min(1, Math.max(0, (p - a) / (b - a)));
export const soft = (t: number) => t * t * (3 - 2 * t);
