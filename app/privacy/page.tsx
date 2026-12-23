import type { Metadata } from "next";
import { LIVE_BUILD } from "@/lib/api";

export const metadata: Metadata = { title: "Your photo and data" };

const ROWS = [
  { what: "Your photo", where: "Location and camera details are removed on your phone. Then it's sent to Clothsy AI to make the try-on. We don't keep a copy.", time: "Clothsy deletes uploads within 35 days" },
  { what: "Your previews", where: "Stored so you can come back to them. The group sees them only if you share.", time: "14 days, or when you delete" },
  { what: "Your line", where: "Used to check your outfit. The board shows the result.", time: "14 days, or when you delete" },
  { what: "Name and size", where: "Shown to the group and on the order list.", time: "14 days, or when you delete" },
];

export default function Privacy() {
  return (
    <div className="mx-auto max-w-[1040px] px-5 pb-24 pt-[8vh] sm:px-8">
      <h1 className="page-heading text-[clamp(2.8rem,7vw,6rem)]">What happens to your photo</h1>
      <p className="mt-4 max-w-[60ch] text-lg text-ink-soft">{LIVE_BUILD ? "This is what happens in a real try-on. Simulated previews, including the demo party, run in your browser and send nothing anywhere." : "This is how the live version will work. The build you're looking at runs in your browser and sends nothing anywhere."}</p>
      <dl className="mt-10 border-t border-ink">
        {ROWS.map((r) => (
          <div key={r.what} className="grid gap-1 border-b border-rule py-4 md:grid-cols-[2fr_5fr_3fr] md:gap-6">
            <dt className="text-lg font-bold">{r.what}</dt><dd>{r.where}</dd><dd className="text-ink-soft">{r.time}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-8 max-w-[62ch]">To delete everything at once, open your fitting and choose &ldquo;Delete my data&rdquo;. Coverline is for adults only, and every person has to agree for themselves.</p>
    </div>
  );
}
