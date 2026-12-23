"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFor } from "@/lib/api";
import { myId } from "@/lib/mine";
import { describeLine, explain, list, money, outfitName } from "@/lib/parts";
import type { PublicMember, PublicParty, PublicStep } from "@/lib/types";
import { garment } from "@/mocks/catalog";
import { ClothPicks } from "./ClothPicks";
import { Figure3D, Stage3D } from "./Stage3D";
import { CopyButton, crowd, GeneratedTag, SimulatedTag, VerdictChip } from "./ui";

type Stage = "lines" | "first" | "final";
const STAGES: { id: Stage; name: string }[] = [
  { id: "lines", name: "Everyone's lines" },
  { id: "first", name: "First try-on" },
  { id: "final", name: "After fixes" },
];

const stepAt = (m: PublicMember, stage: Stage): PublicStep | null => (stage === "lines" ? null : (stage === "first" ? m.steps[0] : m.steps.at(-1)) ?? null);
const wear = (s: PublicStep) => ({ dress: garment(s.garmentId), layer: s.layerId ? garment(s.layerId) : null });

export function PartyBoard({ token }: { token: string }) {
  const [party, setParty] = useState<PublicParty | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>("final");
  const [playing, setPlaying] = useState(false);
  const [origin, setOrigin] = useState("");
  const [me, setMe] = useState<string | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const refresh = useCallback(async (first: boolean) => {
    try {
      const p = await apiFor(token).getParty(token);
      setParty(p);
      setError(null);
      setMe(myId(token));
      // The untouched demo opens on the problem. Once someone real has joined, the board opens on where they ended up.
      if (first && p.isDemo && p.members.every((m) => m.id.startsWith("demo-"))) setStage("first");
    } catch (e) {
      if (first) setError(e instanceof Error ? e.message : "This party didn't load.");
    }
  }, [token]);

  useEffect(() => {
    setOrigin(window.location.origin);
    void refresh(true);
    const poll = setInterval(() => void refresh(false), 3000);
    const all = timers.current;
    return () => { clearInterval(poll); all.forEach(clearTimeout); };
  }, [refresh]);

  if (error) {
    return (
      <div className="mx-auto max-w-[640px] px-5 py-20 sm:px-8">
        <h1 className="text-4xl">This party didn&apos;t open</h1>
        <p className="mt-4 text-lg text-ink-soft">{error}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" className="btn btn-primary" onClick={() => { setError(null); void refresh(true); }}>Try again</button>
          <Link href="/p/demo" className="btn btn-secondary">Open the demo party</Link>
        </div>
      </div>
    );
  }
  if (!party) return <BoardSkeleton />;

  const dress = garment(party.garmentId);
  const done = party.members.filter((m) => m.steps.length > 0);
  const covered = done.filter((m) => { const s = stepAt(m, stage); return s?.overall === "covered"; });
  const invite = `${origin}/j/${party.token}`;
  const simulated = party.members.some((m) => stepAt(m, stage)?.source === "simulated");

  function replay() {
    timers.current.forEach(clearTimeout);
    setPlaying(true);
    setStage("lines");
    timers.current = [
      setTimeout(() => setStage("first"), 1500),
      setTimeout(() => setStage("final"), 4200),
      setTimeout(() => setPlaying(false), 5200),
    ];
  }

  const headline = party.members.length === 0
    ? "Nobody has joined yet"
    : stage === "lines" ? `${party.members.length} people, ${party.members.length} different lines`
    : covered.length === party.members.length ? "Everyone is covered"
    : `${covered.length} of ${party.members.length} covered`;

  return (
    <div className="px-5 pb-24 pt-[6vh] sm:px-8 lg:px-12">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <div>
          <p className="font-medium text-ink-soft">{party.title} · {dress.name} in {dress.colourName.toLowerCase()}</p>
          <h1 aria-live="polite" className="mt-2 text-[clamp(2.6rem,6.4vw,6rem)]"><span key={headline} className="line"><span>{headline}</span></span></h1>
        </div>
        <div className="flex flex-wrap gap-3">
          {done.length > 0 ? (
            stage === "first" && !playing
              ? <button type="button" className="btn btn-primary" onClick={() => setStage("final")}>Apply the fixes</button>
              : <button type="button" className="btn btn-primary" disabled={playing} onClick={replay}>{playing ? "Replaying…" : "Replay the fitting"}</button>
          ) : null}
          {party.members.some((m) => m.id === me) ? <Link href={`/j/${party.token}`} className="btn btn-secondary">Back to my result</Link> : null}
          <CopyButton text={invite}>Copy invite link</CopyButton>
        </div>
      </div>

      {done.length > 0 ? (
        <div role="group" aria-label="Step of the fitting" className="mt-8 grid grid-cols-3 border border-control sm:inline-grid">
          {STAGES.map((s) => (
            <button key={s.id} type="button" aria-pressed={stage === s.id} disabled={playing} onClick={() => setStage(s.id)}
              className={`min-h-12 px-3 py-2 text-[0.95rem] font-medium leading-tight transition-colors duration-500 ease-[var(--ease-luxe)] sm:px-7 ${stage === s.id ? "bg-ink text-white" : "hover:bg-stage"}`}>
              {s.name}
            </button>
          ))}
        </div>
      ) : null}

      {party.members.length === 0 ? (
        <div className="mt-8 bg-stage p-6 sm:p-10">
          <p className="max-w-[52ch] text-lg">Send the invite link to the group. Each person opens it on their own phone, sets their line and adds a photo. They show up here as they finish.</p>
          <p className="mt-4 select-all break-all bg-white p-4 font-medium">{invite}</p>
          <Link href={`/j/${party.token}`} className="btn btn-secondary mt-4">Add yourself first</Link>
        </div>
      ) : (
        <section aria-label="The party" className="relative -mx-5 mt-8 bg-stage pt-10 sm:-mx-8 lg:-mx-12">
          <Stage3D explain className="-mt-10 pt-10">
          {simulated || party.isDemo ? <SimulatedTag className="absolute -top-10 left-0" /> : null}
          <ul className={crowd(party.members.length)}>
            {party.members.map((m) => <Person key={m.id} member={m} stage={stage} mine={m.id === me} />)}
          </ul>
          </Stage3D>
        </section>
      )}

      {done.length > 0 && stage === "final" && !playing ? <><OrderList party={party} members={done} /><ClothPicks party={party} /></> : null}
    </div>
  );
}

function Person({ member: m, stage, mine }: { member: PublicMember; stage: Stage; mine: boolean }) {
  const step = stepAt(m, stage), waiting = m.steps.length === 0;
  const { dress, layer } = step ? wear(step) : { dress: null, layer: null };
  const hidden = !m.sharePreview;
  const swapped = stage === "final" && m.steps.length > 1 && step;
  const summary = step?.verdicts ? explain(m.name, step.verdicts) : m.line ? `Line: ${describeLine(m.line)}.` : "";
  return (
    <li className="flex min-w-0 flex-col">
      {step?.imageUrl && step.source !== "simulated" ? (
        <span className="mx-auto flex w-full max-w-[230px] items-end justify-center md:h-[min(58vh,600px)] md:max-w-none">
          <span className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={step.imageUrl} alt={dress ? `${m.name} in ${outfitName(dress, layer)}, made by AI. ${summary}` : m.name} className="w-auto md:max-h-[min(58vh,600px)]" />
            <GeneratedTag className="absolute left-0 top-0" />
          </span>
        </span>
      ) : <Figure3D model={m.model} dress={dress} layer={layer} line={m.line} verdicts={step?.verdicts ?? null} curtain={hidden}
        label={hidden ? `${m.name} keeps this preview private.` : `3D figure of ${m.name}. ${summary}`} className="mx-auto w-full max-w-[230px] md:!aspect-auto md:h-[min(58vh,600px)] md:max-w-none" />}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-[1.7rem] !leading-tight">{m.name}{mine ? <span className="font-sans text-base text-ink-soft"> (you)</span> : null}</h2>
        {step ? <VerdictChip verdict={step.overall} /> : null}
      </div>
      <p className="mt-1 text-[0.95rem] text-ink-soft">
        {waiting ? "Still in the fitting." : !step ? (m.line ? describeLine(m.line) : "Line kept private.")
          : swapped && dress ? `${layer ? "Layered with" : "Moved to"} ${layer ? layer.name : dress.name}.`
          : step.overall !== "covered" ? hidden ? (stage === "first" ? "The first one didn't work." : "Nothing has worked yet.") : summary
          : dress ? `${outfitName(dress, layer)} works as is.` : null}
      </p>
      {hidden && step ? <p className="mt-1 text-[0.95rem] text-ink-soft">Preview kept private.</p> : null}
    </li>
  );
}

function OrderList({ party, members }: { party: PublicParty; members: PublicMember[] }) {
  const all = members.map((m) => {
    const step = m.steps.at(-1)!, { dress, layer } = wear(step);
    return { m, dress, layer, ok: step.overall, price: dress.price + (layer?.price ?? 0) };
  });
  // A dress that doesn't cover someone is nothing to buy, so it stays out of the list and out of the total.
  const rows = all.filter((r) => r.ok === "covered"), open = all.filter((r) => r.ok !== "covered"), waiting = party.members.filter((m) => !m.steps.length);
  const total = rows.reduce((n, r) => n + r.price, 0), missing = [...open.map((r) => r.m.name), ...waiting.map((m) => m.name)];
  const text = [party.title, ...rows.map((r) => `${r.m.name}: ${outfitName(r.dress, r.layer)}, ${r.dress.colourName}, size ${r.m.size}, ${money(r.price)}`), `Total: ${money(total)}`, ...(missing.length ? [`Not in this order yet: ${list(missing)}`] : [])].join("\n");
  return (
    <section aria-labelledby="order" className="mx-auto mt-24 max-w-[1100px]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 id="order" className="text-[clamp(2.2rem,4.8vw,4.4rem)]">{!rows.length ? "Nothing to order yet" : missing.length ? "The order so far" : "One order for the group"}</h2>
        {rows.length ? <CopyButton text={text}>Copy order list</CopyButton> : null}
      </div>
      {rows.length ? (
        <table className="mt-6 w-full border-collapse text-left">
          <caption className="sr-only">Outfit, size and price for each person</caption>
          <thead className="text-[0.95rem] text-ink-soft">
            <tr className="border-b border-ink"><th className="py-2 pr-3 font-medium">Person</th><th className="py-2 pr-3 font-medium">Outfit</th><th className="py-2 pr-3 font-medium">Size</th><th className="py-2 text-right font-medium">Price</th></tr>
          </thead>
          <tbody>
            {rows.map(({ m, dress, layer, price }) => (
              <tr key={m.id} className="border-b border-rule align-top">
                <th scope="row" className="py-3 pr-3 font-semibold">{m.name}</th>
                <td className="py-3 pr-3">{outfitName(dress, layer)}</td>
                <td className="py-3 pr-3">{m.size}</td>
                <td className="py-3 text-right tabular-nums">{money(price)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><th scope="row" colSpan={3} className="py-4 text-left font-semibold">{missing.length ? `Total for ${rows.length} of ${party.members.length}` : "Total"}</th><td className="py-4 text-right text-lg font-bold tabular-nums">{money(total)}</td></tr></tfoot>
        </table>
      ) : null}
      {missing.length ? (
        <div className="mt-6 border border-control bg-white p-4 sm:p-5">
          <h3 className="font-semibold">Not in the order yet</h3>
          <ul className="mt-2 grid gap-2">
            {open.map(({ m, dress, layer, ok }) => <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="font-medium">{m.name}</span><span className="text-ink-soft">last tried {outfitName(dress, layer)}</span><VerdictChip verdict={ok} /></li>)}
            {waiting.map((m) => <li key={m.id}><span className="font-medium">{m.name}</span> <span className="text-ink-soft">is still in the fitting</span></li>)}
          </ul>
        </div>
      ) : null}
      <p className="mt-4 max-w-[62ch] text-[0.95rem] text-ink-soft">Sizes are the ones people entered. A try-on can&apos;t tell you whether a size will fit.</p>
    </section>
  );
}

function BoardSkeleton() {
  return (
    <div className="px-5 pt-[6vh] sm:px-8 lg:px-12" role="status">
      <span className="sr-only">Loading the party</span>
      <div className="h-5 w-56 bg-stage" /><div className="mt-4 h-14 w-80 max-w-full bg-stage" />
      <div className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="aspect-[2/5] bg-stage" />)}</div>
    </div>
  );
}
