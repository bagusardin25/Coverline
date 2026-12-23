import Link from "next/link";
import { STORE_NAME } from "@/mocks/catalog";
import { Reveal } from "./Reveal";

export { SiteHeader } from "./SiteHeader";

export function SiteFooter() {
  return (
    <footer className="relative z-10 mt-auto overflow-clip bg-ink text-white">
      <div className="px-5 pt-16 sm:px-8 lg:px-12 lg:pt-24">
        <div className="grid gap-10 md:grid-cols-[1fr_auto]">
          <p className="max-w-[56ch] text-[#c3ccc5]">
            Try-on shows how an outfit looks and what it covers. It doesn&apos;t show size or fit. {STORE_NAME} is a fictional store, and the figures are 3D models, not real people.
          </p>
          <ul className="flex flex-wrap gap-x-8 gap-y-1 md:justify-end">
            {[["/p/demo", "Demo party"], ["/new", "Start a party"], ["/proof", "Proof"], ["/privacy", "What happens to your photo"]].map(([href, name]) => (
              <li key={href}><Link href={href!} className="line-link min-h-11">{name}</Link></li>
            ))}
          </ul>
        </div>
      </div>
      <Reveal early className="mark mt-12 px-5 sm:px-8 lg:mt-20 lg:px-12"><p aria-hidden className="-mb-[0.17em] whitespace-nowrap text-center font-display text-[21.5vw] leading-[0.95] tracking-[-0.035em]">Coverline</p></Reveal>
    </footer>
  );
}
