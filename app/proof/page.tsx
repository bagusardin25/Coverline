import type { Metadata } from "next";
import Link from "next/link";
import { FIRST_FAILED, FIRST_RUNS, proofOf, seconds, type Proof } from "@/lib/proof";
import { liveReady, service } from "@/lib/server/instance";
import { CLOSE_SLACK, COVERED_SLACK } from "@/lib/verdict";

export const metadata: Metadata = { title: "Proof" };
/** The figures come from the real try-ons people have made, so they're read on every visit. */
export const dynamic = "force-dynamic";

async function figures(): Promise<{ proof: Proof; current: boolean }> {
  if (!liveReady()) return { proof: proofOf([]), current: true };
  try { return { proof: await service().proof(), current: true }; } catch (e) { console.error("proof", e); return { proof: proofOf([]), current: false }; }
}

const runs = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default async function ProofPage() {
  const { proof: p, current } = await figures();
  const rows: { what: string; figure: string | null; from: string; how: string }[] = [
    { what: "Time for a try-on", figure: `${seconds(p.medianMs!)}`, from: `The median of ${p.timed} try-ons. The slowest took ${seconds(p.slowestMs!)}.`, how: "From sending it to Clothsy AI to the finished picture. We look every few seconds, so it can be up to three seconds less. Try-ons nobody was watching aren't timed." },
    { what: "Answers people agree with", figure: p.asked ? `${p.right} of ${p.asked}` : null, from: p.asked ? "Asked of the person in the picture." : "Nobody has been asked yet.", how: "After a fitting with their own photo, we ask people whether we got it right. Borrowed models aren't counted." },
    { what: "Try-ons per person", figure: p.perPerson ? p.perPerson.toFixed(1) : null, from: p.people ? `${runs(p.people, "finished fitting")}, ${p.covered} ended covered.` : "No finished fittings counted yet.", how: "How many it took to get someone covered, or to find out that the store can't." },
    { what: "Predicted dresses that worked", figure: p.predicted ? `${p.predictedRight} of ${p.predicted}` : null, from: p.predicted ? "Tried on for real after we said they should work." : "None tried on for real yet.", how: "Before a fix, we say whether it should work. Then the try-on shows whether it did." },
    { what: "Answers we refused to give", figure: p.answers ? `${p.cantTell} of ${p.answers}` : null, from: p.answers ? "Part of the picture couldn't be read." : "No answers counted yet.", how: "A low number isn't the goal. A wrong answer is worse than no answer." },
  ];
  return (
    <div className="mx-auto max-w-[1040px] px-5 pb-24 pt-[8vh] sm:px-8">
      <h1 className="page-heading text-[clamp(2.8rem,7vw,6rem)]">What we&apos;ve measured</h1>
      <p className="mt-4 max-w-[60ch] text-lg text-ink-soft">Every figure here comes from real try-ons by Clothsy AI, {runs(p.done, "finished one")} so far{p.failed ? `, and ${p.failed} that failed` : ""}. {p.done < 30 ? "That's too few to promise anything, so each figure says how many it's based on." : "Each figure says how many it's based on."} The demo party is simulated and isn&apos;t counted.</p>
      {current ? null : <p role="status" className="mt-3 max-w-[60ch] text-lg">The newest figures didn&apos;t load, so this only shows our first runs.</p>}

      <dl className="mt-12 border-t border-ink">
        {rows.map((r) => (
          <div key={r.what} className="grid gap-x-10 gap-y-2 border-b border-rule py-7 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:items-baseline">
            <dt className="text-lg font-bold md:order-2">{r.what}<span className="mt-1 block max-w-[52ch] text-base font-normal text-ink-soft">{r.how}</span></dt>
            <dd className="md:order-1"><span className={`block font-display leading-none ${r.figure ? "text-[clamp(2.6rem,5.4vw,4.4rem)]" : "text-[clamp(1.8rem,3.4vw,2.6rem)] text-ink-soft"}`}>{r.figure ?? "Not yet"}</span><span className="mt-2 block">{r.from}</span></dd>
          </div>
        ))}
      </dl>

      <h2 className="mt-16 text-[clamp(1.8rem,3.6vw,2.6rem)]">Our first runs, one by one</h2>
      <table className="mt-5 w-full border-collapse text-left">
        <caption className="sr-only">Each of the first real try-ons and how long it took</caption>
        <tbody>
          {FIRST_RUNS.map((r) => <tr key={r.what} className="border-b border-rule"><th scope="row" className="py-3 pr-4 font-normal">{r.what}</th><td className="py-3 text-right font-semibold tabular-nums">{(r.ms / 1000).toFixed(1)} s</td></tr>)}
          <tr className="border-b border-rule"><th scope="row" className="py-3 pr-4 font-normal">Failed before it started. It cost no credit</th><td className="py-3 text-right font-semibold tabular-nums">{FIRST_FAILED}</td></tr>
        </tbody>
      </table>
      <p className="mt-4 max-w-[62ch] text-ink-soft">All on 23 December 2026. The people in them are AI-generated.</p>

      <h2 className="mt-16 text-[clamp(1.8rem,3.6vw,2.6rem)]">Predicting the next dress</h2>
      <p className="mt-4 max-w-[62ch]">What we read from the first of those try-ons predicted the second to within 5% of the length of each limb. Later we also predicted that a longer dress would cover the same person, and the try-on agreed. That&apos;s one person, so it&apos;s a good sign and not a result.</p>

      <h2 className="mt-16 text-[clamp(1.8rem,3.6vw,2.6rem)]">How the check decides</h2>
      <p className="mt-4 max-w-[62ch]">For each limb we find how far down it&apos;s covered and compare that with the person&apos;s line. Up to {COVERED_SLACK * 100}% of the limb&apos;s length short still counts as covered, and up to {CLOSE_SLACK * 100}% is a close call. Anything more isn&apos;t covered. These limits are first guesses, and we&apos;ll set them again from what people tell us.</p>
      <Link href="/p/demo" className="btn btn-secondary mt-8">Open the demo party</Link>
    </div>
  );
}
