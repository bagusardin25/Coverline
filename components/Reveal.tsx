"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

/** Lifts content into place the first time it comes into view. Visible right away without JavaScript. */
export function Reveal({ children, delay = 0, className = "", early = false, as: Tag = "div" }: { children: ReactNode; delay?: number; className?: string; /** For the very bottom of a page, which can't scroll any higher. */ early?: boolean; as?: "div" | "li" | "section" }) {
  const el = useRef<HTMLElement>(null);
  useEffect(() => {
    const node = el.current;
    if (!node || node.getBoundingClientRect().top < window.innerHeight * 0.92) return;
    node.dataset.reveal = "wait";
    const watch = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { node.dataset.reveal = "in"; watch.disconnect(); } }, { rootMargin: early ? "0px" : "0px 0px -12% 0px" });
    watch.observe(node);
    return () => watch.disconnect();
  }, [early]);
  return <Tag ref={el as never} className={className} style={{ "--delay": `${delay}ms` } as CSSProperties}>{children}</Tag>;
}
