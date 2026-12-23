"use client";

import { useEffect, useRef, useState } from "react";

const DURATION = 650;

/** Eases numbers towards their target. Jumps straight there when motion is reduced. */
export function useTween<T extends Record<string, number>>(target: T): T {
  const [value, setValue] = useState(target);
  const current = useRef(target);
  const key = JSON.stringify(target);

  useEffect(() => {
    const to = JSON.parse(key) as T;
    const from = current.current;
    if (JSON.stringify(from) === key) return;
    const set = (v: T) => { current.current = v; setValue(v); };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden) return set(to);

    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const t = Math.min(1, (now - start) / DURATION);
      const e = 1 - Math.pow(1 - t, 3);
      set(Object.fromEntries(Object.keys(to).map((k) => [k, (from[k] ?? to[k]!) + (to[k]! - (from[k] ?? to[k]!)) * e])) as T);
      if (t < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [key]);

  return value;
}
