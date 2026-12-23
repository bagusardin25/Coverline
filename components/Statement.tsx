"use client";

import { useRef } from "react";
import { soft, span, useScrub } from "@/lib/motion/scrub";

/** A sentence that comes into focus word by word as you scroll. */
export function Statement({ children }: { children: string }) {
  const box = useRef<HTMLParagraphElement>(null), words = children.split(" ");
  useScrub(box, (p) => {
    const at = span(p, 0.2, 0.62) * (words.length + 5);
    for (const [i, w] of [...box.current!.children].entries()) (w as HTMLElement).style.opacity = String(0.14 + 0.86 * soft(span(at, i, i + 5)));
  });
  return (
    <p ref={box} className="mx-auto max-w-[20em] text-balance text-center font-display text-[clamp(1.85rem,4.3vw,4.1rem)] leading-[1.14] tracking-[-0.012em]">
      {words.map((w, i) => <span key={i}>{w}{i < words.length - 1 ? " " : ""}</span>)}
    </p>
  );
}
