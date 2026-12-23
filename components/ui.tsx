"use client";

import { Check, Copy, HelpCircle, Minus, X } from "lucide-react";
import { useState } from "react";
import { VERDICT_NAME } from "@/lib/parts";
import type { Garment, Verdict } from "@/lib/types";
import { Cast } from "./Cast";

const LOOK: Record<Verdict, { cls: string; Icon: typeof Check }> = {
  covered: { cls: "bg-covered-tint text-covered", Icon: Check },
  close: { cls: "bg-close-tint text-close", Icon: Minus },
  short: { cls: "bg-short-tint text-short", Icon: X },
  cant_tell: { cls: "bg-unknown-tint text-unknown", Icon: HelpCircle },
};

export function VerdictChip({ verdict, part }: { verdict: Verdict; part?: string }) {
  const { cls, Icon } = LOOK[verdict];
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-[2px] px-1.5 py-0.5 text-[0.8125rem] font-semibold ${cls}`}>
      <Icon aria-hidden size={14} strokeWidth={2.6} />
      {part ? `${part}: ${VERDICT_NAME[verdict].toLowerCase()}` : VERDICT_NAME[verdict]}
    </span>
  );
}

export function SimulatedTag({ className = "" }: { className?: string }) {
  return <span className={`inline-block bg-ink px-2 py-0.5 text-xs font-semibold text-white ${className}`}>Simulated preview</span>;
}

/** Columns for a row of people. Two or three stand together in the middle instead of leaving half the stage empty. */
export const crowd = (n: number) => `grid grid-cols-2 gap-x-2 gap-y-10 px-3 pb-10 sm:px-8 md:gap-x-6 lg:px-12 ${n === 2 ? "md:mx-auto md:max-w-[760px]" : n === 3 ? "md:mx-auto md:max-w-[1100px] md:grid-cols-3" : "md:grid-cols-4"}`;

/** The dress as it will be tried on: the store's own photo in a real party, our 3D picture in a simulated one. */
export function DressPicture({ garment: g, live, alt = "", sizes, eager = false, className = "" }: { garment: Garment; live: boolean; alt?: string; sizes: string; eager?: boolean; className?: string }) {
  if (!live || !g.photo) return <Cast id={g.id} alt={alt} sizes={sizes} eager={eager} className={`${className} object-cover`} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={g.photo} alt={alt} width={1120} height={1680} loading={eager ? "eager" : "lazy"} decoding="async" className={`${className} bg-white object-contain`} />;
}

/** Real try-ons are made by AI, and the people looking at them should know. */
export function GeneratedTag({ className = "" }: { className?: string }) {
  return <span className={`inline-block bg-ink px-2 py-0.5 text-xs font-semibold text-white ${className}`}>AI-generated try-on</span>;
}

export function CopyButton({ text, children, className = "btn btn-secondary" }: { text: string; children: string; className?: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); setState("done"); } catch { setState("failed"); }
        setTimeout(() => setState("idle"), 2200);
      }}
    >
      {state === "done" ? <Check aria-hidden size={18} /> : <Copy aria-hidden size={18} />}
      <span aria-live="polite">{state === "done" ? "Copied" : state === "failed" ? "Copy failed. Select the text instead." : children}</span>
    </button>
  );
}
