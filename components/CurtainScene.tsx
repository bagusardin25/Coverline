"use client";

import { useEffect, useRef } from "react";
import { asset, isSmall } from "@/lib/device";
import { soft, span, useScrub } from "@/lib/motion/scrub";

/** Every opened picture takes several megabytes of memory, whatever its file size. So a phone gets half as many, cut to its own shape. */
function pictures() {
  const name = (dir: string, i: number) => asset(`/film/${dir}/${String(i).padStart(2, "0")}.webp`), half = Array.from({ length: 24 }, (_, i) => i);
  if (window.innerWidth / window.innerHeight < 0.62) return half.map((i) => name("curtain-tall", i));
  return isSmall() ? half.map((i) => name("curtain", Math.round((i * 47) / 23))) : Array.from({ length: 48 }, (_, i) => name("curtain", i));
}

/** The fitting room: scrolling draws the curtain in front of her. */
export function CurtainScene() {
  const track = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null), first = useRef<HTMLDivElement>(null), second = useRef<HTMLDivElement>(null), at = useRef(0), shots = useRef<(HTMLImageElement | undefined)[]>([]), files = useRef<string[]>([]);

  const draw = () => {
    const c = canvas.current, want = Math.round(at.current * (files.current.length - 1)); if (!c) return;
    // Until a frame has arrived, the nearest one before it stands in.
    let i = want; while (i > 0 && !shots.current[i]?.naturalWidth) i--;
    const img = shots.current[i]; if (!img?.naturalWidth) return;
    const ratio = Math.min(isSmall() ? 1.25 : 2, window.devicePixelRatio), w = Math.round(c.clientWidth * ratio), h = Math.round(c.clientHeight * ratio);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const k = Math.max(w / img.naturalWidth, h / img.naturalHeight), g = c.getContext("2d")!;
    g.imageSmoothingQuality = "high"; g.drawImage(img, (w - img.naturalWidth * k) * 0.53, (h - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
  };

  useEffect(() => {
    let live = true, round = 0;
    const load = (i: number, mine: number) => new Promise<void>((done) => { const img = new window.Image(); img.onload = () => { if (live && mine === round) { shots.current[i] = img; draw(); } done(); }; img.onerror = () => done(); img.src = files.current[i]!; });
    const watch = new IntersectionObserver(([e]) => {
      // Far behind, the pictures go again. The browser still has the files, so coming back costs nothing.
      if (!e?.isIntersecting) { round++; shots.current = []; return; }
      const mine = ++round;
      files.current = pictures(); const n = files.current.length;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { at.current = 1; void load(0, mine).then(() => load(n - 1, mine)); return; }
      // Rough strokes first, so a fast scroll already has something to show.
      const order = [0, n - 1]; for (let gap = n >> 1; gap > 0; gap >>= 1) for (let i = gap; i < n; i += gap) if (!order.includes(i)) order.push(i);
      void (async () => { for (let i = 0; i < order.length && live && mine === round; i += 6) await Promise.all(order.slice(i, i + 6).map((k) => load(k, mine))); })();
    }, { rootMargin: "150% 0px" });
    watch.observe(track.current!);
    window.addEventListener("resize", draw);
    return () => { live = false; watch.disconnect(); window.removeEventListener("resize", draw); };
  }, []);

  useScrub(track, (p) => {
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) at.current = soft(span(p, 0.08, 0.74));
    draw();
    const a = 1 - span(p, 0.5, 0.62), b = span(p, 0.64, 0.8);
    if (first.current) { first.current.style.opacity = String(a); first.current.style.transform = `translateY(${(1 - a) * -28}px)`; }
    if (second.current) { second.current.style.opacity = String(b); second.current.style.transform = `translateY(${(1 - b) * 28}px)`; }
  }, { mode: "pin", weight: 0.12 });

  return (
    <section ref={track} aria-labelledby="private" className="relative z-10 h-[260vh] bg-[#59625a] text-white">
      {/* Not dvh: that changes while a phone's address bar slides away, and every change makes the canvas anew. */}
      <div className="sticky top-0 h-lvh overflow-clip">
        <canvas ref={canvas} role="img" aria-label="A curtain closes in front of a person in a fitting room, until only their shoes show." className="absolute inset-0 size-full" />
        <div aria-hidden className="absolute inset-0 bg-[linear-gradient(to_top,rgb(18_26_21/0.9)_0%,rgb(18_26_21/0.62)_28%,transparent_62%)]" />
        <div className="absolute inset-x-0 top-0 grid h-svh px-5 pb-[max(2.5rem,8svh)] sm:px-8 lg:px-12">
          <div ref={first} className="col-start-1 row-start-1 self-end">
            <h2 id="private" className="max-w-[13em] text-[clamp(2.4rem,5.6vw,5.6rem)]">Your party sees the answer, not your photo</h2>
          </div>
          <div ref={second} className="col-start-1 row-start-1 grid max-w-[68rem] gap-x-12 gap-y-4 self-end text-lg md:grid-cols-2 md:text-xl">
            <p>The group sees which cut you end up in and whether it works. Your picture stays off the board unless you choose to share it.</p>
            <p>You set the line, and nobody is asked to explain theirs. Coverline never calls an outfit modest or immodest. It only checks the outfit against the line you set.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
