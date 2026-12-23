import Link from "next/link";
import { Collection } from "@/components/Collection";
import { CurtainScene } from "@/components/CurtainScene";
import { HeroFilm } from "@/components/HeroFilm";
import { HeroFitting } from "@/components/HeroFitting";
import { RealFitting } from "@/components/RealFitting";
import { Reveal } from "@/components/Reveal";
import { ScrollStory } from "@/components/ScrollStory";
import { Statement } from "@/components/Statement";

export default function Home() {
  return (
    <>
      <HeroFilm />
      <div className="relative z-10 bg-paper px-5 py-[22vh] sm:px-8">
        <Statement>Picking matching outfits is easy until someone&apos;s arms show. Coverline puts the dress on each person and checks it against how much they want covered.</Statement>
      </div>
      <HeroFitting />
      <ScrollStory />
      <RealFitting />
      <Collection />
      <CurtainScene />
      <section aria-labelledby="start" className="relative z-10 bg-paper px-5 py-[20vh] text-center sm:px-8">
        <Reveal><h2 id="start" className="mx-auto max-w-[9em] text-[clamp(3rem,8.4vw,8rem)]">Start with the dress you love</h2></Reveal>
        <Reveal delay={140} className="mt-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-3">
          <Link href="/new" className="btn btn-primary">Start your own party</Link>
          <Link href="/p/demo" className="line-link min-h-11">Look at the demo first</Link>
        </Reveal>
      </section>
    </>
  );
}
