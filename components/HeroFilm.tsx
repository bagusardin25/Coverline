"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { asset, isSlow } from "@/lib/device";
import { useScrub } from "@/lib/motion/scrub";

const AV1 = 'video/mp4; codecs="av01.0.08M.08"';

/** The campaign film. It stays in place while the page slides over it. */
export function HeroFilm() {
  const box = useRef<HTMLElement>(null), film = useRef<HTMLVideoElement>(null), picture = useRef<HTMLDivElement>(null), shade = useRef<HTMLDivElement>(null), words = useRef<HTMLDivElement>(null), wanted = useRef(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    // On a slow or metered connection the still picture stays, with a button to play.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || isSlow()) return;
    // The page comes first. The film is only fetched once everything else is in.
    let timer = 0;
    const begin = () => { timer = window.setTimeout(() => { wanted.current = true; if (window.scrollY < window.innerHeight) void film.current?.play().catch(() => { wanted.current = false; }); }, 250); };
    if (document.readyState === "complete") begin(); else window.addEventListener("load", begin, { once: true });
    return () => { clearTimeout(timer); window.removeEventListener("load", begin); };
  }, []);

  // A <video> picks its source once. Turn the tablet and it has to be asked again, or the wrong shape stays and cuts off their faces.
  useEffect(() => {
    const upright = window.matchMedia("(max-aspect-ratio: 1/1)");
    const swap = () => { const v = film.current; if (!v) return; v.load(); if (wanted.current && window.scrollY < window.innerHeight) void v.play().catch(() => {}); };
    upright.addEventListener("change", swap);
    return () => upright.removeEventListener("change", swap);
  }, []);

  // The film is pinned, so its own box never moves. Read how far the page has come instead.
  useScrub(box, () => {
    const p = Math.min(1, window.scrollY / window.innerHeight), v = film.current;
    // Fully covered, it's taken out of the picture, so it can't glint through the seam between two sections.
    if (box.current) box.current.style.visibility = p >= 1 ? "hidden" : "";
    if (picture.current) picture.current.style.transform = `scale(${1 + p * 0.1}) translateY(${p * -3}%)`;
    if (shade.current) shade.current.style.opacity = String(p * 0.62);
    if (words.current) { words.current.style.transform = `translateY(${p * -22}vh)`; words.current.style.opacity = String(1 - p * 1.5); }
    if (!v) return;
    if (p >= 1 && !v.paused) v.pause();
    else if (p < 1 && v.paused && wanted.current) void v.play().catch(() => {});
  }, { mode: "pass", weight: 0.2 });

  return (
    <section ref={box} aria-label="Coverline" className="film sticky top-0 -mt-[var(--bar)] h-svh overflow-clip bg-[#3d463f] text-white">
      <div ref={picture} className="absolute inset-0 will-change-transform">
        <div className="film-open absolute inset-0 tall:-top-[4%] tall:bottom-[4%] tablet:inset-y-0">
          {/* The first frame is there at once; the film takes over when it's ready. */}
          <picture>
            <source media="(max-aspect-ratio: 1/1)" srcSet={asset("/film/tall.webp")} width={720} height={1280} />
            <img src={asset("/film/wide.webp")} alt="Four women in the same aubergine dress, chatting, three of them with a handbag. A blue cord circles each of them at a different height: the knee, the ankle, mid-calf." width={1600} height={900} fetchPriority="high" className="absolute inset-0 size-full object-cover tablet:object-[50%_12%] broad:object-[72%_50%]" />
          </picture>
          <video ref={film} muted loop playsInline preload="none" aria-hidden onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)} className="absolute inset-0 size-full object-cover tablet:object-[50%_12%] broad:object-[72%_50%]">
            {/* AV1 is a third of the size. Browsers that can't play it, like most iPhones, take the second one. */}
            <source media="(max-aspect-ratio: 1/1)" src={asset("/film/tall-av1.mp4")} type={AV1} />
            <source media="(max-aspect-ratio: 1/1)" src={asset("/film/tall.mp4")} type="video/mp4" />
            <source src={asset("/film/wide-av1.mp4")} type={AV1} />
            <source src={asset("/film/wide.mp4")} type="video/mp4" />
          </video>
        </div>
      </div>
      <div aria-hidden className="absolute inset-0 bg-[linear-gradient(to_top,rgb(18_26_21/0.86)_0%,rgb(18_26_21/0.5)_30%,transparent_58%),linear-gradient(to_bottom,rgb(18_26_21/0.42),transparent_18%)] broad:bg-[linear-gradient(to_right,rgb(18_26_21/0.7)_0%,rgb(18_26_21/0.42)_30%,transparent_54%),linear-gradient(to_bottom,rgb(18_26_21/0.42),transparent_18%)]" />
      <div ref={shade} aria-hidden className="absolute inset-0 bg-[#121a15] opacity-0" />

      <div ref={words} className="absolute inset-x-0 bottom-0 px-5 pb-[max(1.25rem,3svh)] sm:px-8 broad:inset-y-0 broad:right-auto broad:flex broad:w-[52%] broad:flex-col broad:justify-center broad:pb-0 lg:px-12">
        <h1 className="text-[clamp(2.7rem,9vw,5rem)] leading-[0.95] tablet:flex tablet:flex-wrap tablet:gap-x-[0.26em] tablet:text-[6vw] broad:text-[clamp(2.2rem,min(6.2vw,13svh,10.3vw_-_7.5svh),8rem)]">
          <span className="line [--delay:350ms]"><span>One dress.</span></span>{" "}
          <span className="line [--delay:470ms]"><span>Everyone&apos;s</span></span>{" "}
          <span className="line [--delay:590ms]"><span>own line.</span></span>
        </h1>
        <div className="settle mt-5 flex flex-wrap items-center gap-x-8 gap-y-2 [--delay:1000ms] broad:mt-[min(2.5rem,5svh)]">
          <Link href="/p/demo" className="btn btn-light">Open the demo party</Link>
          <Link href="/new" className="line-link min-h-11">Start your own</Link>
        </div>
      </div>

      <button type="button" className="settle absolute bottom-[max(1rem,3svh)] right-4 grid size-11 place-items-center [--delay:1300ms] sm:right-8 lg:right-12"
        aria-label={playing ? "Pause the film" : "Play the film"}
        onClick={() => { const v = film.current!; wanted.current = v.paused; if (v.paused) void v.play(); else v.pause(); }}>
        <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden>{playing ? <path d="M4 2h2v12H4zM10 2h2v12h-2z" /> : <path d="M4 2l9 6-9 6z" />}</svg>
      </button>
    </section>
  );
}
