import type { Metadata } from "next";
import Link from "next/link";
import { CLOSE_SLACK, COVERED_SLACK } from "@/lib/verdict";

export const metadata: Metadata = { title: "Proof" };

const PLANNED = [
  { what: "Try-on latency", how: "Time from starting a Clothsy try-on to the finished image. We'll report the median and the slowest 5%." },
  { what: "Agreement with people", how: "The same renders labelled by hand, part by part, then compared with the automatic answer." },
  { what: "Try-ons per person", how: "How many renders it took to get someone covered, or to find out the store can't." },
  { what: "Dresses we predicted", how: "How often a dress we said should work was covered once that person really tried it on." },
  { what: "Can't tell", how: "How often the check refused to answer. A low number isn't the goal. A wrong answer is worse." },
];

export default function Proof() {
  return (
    <div className="mx-auto max-w-[1040px] px-5 pb-24 pt-[8vh] sm:px-8">
      <h1 className="page-heading text-[clamp(2.8rem,7vw,6rem)]">Too few real runs yet</h1>
      <p className="mt-4 max-w-[60ch] text-lg text-ink-soft">The demo party uses simulated previews. Parties started with a try-on code get real ones from Clothsy AI, but there haven&apos;t been enough yet for figures we&apos;d stand behind. Those will go here, with the number of runs next to each one.</p>
      <h2 className="mt-14 text-[clamp(1.8rem,3.6vw,2.6rem)]">What we&apos;ll measure</h2>
      <dl className="mt-5 border-t border-ink">
        {PLANNED.map((r) => (
          <div key={r.what} className="grid gap-1 border-b border-rule py-4 md:grid-cols-[2fr_5fr_1fr] md:gap-6">
            <dt className="text-lg font-bold">{r.what}</dt><dd className="text-ink-soft">{r.how}</dd><dd className="font-medium md:text-right">Not yet</dd>
          </div>
        ))}
      </dl>
      <h2 className="mt-14 text-[clamp(1.8rem,3.6vw,2.6rem)]">How the check decides</h2>
      <p className="mt-4 max-w-[62ch]">For each limb we find how far down it&apos;s covered and compare that with the person&apos;s line. Up to {COVERED_SLACK * 100}% of the limb&apos;s length short still counts as covered, and up to {CLOSE_SLACK * 100}% is a close call. Anything more shows. These limits are first guesses, and we&apos;ll set them again from labelled renders.</p>
      <Link href="/p/demo" className="btn btn-secondary mt-8">Open the demo party</Link>
    </div>
  );
}
