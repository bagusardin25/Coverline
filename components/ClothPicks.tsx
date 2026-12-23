"use client";

import { Check, Minus, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { isLive } from "@/lib/api";
import { clothName, list, outfitName } from "@/lib/parts";
import { rankCloths, works } from "@/lib/predict";
import type { Fit, Guess, PublicMember, PublicParty } from "@/lib/types";
import { garment, storeFor } from "@/mocks/catalog";
import { Figure3D, Stage3D } from "./Stage3D";
import { crowd, DressPicture, SimulatedTag } from "./ui";

const LOOK: Record<Guess, { name: string; cls: string; Icon: typeof Check }> = {
  yes: { name: "Works, tried on", cls: "border-transparent bg-covered-tint text-covered", Icon: Check },
  likely: { name: "Should work", cls: "border-covered text-covered", Icon: Check },
  maybe: { name: "Too close to call", cls: "border-close text-close", Icon: Minus },
  no: { name: "Falls short", cls: "border-short text-short", Icon: X },
};

/** A dashed edge means it was worked out, not tried on. */
export function GuessChip({ guess }: { guess: Guess }) {
  const { name, cls, Icon } = LOOK[guess];
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-[2px] border border-dashed px-1.5 py-px text-[0.8125rem] font-semibold ${cls}`}><Icon aria-hidden size={14} strokeWidth={2.6} />{name}</span>;
}

export const cutName = (f: Fit) => (f.garmentId ? outfitName(garment(f.garmentId), f.layerId ? garment(f.layerId) : null) : null);

/** Every cloth in the store, on the whole group at once. Worked out from the try-ons they already have. */
export function ClothPicks({ party }: { party: PublicParty }) {
  const [picked, setPicked] = useState<string | null>(null);
  const cloths = rankCloths(party.members), n = cloths[0]?.people.length ?? 0;
  if (n < 2) return null;
  const out = party.members.filter((m) => !m.fits).map((m) => m.name), all = out.length ? `these ${n}` : "everyone", whole = n === 2 ? "both" : `all ${n}`;
  const own = garment(party.garmentId).family, full = cloths.filter((c) => c.works === n), others = full.filter((c) => c.family !== own);
  const title = others.length ? `${list(others.map((c) => clothName(c.family)))} should suit ${all}${full.length > others.length ? " too" : ""}`
    : full.length ? `${clothName(own)} is the one for ${all}` : `No cloth suits ${all} yet`;
  const shown = cloths.find((c) => c.family === picked) ?? others[0] ?? cloths[0]!, store = storeFor(isLive(party.token)), first = store.find((g) => g.family === shown.family)!;
  const tried = shown.people.every((p) => p.fit.guess === "yes");
  return (
    <section aria-labelledby="cloths" className="mt-24">
      <h2 id="cloths" className="max-w-[16em] text-[clamp(2.2rem,4.8vw,4.4rem)]">{title}</h2>
      <p className="mt-5 max-w-[60ch] text-lg text-ink-soft">A try-on shows how a dress sits on someone. From that, Coverline works out the rest of the store without making new ones. Only a try-on can confirm it.</p>
      {out.length ? <p className="mt-3 max-w-[60ch] text-lg text-ink-soft">Not counted yet: {list(out)}. People can count themselves in at the end of their fitting.</p> : null}

      <div className="mt-8 flex flex-wrap items-center justify-between gap-x-8 gap-y-5">
        <div role="group" aria-label="Cloth" className="grid w-full auto-cols-fr grid-flow-col border border-control sm:w-auto">
          {cloths.map((c) => {
            const on = c === shown;
            return (
              <button key={c.family} type="button" aria-pressed={on} onClick={() => setPicked(c.family)} className={`flex min-h-16 items-center gap-3 px-3 py-2 text-left leading-tight transition-colors duration-500 ease-[var(--ease-luxe)] sm:px-6 ${on ? "bg-ink text-white" : "hover:bg-stage"}`}>
                <span aria-hidden className="h-9 w-2 shrink-0 ring-1 ring-white/40" style={{ background: store.find((g) => g.family === c.family)!.colour }} />
                <span><span className="block text-[1.05rem] font-semibold">{clothName(c.family)}</span><span className={`block text-[0.9rem] ${on ? "" : "text-ink-soft"}`}>{c.works === n ? whole.replace(/^./, (x) => x.toUpperCase()) : `${c.works} of ${n}`}</span></span>
              </button>
            );
          })}
        </div>
        <p aria-live="polite" className="text-lg"><span className="font-semibold">{first.colourName}. </span>{shown.works ? `${tried ? "Works" : "Should work"} for ${shown.works === n ? whole : `${shown.works} of ${n}`}.` : "Falls short for everyone, or is too close to call."} {shown.family === own ? "This is the party's own cloth." : <Link href={`/new?dress=${first.id}`} className="link">Start a party with {clothName(shown.family)}</Link>}</p>
      </div>

      <div className="relative -mx-5 mt-6 bg-stage pt-10 sm:-mx-8 lg:-mx-12">
        <Stage3D explain className="-mt-10 pt-10">
          <SimulatedTag className="absolute -top-10 left-0" />
          <ul className={crowd(n)}>
            {shown.people.map(({ member, fit }) => <Wearer key={member.id} member={member} fit={fit} />)}
          </ul>
        </Stage3D>
      </div>
    </section>
  );
}

function Wearer({ member: m, fit }: { member: PublicMember; fit: Fit }) {
  const dress = fit.garmentId ? garment(fit.garmentId) : null, layer = fit.layerId ? garment(fit.layerId) : null, name = cutName(fit);
  return (
    <li className="flex min-w-0 flex-col">
      <Figure3D model={m.model} dress={dress} layer={layer} line={m.line} curtain={!dress} label={name ? `3D figure of ${m.name} in ${name}` : `${m.name} keeps the cut private.`}
        className="mx-auto w-full max-w-[200px] md:!aspect-auto md:h-[min(50vh,520px)] md:max-w-none" />
      <h3 className="mt-3 font-display text-[1.7rem] leading-tight">{m.name}</h3>
      <p className="mb-2 mt-1 text-[0.95rem] leading-snug text-ink-soft">{name ?? "Only the answer is shared."}</p>
      <span><GuessChip guess={fit.guess} /></span>
    </li>
  );
}

/** For one person, on their own phone: what else would suit them. */
export function AlsoForYou({ fits, again, live }: { fits: Fit[]; again: boolean; live: boolean }) {
  const good = fits.filter((f) => works(f.guess));
  if (!good.length) return null;
  return (
    <section aria-labelledby="also" className="mt-10 border-t border-ink pt-6">
      <h2 id="also" className="text-[clamp(1.7rem,3vw,2.4rem)]">{again ? "These should work too" : "These should work for you"}</h2>
      <p className="mt-2 text-ink-soft">Worked out from the try-on you just made. It didn&apos;t use another one, so it&apos;s a good guess, not a promise.</p>
      <ul className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3">
        {good.map((f) => (
          <li key={f.family}>
            <span className="block aspect-[3/4] overflow-clip bg-stage"><DressPicture garment={garment(f.garmentId!)} live={live} sizes="(min-width: 768px) 190px, 45vw" className="size-full" /></span>
            <span className="mb-1.5 mt-3 block font-semibold leading-snug">{cutName(f)}</span>
            <GuessChip guess={f.guess} />
          </li>
        ))}
      </ul>
    </section>
  );
}
