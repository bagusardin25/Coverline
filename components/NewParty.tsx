"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LIVE_BUILD, newPartyApi } from "@/lib/api";
import { ApiError } from "@/lib/errors";
import { ACCESS_CODE_KEY } from "@/lib/http-api";
import { money } from "@/lib/parts";
import type { Garment } from "@/lib/types";
import { STORE_NAME } from "@/mocks/catalog";
import { cut } from "./Collection";
import { Reveal } from "./Reveal";
import { CopyButton, DressPicture } from "./ui";

export function NewParty() {
  const [dresses, setDresses] = useState<Garment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Garment | null>(null);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [links, setLinks] = useState<{ organizerPath: string; memberPath: string } | null>(null);
  /** True once the server says real try-ons can be made right now. */
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const live = open && code.trim() !== "";
  const offered = dresses?.filter((g) => !live || g.photo), ready = !!chosen && !!offered?.includes(chosen);

  const load = () => { setError(null); newPartyApi(false).getCatalog().then((c) => {
    const all = c.filter((g) => g.kind === "dress"), asked = new URLSearchParams(window.location.search).get("dress");
    setDresses(all); setChosen((now) => now ?? all.find((g) => g.id === asked) ?? null);
  }, () => setError("The catalogue didn't load.")); };
  useEffect(load, []);
  useEffect(() => {
    if (!LIVE_BUILD) return;
    // A judge's link carries the code. It moves out of the address bar, so it isn't shared by accident.
    const url = new URL(window.location.href), given = url.searchParams.get("code");
    if (given) { sessionStorage.setItem(ACCESS_CODE_KEY, given); url.searchParams.delete("code"); window.history.replaceState(null, "", url); }
    setCode(sessionStorage.getItem(ACCESS_CODE_KEY) ?? "");
    void fetch("/api/health").then((r) => r.json()).then((h: { live?: boolean }) => setOpen(!!h.live), () => {});
  }, []);

  async function create() {
    if (!chosen) return;
    setBusy(true); setError(null);
    try {
      if (live) sessionStorage.setItem(ACCESS_CODE_KEY, code.trim());
      setLinks(await newPartyApi(live).createParty({ garmentId: chosen.id, title: title.trim() || "Our party" })); window.scrollTo({ top: 0 });
    } catch (e) { setError(e instanceof ApiError ? e.message : "The party wasn't created. Try again."); }
    finally { setBusy(false); }
  }

  if (links && chosen) {
    const invite = `${window.location.origin}${links.memberPath}`;
    return (
      <div className="mx-auto grid max-w-[1320px] items-center gap-x-16 gap-y-10 px-5 pb-24 pt-10 sm:px-8 md:grid-cols-[3fr_2fr]">
        <div>
          <h1 className="text-[clamp(2.4rem,6vw,3.8rem)]">Send this to the group</h1>
          <p className="mt-4 text-lg text-ink-soft">Each person opens it on their own phone and sets their own line.</p>
          <p className="mt-6 select-all break-all border border-control bg-white p-4 text-lg font-medium">{invite}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <CopyButton text={invite} className="btn btn-primary">Copy invite link</CopyButton>
            <Link href={links.organizerPath} className="btn btn-secondary">Open your board</Link>
          </div>
          <p className="mt-6 max-w-[56ch] text-ink-soft">{live ? "Everyone who joins gets real try-ons from Clothsy AI. They don't need the code." : "This party uses simulated previews and stays in your browser, so the link only works on this device."}</p>
        </div>
        <div className="film-open overflow-clip bg-stage"><DressPicture garment={chosen} live={live} alt={chosen.title} eager sizes="(min-width: 768px) 45vw, 100vw" className="aspect-[3/4] size-full" /></div>
      </div>
    );
  }

  return (
    <div className="px-5 pt-[8vh] sm:px-8 lg:px-12">
      <h1 className="page-heading text-[clamp(3rem,8vw,7.5rem)]">Pick the dress</h1>
      <p className="mt-5 max-w-[52ch] text-lg text-ink-soft">Start with the one you like best. If it doesn&apos;t work for someone, Coverline looks for a longer cut in the same cloth.</p>
      {open ? (
        <div className="mt-8 max-w-[52ch]">
          <label htmlFor="code" className="font-semibold">Try-on code (optional)</label>
          <input id="code" className="field mt-1" autoComplete="off" maxLength={80} value={code} onChange={(e) => setCode(e.target.value)} />
          <p className="mt-2 text-[0.95rem] text-ink-soft">With a code, the group gets real try-ons from Clothsy AI. Without one, you get simulated previews.</p>
        </div>
      ) : null}
      {error ? <p role="alert" className="mt-6 font-medium text-short">{error} {dresses ? null : <button type="button" className="link" onClick={load}>Try again</button>}</p> : null}

      <fieldset className="mt-14">
        <legend className="sr-only">Dresses from {STORE_NAME}</legend>
        <div className="grid grid-cols-2 gap-x-3 gap-y-12 sm:gap-x-5 md:grid-cols-3 lg:grid-cols-4">
          {offered ? offered.map((g, i) => {
            const on = chosen?.id === g.id;
            return (
              <Reveal key={g.id} delay={(i % 4) * 90}>
                <label className="group flex flex-col focus-within:outline-3 focus-within:outline-offset-4 focus-within:outline-chalk">
                  <input type="radio" name="dress" className="sr-only" checked={on} onChange={() => setChosen(g)} />
                  <span className="relative block aspect-[3/4] overflow-clip bg-stage">
                    <DressPicture garment={g} live={live} eager={i < 4} sizes="(min-width: 1024px) 25vw, 50vw" className={`size-full transition-transform duration-[1400ms] ease-[var(--ease-luxe)] ${on ? "scale-[1.045]" : "group-hover:scale-[1.045]"}`} />
                    <span aria-hidden className={`absolute inset-0 border border-ink transition-[opacity,inset] duration-500 ease-[var(--ease-luxe)] ${on ? "inset-3 opacity-100" : "opacity-0"}`} />
                    <span aria-hidden className={`absolute bottom-3 left-3 bg-ink px-3 py-1.5 text-[0.95rem] font-medium text-white transition-[clip-path] duration-500 ease-[var(--ease-draw)] ${on ? "[clip-path:inset(0)]" : "[clip-path:inset(0_100%_0_0)]"}`}>Your pick</span>
                  </span>
                  <span className="mt-4 flex items-baseline justify-between gap-2"><span className="font-display text-[1.35rem] leading-tight sm:text-[1.6rem]">{g.name}</span><span className="tabular-nums">{money(g.price)}</span></span>
                  <span className="mt-1 text-[0.95rem] text-ink-soft">{g.colourName}. {cut(g)}.</span>
                </label>
              </Reveal>
            );
          }) : error ? null : Array.from({ length: 8 }, (_, i) => <div key={i} aria-hidden className="aspect-[3/4] bg-stage" />)}
        </div>
      </fieldset>

      <div className="sticky bottom-0 z-20 -mx-5 mt-16 border-t border-ink bg-paper px-5 py-4 sm:-mx-8 sm:px-8 lg:-mx-12 lg:px-12">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <div className="min-w-[200px] flex-1">
            <label htmlFor="title" className="font-semibold">Name the party</label>
            <input id="title" className="field mt-1" maxLength={60} placeholder="Our party" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <button type="button" className="btn btn-primary w-full sm:w-auto" disabled={!ready || busy} onClick={() => void create()}>
            {busy ? "Creating…" : ready ? `Create the link for ${chosen.name}` : "Choose a dress first"}
          </button>
        </div>
      </div>
    </div>
  );
}
