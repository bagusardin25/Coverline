"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLenis } from "lenis/react";
import { useEffect, useRef, useState } from "react";

const LINKS = [["/p/demo", "Demo party"], ["/new", "Start a party"], ["/proof", "Proof"], ["/privacy", "Your photo"]] as const;

/** Clear over the film, solid after it. It steps aside while you read down and returns as soon as you scroll up. */
export function SiteHeader() {
  const path = usePathname(), menu = useRef<HTMLDialogElement>(null), lenis = useLenis();
  const [over, setOver] = useState(path === "/"), [away, setAway] = useState(false), [open, setOpen] = useState(false);

  useEffect(() => {
    let last = window.scrollY;
    const read = () => {
      const y = window.scrollY, film = path === "/" && y < window.innerHeight - 72;
      setOver(film);
      if (Math.abs(y - last) > 6) { setAway(y > last && y > 160); last = y; }
      if (y < 8) setAway(false);
    };
    read(); setAway(false);
    window.addEventListener("scroll", read, { passive: true });
    return () => window.removeEventListener("scroll", read);
  }, [path]);
  useEffect(() => { menu.current?.close(); }, [path]);
  useEffect(() => { if (open) lenis?.stop(); else lenis?.start(); }, [open, lenis]);

  return (
    <header data-over={over} data-away={away && !open} className="bar sticky top-0 z-40 h-[var(--bar)] focus-within:!translate-y-0">
      <div className="grid h-full grid-cols-[1fr_auto_1fr] items-center px-5 sm:px-8 lg:px-12">
        <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => { menu.current!.showModal(); setOpen(true); }} className="group -ml-2 inline-flex min-h-11 items-center gap-3 justify-self-start px-2 font-medium">
          <span aria-hidden className="grid w-5 gap-[6px]"><span className="h-px bg-current transition-transform duration-500 ease-[var(--ease-luxe)] group-hover:translate-x-1" /><span className="h-px bg-current transition-transform duration-500 ease-[var(--ease-luxe)] group-hover:-translate-x-1" /></span>
          Menu
        </button>
        <Link href="/" className="inline-flex min-h-11 items-center font-display text-[1.75rem] leading-none tracking-[-0.02em] sm:text-[2.05rem]">Coverline</Link>
        <Link href="/new" className="line-link min-h-11 justify-self-end font-medium"><span className="max-sm:hidden">Start a party</span><span className="sm:hidden">Start</span></Link>
      </div>

      <dialog ref={menu} aria-label="Menu" onClose={() => setOpen(false)} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }} data-lenis-prevent className="drawer">
        <div className="flex h-full flex-col px-5 sm:px-8 lg:px-12">
          <div className="flex h-[var(--bar)] shrink-0 items-center">
            <button type="button" onClick={() => menu.current!.close()} className="-ml-2 inline-flex min-h-11 items-center gap-3 px-2 font-medium">
              <svg aria-hidden viewBox="0 0 20 20" width="20" height="20" stroke="currentColor" strokeWidth="1.1"><path d="M4 4l12 12M16 4L4 16" /></svg>Close
            </button>
          </div>
          <nav aria-label="Main" className="my-auto py-8">
            <ul className="grid gap-1">
              {LINKS.map(([href, name], i) => (
                <li key={href} className="drawer-line" style={{ "--delay": `${140 + i * 70}ms` } as React.CSSProperties}>
                  <Link href={href} aria-current={path === href ? "page" : undefined} onClick={() => menu.current!.close()} className="group inline-flex items-center gap-4 py-1 font-display text-[clamp(2.5rem,7.5vw,3.9rem)] leading-[1.1]">
                    <span className="transition-transform duration-700 ease-[var(--ease-luxe)] group-hover:translate-x-3">{name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </dialog>
    </header>
  );
}
