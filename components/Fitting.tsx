"use client";

import Link from "next/link";
import { useEffect, useState, type RefObject } from "react";
import type { BodyMap } from "@/lib/body-map";
import type { FittingEvent } from "@/lib/fitting";
import { explain, list, money, outfitName, PART_NAME } from "@/lib/parts";
import { bestCuts } from "@/lib/predict";
import { seconds } from "@/lib/proof";
import type { CoverageLine, FittingStep, ModelId } from "@/lib/types";
import { failing, overall } from "@/lib/verdict";
import { garment, storeFor } from "@/mocks/catalog";
import { AlsoForYou } from "./ClothPicks";
import { Figure3D, Stage3D } from "./Stage3D";
import { TryOnPhoto } from "./TryOnPhoto";
import { SimulatedTag, VerdictChip } from "./ui";

export interface Picture { url: string; map: BodyMap | null }

const wear = (s: FittingStep) => {
  const dress = garment(s.render.garmentId), layer = s.render.layerId ? garment(s.render.layerId) : null;
  return { dress, layer, name: outfitName(dress, layer), price: dress.price + (layer?.price ?? 0) };
};

/** Why they ended up in something else than the group picked, and what that costs. null when nothing changed. */
function changeStory(steps: FittingStep[]): string | null {
  if (steps.length < 2) return null;
  const first = wear(steps[0]!), last = wear(steps.at(-1)!), missed = failing(steps[0]!.verdicts), parts = list(missed.map((p) => PART_NAME[p].toLowerCase()));
  const why = missed.some((p) => steps[0]!.verdicts[p] === "short") ? `${first.name} didn't cover your ${parts}` : `${first.name} was too close to call on your ${parts}`;
  const what = last.layer ? `we added the ${last.layer.name}` : `we moved you to ${last.name}, a longer cut of the same cloth`;
  return `${why}, so ${what}. That's ${money(last.price)}${last.price === first.price ? ", the same price" : ` instead of ${money(first.price)}`}.`;
}

export function Fitting(p: {
  heading: RefObject<HTMLHeadingElement | null>;
  model: ModelId; line: CoverageLine; steps: FittingStep[]; event: FittingEvent | null; finished: boolean;
  failure: { message: string; code: string } | null; viewed: number | null; setViewed: (n: number) => void;
  sharing: boolean; counted: boolean; token: string; startDress: string;
  live: boolean; /** The picture is of them, not of a borrowed model. */ own: boolean; pictures: Record<string, Picture>; picturesFailed: boolean; before: { url: string; name: string } | null;
  onShare: (v: boolean) => void; onCount: (v: boolean) => void; onRetry: () => void; onDelete: (() => Promise<void>) | null; onChangeLine: () => void; onChangePhoto: () => void; onRate: (renderId: string, right: boolean) => Promise<void>;
}) {
  const last = p.steps.length - 1, index = p.viewed ?? last;
  const shown = p.steps[index] ?? null, outfit = shown && wear(shown);
  const busy = !p.finished && !p.failure;
  const state = shown ? overall(shown.verdicts) : null;
  const next = busy && shown ? shown.next : null;
  const place = p.event?.phase === "waiting" ? p.event.render.queuePosition ?? 0 : 0;
  // While the next try-on is on its way, the last one stays on screen.
  const picture = shown ? p.pictures[shown.render.id] : p.event?.phase === "checking" ? p.pictures[p.event.render.id] : undefined;
  const others = p.finished ? bestCuts(storeFor(p.live), p.steps, p.line)?.filter((f) => f.family !== garment(p.startDress).family) ?? [] : [];
  const waitingFor = p.event?.phase === "rendering" ? p.event.render.id : null, [slow, setSlow] = useState<string | null>(null);
  useEffect(() => {
    if (!waitingFor) return;
    const timer = setTimeout(() => setSlow(waitingFor), 75_000);
    return () => clearTimeout(timer);
  }, [waitingFor]);
  const story = p.finished && index === last && state === "covered" ? changeStory(p.steps) : null;
  const again = ["PERSON_PHOTO_REJECTED", "PHOTO_EXPIRED"].includes(p.failure?.code ?? "");

  const status = p.failure ? "The fitting stopped"
    : p.finished ? (state === "covered" ? `${outfit!.dress.name}${outfit!.layer ? " with a jacket" : ""} works for you` : state === "cant_tell" ? "We can't tell from this one" : "Not there yet")
    : next?.action === "swap" ? `Trying ${garment(next.garmentId).name}` : next?.action === "layer" ? `Adding ${garment(next.layerId).name}`
    : p.event?.phase === "checking" ? "Checking your line" : p.event?.phase === "rendering" ? `Putting ${garment(p.startDress).name} on you` : "Getting ready";

  return (
    <div className="mt-8 grid gap-x-8 gap-y-6 md:grid-cols-2 md:grid-rows-[auto_1fr]">
      <div className="md:col-start-2">
        <h1 ref={p.heading} tabIndex={-1} aria-live="polite" className="text-[clamp(2.3rem,6vw,4.4rem)] outline-none">{status}</h1>
        {p.failure ? (
          <div className="mt-4">
            <p className="text-lg">{p.failure.message}</p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              {p.failure.code === "INSUFFICIENT_CREDITS"
                ? <Link href="/p/demo" className="btn btn-primary">Open the demo party</Link>
                : <button type="button" className="btn btn-primary" onClick={p.onRetry}>{!again ? "Try again" : p.failure.code === "PHOTO_EXPIRED" ? "Add my photo again" : "Choose another photo"}</button>}
              {p.onDelete ? <DeleteMine onDelete={p.onDelete} /> : null}
            </div>
          </div>
        ) : (
          <p className={`mt-3 text-lg md:min-h-[3.2em] ${story ? "" : "text-ink-soft"}`}>
            {waitingFor && slow === waitingFor ? "Clothsy AI is busy, so this is taking longer than usual. You can close this page. Open your invite again later and carry on, your try-on will be waiting." : story ?? (shown ? explain("you", shown.verdicts) : !p.live ? "This is a simulated preview, so it takes a few seconds." : place > 1 ? `You're number ${place} in line. Keep this page open.` : "Clothsy AI is working on your photo. Keep this page open.")}
          </p>
        )}
      </div>

      {p.live && (p.before || picture) ? (
        <TryOnPhoto
          className="mx-auto w-full max-w-[min(100%,52vh)] self-start md:col-start-1 md:row-span-2 md:row-start-1"
          before={picture ? p.before?.url ?? null : null} beforeName={p.before?.name} src={picture?.url ?? p.before!.url} generated={!!picture}
          alt={picture && outfit ? `You in ${outfit.name}, made by AI. ${shown ? explain("you", shown.verdicts) : ""}` : "The photo we're using"}
          map={shown ? picture?.map : null} line={p.line} verdicts={shown?.verdicts ?? null} busy={busy}
        />
      ) : p.live && p.finished ? (
        <div className="mx-auto flex aspect-[2/3] w-full max-w-[min(100%,52vh)] items-center justify-center self-start bg-stage p-8 text-center text-ink-soft md:col-start-1 md:row-span-2 md:row-start-1">
          <p role="status">{p.picturesFailed ? "Your picture didn't load. Open this page again to retry. It won't cost another try-on." : "Fetching your picture…"}</p>
        </div>
      ) : (
        <Stage3D explain className="overflow-hidden bg-stage pt-8 md:col-start-1 md:row-span-2 md:row-start-1 md:self-start">
          <SimulatedTag className="absolute -top-8 left-0" />
          <Figure3D model={p.model} dress={outfit?.dress ?? null} layer={outfit?.layer ?? null} line={p.line} verdicts={shown?.verdicts ?? null} label={outfit ? `3D figure of you in ${outfit.name}` : "Figure with your lines"} className="mx-auto h-[54vh] md:h-[min(70vh,700px)] md:!aspect-auto md:w-full" />
          {busy ? <span aria-hidden className="scan" /> : null}
        </Stage3D>
      )}

      <div className="md:col-start-2">
        {p.steps.length > 0 ? (
          <ol aria-label="Outfits tried" className="border-t border-ink">
            {p.steps.map((s, i) => {
              const { name, price } = wear(s);
              return (
                <li key={s.render.id} className="border-b border-rule">
                  <button type="button" aria-pressed={i === index} onClick={() => p.setViewed(i)} className={`flex min-h-14 w-full items-center gap-3 px-2 py-2 text-left ${i === index ? "bg-white font-semibold" : "hover:bg-white"}`}>
                    <span className="flex-1">{name}{s.render.latencyMs ? <span className="block text-sm font-normal text-ink-soft">Made by Clothsy AI in {seconds(s.render.latencyMs)}</span> : null}</span><span className="font-normal tabular-nums">{money(price)}</span>
                    <VerdictChip verdict={overall(s.verdicts)} />
                  </button>
                </li>
              );
            })}
          </ol>
        ) : null}

        {p.finished ? (
          <>
            {state !== "covered" && shown && index === last ? <p className="mt-4 font-medium">{shown.next.reason}</p> : null}
            {p.live && p.own && shown && index === last && state !== "cant_tell" ? <Rate key={shown.render.id} onRate={(right) => p.onRate(shown.render.id, right)} /> : null}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link href={`/p/${p.token}`} className="btn btn-primary">See the party</Link>
              <button type="button" className="btn btn-secondary" onClick={p.onChangeLine}>Change my coverage</button>
              <button type="button" className="btn btn-secondary" onClick={p.onChangePhoto}>Change photo or model</button>
            </div>
            <fieldset className="mt-8">
              <legend className="font-semibold">What the group sees</legend>
              <p className="mt-1 text-[0.95rem] text-ink-soft">Your name, your size, the cut you end up in, its price, and whether it works. The rest is up to you.</p>
              <label className="mt-3 flex gap-3 border border-control bg-white p-4">
                <input type="checkbox" className="mt-1 size-5 shrink-0 accent-chalk" checked={p.sharing} onChange={(e) => p.onShare(e.target.checked)} />
                <span><span className="font-semibold">Share my preview with the group.</span> They see this picture and your line too.</span>
              </label>
              {p.sharing ? null : (
                <label className="-mt-px flex gap-3 border border-control bg-white p-4">
                  <input type="checkbox" className="mt-1 size-5 shrink-0 accent-chalk" checked={p.counted} onChange={(e) => p.onCount(e.target.checked)} />
                  <span><span className="font-semibold">Count me in when the group picks a cloth.</span> They also see which other cloths would suit you, but not your picture or your line.</span>
                </label>
              )}
            </fieldset>
            {p.onDelete ? <div className="mt-5"><DeleteMine onDelete={p.onDelete} /></div> : null}
            <AlsoForYou live={p.live} fits={others} again={overall(p.steps[last]!.verdicts) === "covered"} />
          </>
        ) : null}
      </div>
    </div>
  );
}

/** The person in the picture is the best judge of whether the check got it right. */
function Rate({ onRate }: { onRate: (right: boolean) => Promise<void> }) {
  const [state, setState] = useState<"asking" | "busy" | "thanks" | "failed">("asking");
  const say = (right: boolean) => { setState("busy"); onRate(right).then(() => setState("thanks"), () => setState("failed")); };
  return (
    <div className="mt-6 border border-control bg-white p-4">
      {state === "thanks" ? <p role="status">Thank you. It counts towards the figures on our <Link href="/proof" className="link">Proof page</Link>, without your name.</p> : (
        <>
          <p className="font-semibold">Look at the picture. Did we get it right?</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" disabled={state === "busy"} className="btn btn-secondary" onClick={() => say(true)}>Yes, that&apos;s right</button>
            <button type="button" disabled={state === "busy"} className="btn btn-secondary" onClick={() => say(false)}>No, it&apos;s wrong</button>
          </div>
          {state === "failed" ? <p role="alert" className="mt-2 font-medium text-short">That didn&apos;t go through. Try again.</p> : null}
        </>
      )}
    </div>
  );
}

/** Asks once before everything about you is removed from the party. */
export function DeleteMine({ onDelete }: { onDelete: () => Promise<void> }) {
  const [state, setState] = useState<"idle" | "asking" | "busy" | "failed">("idle");
  if (state === "idle") return <button type="button" className="link py-2" onClick={() => setState("asking")}>Delete my data</button>;
  return (
    <span className="flex flex-wrap items-center gap-3">
      <button type="button" disabled={state === "busy"} className="btn btn-secondary !border-short !text-short" onClick={() => { setState("busy"); onDelete().catch(() => setState("failed")); }}>{state === "busy" ? "Deleting…" : "Yes, delete everything"}</button>
      <button type="button" disabled={state === "busy"} className="btn btn-secondary" onClick={() => setState("idle")}>Keep it</button>
      {state === "failed" ? <span role="alert" className="font-medium text-short">That didn&apos;t work, so nothing was deleted. Try again.</span> : null}
    </span>
  );
}
