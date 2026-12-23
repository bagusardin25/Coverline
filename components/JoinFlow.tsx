"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { apiFor, isLive } from "@/lib/api";
import { asset, isSlow } from "@/lib/device";
import { ApiError } from "@/lib/errors";
import { runFitting, type FittingEvent } from "@/lib/fitting";
import { setMyId, myId } from "@/lib/mine";
import { money } from "@/lib/parts";
import { PhotoProblem, preparePhoto } from "@/lib/photo";
import type { BodyMap } from "@/lib/body-map";
import type { CoverageLine, FittingStep, LimbPart, Measurement, Member, ModelId, PublicParty, Render, Size } from "@/lib/types";
import { garment } from "@/mocks/catalog";
import { MODELS } from "@/mocks/people";
import { simulateMeasurement } from "@/mocks/simulate";
import { Cast } from "./Cast";
import { cut } from "./Collection";
import { DeleteMine, Fitting, type Picture } from "./Fitting";
import { LineControls } from "./LineControls";
import { Figure3D, Stage3D } from "./Stage3D";
import { TryOnPhoto } from "./TryOnPhoto";
import { SimulatedTag } from "./ui";

const SIZES: Size[] = ["XS", "S", "M", "L", "XL", "XXL"];
const STEPS = ["About you", "Your photo", "Coverage", "Your fitting"];
/** Where the lines start. Someone who covers their hair starts fully covered: a dress that covers too much is easier to spot than one that quietly covers too little. */
const OPEN: CoverageLine = { arm: 0.51, leg: 0.75, neck: 0.35, hair: false }, FULL: CoverageLine = { arm: 1, leg: 1, neck: 1, hair: true };
const isDone = (steps: FittingStep[]) => ["done", "stop"].includes(steps.at(-1)?.next.action ?? "");

export function JoinFlow({ token }: { token: string }) {
  const live = isLive(token), api = apiFor(token);
  const [party, setParty] = useState<PublicParty | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [size, setSize] = useState<Size | "">("");
  const [consent, setConsent] = useState(false);
  const [tried, setTried] = useState(false);
  const [model, setModel] = useState<ModelId | null>(null);
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [line, setLine] = useState<CoverageLine>(OPEN);
  /** True once they moved a line themselves, so we never move it back. */
  const [touched, setTouched] = useState(false);
  const [member, setMember] = useState<Member | null>(null);
  const [event, setEvent] = useState<FittingEvent | null>(null);
  const [steps, setSteps] = useState<FittingStep[]>([]);
  const [finished, setFinished] = useState(false);
  const [failure, setFailure] = useState<{ message: string; code: string } | null>(null);
  const [viewed, setViewed] = useState<number | null>(null);
  const [sharing, setSharing] = useState(false);
  const [counted, setCounted] = useState(false);
  const [deleted, setDeleted] = useState(false);
  /** Finished try-ons, by render. Kept as local addresses, because the pictures only open with this person's own key. */
  const [pictures, setPictures] = useState<Record<string, Picture>>({});
  const [picturesFailed, setPicturesFailed] = useState(false);
  /** The photo the try-ons were made from. */
  const [before, setBefore] = useState<{ url: string; name: string } | null>(null);
  const opened = useRef<string[]>([]);
  /** The photo you're about to use, with your lines on it. Found before anything is sent, so an unusable photo costs no credit. */
  const [outline, setOutline] = useState<{ url: string; map: BodyMap | null; state: "looking" | "ready" | "failed" } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    let current = true;
    const urls = opened.current, from = apiFor(token), id = myId(token);
    // Whoever has been here before gets their own answers and result back.
    const mine = id ? from.getMember(id).catch((e: unknown) => { if (e instanceof ApiError && e.code === "NOT_FOUND") setMyId(token, null); return null; }) : null;
    Promise.all([from.getParty(token), mine]).then(([p, m]) => { if (!current) return; if (m) { restore(m); if (!m.ownPhoto && isLive(token)) setBefore({ url: asset(MODELS[m.model].photo!), name: "Before" }); void fetchPictures(m.steps); } setParty(p); }, (e: Error) => { if (current) setMissing(e.message); });
    return () => { current = false; abort.current?.abort(); urls.forEach((u) => URL.revokeObjectURL(u)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);
  useEffect(() => {
    if (!live || step !== 2) return;
    let current = true;
    setOutline(null);
    void (async () => {
      const file = await photoToSend();
      if (!file || !current) return;
      const url = URL.createObjectURL(file);
      opened.current.push(url);
      setOutline({ url, map: null, state: "looking" });
      const { map } = await (await import("@/lib/measure")).readPicture(file);
      if (!current) return;
      if (map && (map.limbs.armL || map.limbs.armR) && (map.limbs.legL || map.limbs.legR)) return setOutline({ url, map, state: "ready" });
      setPhotoError("We couldn't see one person from head to feet in this photo. Stand a little further back and try another one.");
      go(1);
    })().catch(() => { if (current) setOutline({ url: "", map: null, state: "failed" }); });
    return () => { current = false; };
  }, [live, step]);
  // The check needs about 26 MB of models. Fetching them while people fill in their details means nobody waits for it later.
  useEffect(() => { if (live && step >= 1 && !isSlow()) void import("@/lib/measure").then((m) => m.loadModels()).catch(() => {}); }, [live, step]);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);

  const go = (n: number) => {
    setStep(n);
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() => heading.current?.focus());
  };

  /** Puts someone's saved answers on the screen, and their result if they finished. */
  function restore(m: Member) {
    setMember(m); setName(m.name); setSize(m.size); setLine(m.line); setTouched(true); setModel(m.ownPhoto ? null : m.model); setConsent(m.ownPhoto); setSharing(m.sharePreview); setCounted(m.shareFit);
    if (!isDone(m.steps)) return;
    setSteps(m.steps); setFinished(true); setFailure(null); setEvent(null); setViewed(null); setStep(3);
  }

  /** The finished pictures, for someone who comes back. The newest one first. */
  async function fetchPictures(from: FittingStep[]) {
    if (!isLive(token)) return;
    for (const { render } of [...from].reverse()) {
      try {
        const file = await apiFor(token).getImage(render);
        if (!file) continue;
        const url = URL.createObjectURL(file);
        opened.current.push(url);
        setPictures((all) => ({ ...all, [render.id]: { url, map: null } }));
        if (isSlow()) continue;
        const { map } = await (await import("@/lib/measure")).readPicture(file);
        setPictures((all) => ({ ...all, [render.id]: { url, map } }));
      } catch { setPicturesFailed(true); }
    }
  }

  if (missing) return <Notice title="This invite didn't open" text={missing} />;
  if (deleted) return <Notice title="Everything is deleted" text="Your name, size, line and previews are gone from this party." />;
  if (!party) return <p role="status" className="mx-auto max-w-[560px] px-5 py-16 text-lg text-ink-soft">Opening your invite…</p>;

  const dress = garment(party.garmentId);
  // Your own photo gets a drawn figure too, for setting the line. It wears a headscarf when you keep your hair covered.
  const figure: ModelId = photo ? (line.hair ? "aisyah" : "maya") : model ?? member?.model ?? "maya";
  const own = !!photo || (!model && !!member?.ownPhoto), done = !!member && isDone(member.steps);
  const scarf = !photo && MODELS[figure].headscarf !== null;
  const models = Object.values(MODELS).filter((m) => !live || m.photo);
  const setPart = (p: LimbPart, v: number) => { setTouched(true); setLine((l) => ({ ...l, [p]: v })); };
  const setHair = (hair: boolean) => setLine((l) => (touched ? { ...l, hair } : hair ? FULL : OPEN));

  function borrow(id: ModelId) {
    const hair = MODELS[id].headscarf !== null;
    setModel(id); setPhoto(null); setPhotoError(null); setConsent(false);
    // A headscarf hides the neckline, so that line goes with the model.
    setLine((l) => (touched ? { ...l, hair, neck: hair ? 1 : l.neck === 1 ? OPEN.neck : l.neck } : hair ? FULL : OPEN));
  }

  async function pickPhoto(file: File | undefined) {
    if (!file) return;
    setPhotoError(null);
    try {
      const ready = await preparePhoto(file);
      setPhoto({ file: ready, url: URL.createObjectURL(ready) });
      setModel(null); setConsent(false);
    } catch (e) { setPhotoError(e instanceof PhotoProblem ? e.message : "This file didn't open as a photo. Try another one."); }
  }

  /** What goes to Clothsy: your own photo, or the picture of the model you borrowed. */
  async function photoToSend(): Promise<File | null> {
    if (!live) return null;
    if (photo) return photo.file;
    const res = await fetch(asset(MODELS[figure].photo!));
    if (!res.ok) throw new ApiError("FAILED", "The model's picture didn't load. Try again.");
    return new File([await res.blob()], "model.jpg", { type: "image/jpeg" });
  }

  async function read(r: Render): Promise<Measurement> {
    const picture = await api.getImage(r);
    if (!picture) return simulateMeasurement(garment(r.garmentId), r.layerId ? garment(r.layerId) : null, figure);
    const url = URL.createObjectURL(picture);
    opened.current.push(url);
    setPictures((all) => ({ ...all, [r.id]: { url, map: null } }));
    try {
      const { measurement, map } = await (await import("@/lib/measure")).readPicture(picture);
      setPictures((all) => ({ ...all, [r.id]: { url, map } }));
      return measurement;
    }
    catch (e) { console.error(e); throw new ApiError("FAILED", "Your try-on is ready, but the check didn't load. Try again, it won't cost another try-on."); }
  }

  async function start(existing: Member | null) {
    // Your own photo isn't kept anywhere, so a new fitting needs it again.
    if (live && own && !photo && !existing) { setPhotoError("Please add your photo again. We don't keep a copy."); return go(1); }
    setFailure(null); setSteps([]); setEvent(null); setFinished(false); setViewed(null); setPicturesFailed(false);
    go(3);
    abort.current?.abort();
    const controller = (abort.current = new AbortController());
    try {
      // Coming back with another photo or line replaces your earlier answers instead of adding you twice.
      if (!existing && member) { await api.deleteMember(member.id).catch(() => {}); setMember(null); setMyId(token, null); }
      // Someone new starts private, so the boxes have to say so too.
      if (!existing) { setSharing(false); setCounted(false); }
      const m = existing ?? (await api.addMember(token, { name: name.trim(), size: size as Size, line, sharePreview: false, ownPhoto: own, consent: own && consent, model: figure }));
      setMember(m); setMyId(token, m.id);
      // Finishing a fitting after a reload: the server still has the photo's id for a day.
      if (!live || !own || photo) {
        const file = await photoToSend();
        if (file) { const url = URL.createObjectURL(file); opened.current.push(url); setBefore({ url, name: photo ? "Your photo" : "Before" }); }
        await api.uploadPhoto(m.id, file);
      }
      const all = await runFitting({
        api, member: m, garmentId: dress.id, pollMs: live ? 1500 : 400, signal: controller.signal, measure: read,
        onEvent: (e) => { setEvent(e); if (e.phase === "step") setSteps((now) => [...now, e.result]); },
      });
      setMember((now) => (now?.id === m.id ? { ...now, steps: all } : now));
      setFinished(true);
    } catch (e) {
      if (controller.signal.aborted) return;
      setFailure({ message: e instanceof Error ? e.message : "Something went wrong.", code: e instanceof ApiError ? e.code : "FAILED" });
    }
  }

  async function share(change: { sharePreview?: boolean; shareFit?: boolean }) {
    if (!member) return;
    const was = { sharePreview: sharing, shareFit: counted }, show = (v: typeof was) => { setSharing(v.sharePreview); setCounted(v.shareFit); };
    show({ ...was, ...change });
    // The box must never say something the group's board doesn't.
    try { await api.setSharing(member.id, change); setMember((m) => m && { ...m, ...change }); } catch { show(was); }
  }

  async function remove() {
    if (!member) return;
    abort.current?.abort();
    await api.deleteMember(member.id);
    setMyId(token, null); setDeleted(true);
  }

  const aboutMissing = [!name.trim() && "your name", !size && "your size"].filter(Boolean) as string[];
  const ready = photo ? consent : !!model;

  return (
    <div className="mx-auto max-w-[1200px] px-5 pb-24 pt-6 sm:px-8 lg:pt-10">
      <p className="font-medium text-ink-soft">{party.title}. The group picked {dress.name} in {dress.colourName.toLowerCase()}, {money(dress.price)}.</p>
      <ol aria-label="Progress" className="mt-4 grid grid-cols-4 gap-1.5">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? "step" : undefined} className={`border-t-[3px] pt-1.5 text-sm ${i <= step ? "border-ink" : "border-rule text-ink-soft"} ${i === step ? "font-bold" : ""}`}>{s}</li>
        ))}
      </ol>

      {member && step < 3 ? (
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 border border-control bg-white p-4">
          <p className="mr-auto">You&apos;re already in this party as <span className="font-semibold">{member.name}</span>. {done ? "Going on replaces your result." : "Your fitting wasn't finished."}</p>
          {done ? <button type="button" className="btn btn-secondary" onClick={() => { restore(member); go(3); }}>Keep my result</button> : <button type="button" className="btn btn-secondary" onClick={() => { restore(member); void start(member); }}>Finish my fitting</button>}
          <DeleteMine onDelete={remove} />
        </div>
      ) : null}

      {step === 0 ? (
        <div className="mt-8 grid items-start gap-x-14 gap-y-7 md:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] md:grid-rows-[auto_1fr]">
          <h1 ref={heading} tabIndex={-1} className="text-[clamp(2.3rem,6vw,4.4rem)] outline-none">See the dress on you first</h1>
          <figure className="flex items-center gap-5 md:order-last md:col-start-2 md:row-span-2 md:row-start-1 md:block">
            <span className="block w-28 shrink-0 overflow-clip bg-stage md:w-full"><Cast id={dress.id} alt={dress.title} eager sizes="(min-width: 768px) 480px, 112px" className="aspect-[3/4] size-full object-cover md:aspect-[4/5]" /></span>
            <figcaption className="md:mt-4">
              <span className="block font-display text-[1.7rem] leading-tight">{dress.name}</span>
              <span className="mt-1 block text-ink-soft">{cut(dress)}. {money(dress.price)}.</span>
              <span className="mt-1 block text-ink-soft">If it doesn&apos;t cover you, we look for a longer cut in the same cloth.</span>
            </figcaption>
          </figure>
          <form noValidate onSubmit={(e) => { e.preventDefault(); setTried(true); if (!aboutMissing.length) go(1); }}>
            <label className="block font-semibold" htmlFor="name">Your name</label>
            <input id="name" className="field mt-1.5" autoComplete="given-name" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={tried && !name.trim()} />
            <label className="mt-5 block font-semibold" htmlFor="size">Size you usually buy</label>
            <select id="size" className="field mt-1.5" value={size} onChange={(e) => setSize(e.target.value as Size)} aria-invalid={tried && !size} aria-describedby="size-note">
              <option value="" disabled>Choose a size</option>
              {SIZES.map((s) => <option key={s}>{s}</option>)}
            </select>
            <p id="size-note" className="mt-2 text-[0.95rem] text-ink-soft">This is for the order list. The preview looks the same in every size, so it can&apos;t tell you whether a size will fit.</p>
            <p className="mt-6">The group will see your name, your size, the cut you end up in, its price, and whether it works. Your picture and how covered you want to be stay private unless you share them.</p>
            <p role="alert" className="mt-3 min-h-6 font-medium text-short">{tried && aboutMissing.length ? `Still needed: ${aboutMissing.join(" and ")}.` : ""}</p>
            <button className="btn btn-primary mt-3 w-full sm:w-auto">Continue</button>
          </form>
        </div>
      ) : null}

      {step === 1 ? (
        <div className="mt-8">
          <h1 ref={heading} tabIndex={-1} className="text-[clamp(2.3rem,6vw,4.4rem)] outline-none">{live ? "Add a photo, or borrow a model" : "Borrow a model, or add a photo"}</h1>
          <p className="mt-3 max-w-[56ch] text-lg text-ink-soft">{live ? "Your own photo shows the dress on you. A model shows whether it covers what you want." : "This party uses simulated previews, so a model tells you just as much as your own photo."}</p>
          <div className={`mt-7 grid gap-8 ${live ? "md:grid-cols-[2fr_3fr]" : "md:grid-cols-[3fr_2fr]"}`}>
            <div className={live ? "" : "order-last"}>
              <h2 className="!font-sans text-lg !font-bold !tracking-normal">Your own photo</h2>
              <p className="mt-1 text-[0.95rem] text-ink-soft">Face the camera, head to feet, just you in the frame.</p>
              <label className={`mt-3 flex min-h-[84px] flex-col items-center justify-center gap-1 border border-dashed border-control bg-white p-4 text-center focus-within:outline-3 focus-within:outline-chalk hover:border-ink md:min-h-[200px]`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {photo ? <img src={photo.url} alt="Your chosen photo" className="max-h-[260px] w-auto" /> : <span className="link">Choose a photo</span>}
                <span className="text-sm text-ink-soft">{photo ? "Choose a different one" : "JPEG or PNG, upright"}</span>
                <input type="file" accept="image/jpeg,image/png" className="sr-only" onChange={(e) => void pickPhoto(e.target.files?.[0])} />
              </label>
              <p role="alert" className="mt-2 font-medium text-short">{photoError}</p>
              {photo ? (
                <label className="mt-2 flex gap-3 border border-control bg-white p-4">
                  <input type="checkbox" className="mt-1 size-5 shrink-0 accent-chalk" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                  <span>{live ? <>I&apos;m 18 or over, this photo is of me, and I agree to it being sent to Clothsy AI to make a try-on. We removed the location and camera details and don&apos;t keep a copy. Clothsy deletes uploads within 35 days.</> : <>I&apos;m 18 or over and this photo is of me. It stays on this device, and the preview uses a drawn figure.</>} <Link href="/privacy" target="_blank" className="link">What happens to it</Link></span>
                </label>
              ) : null}
            </div>
            <fieldset>
              <legend className="text-lg font-bold">{live ? "Someone we made up" : "One of our 3D models"}</legend>
              {live ? <p className="mt-1 text-[0.95rem] text-ink-soft">AI-generated pictures. They aren&apos;t real people.</p> : null}
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {models.map((m) => {
                  const on = model === m.id && !photo;
                  return (
                    <label key={m.id} className={`group flex flex-col overflow-clip bg-stage text-center focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-chalk ${on ? "ring-[3px] ring-ink" : "hover:ring-1 hover:ring-control"}`}>
                      <input type="radio" name="model" className="sr-only" checked={on} onChange={() => borrow(m.id)} />
                      <Image unoptimized src={asset(live ? m.photo! : `/film/faces/${m.id}.webp`)} alt="" width={480} height={600} className="aspect-[4/5] w-full object-cover object-top transition-transform duration-[1400ms] ease-[var(--ease-luxe)] group-hover:scale-[1.045]" />
                      <span className={`px-2 py-2.5 text-[0.95rem] ${on ? "font-bold" : ""}`}>{m.label}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </div>
          <div className="mt-8 flex flex-wrap gap-3">
            <button type="button" className="btn btn-primary" disabled={!ready} onClick={() => go(2)}>{ready ? "Continue" : photo ? "Tick the box to use your photo" : "Choose a photo or model"}</button>
            <button type="button" className="btn btn-secondary" onClick={() => go(0)}>Back</button>
          </div>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="mt-8 grid gap-8 md:grid-cols-2">
          <div className="md:order-2">
            <h1 ref={heading} tabIndex={-1} className="text-[clamp(2.3rem,6vw,4.4rem)] outline-none">How covered do you want to be?</h1>
            <p className="mt-3 text-lg text-ink-soft">Drag each line to where the fabric should reach. {line.hair && !touched ? "We start you fully covered. Move a line up if you want less. " : ""}The group only sees your lines if you share your preview.</p>
          </div>
          {live && outline?.state !== "failed" ? (
            <div className="md:order-1 md:row-span-2">
              {!outline ? <div className="mx-auto aspect-[2/3] w-full max-w-[min(100%,48vh)] bg-stage" /> : <TryOnPhoto className="mx-auto w-full max-w-[min(100%,48vh)]" src={outline.url} alt={photo ? "Your photo with your lines on it" : "The model's photo with your lines on it"} map={outline.map} line={line} onLineChange={setPart} busy={outline.state === "looking"} />}
              <p role="status" className="mt-3 min-h-6 text-center text-[0.95rem] text-ink-soft">{outline?.state === "ready" ? "" : "Finding your outline. This stays on your phone."}</p>
            </div>
          ) : (
          <Stage3D explain className="bg-stage pt-8 md:order-1 md:row-span-2">
            <SimulatedTag className="absolute -top-8 left-0" />
            <Figure3D model={figure} line={line} onLineChange={setPart} label="Figure with your coverage lines" className="mx-auto h-[50vh] md:h-[min(68vh,680px)] md:!aspect-auto md:w-full" />
          </Stage3D>
          )}
          <div className="md:order-3">
            <LineControls line={line} parts={scarf ? ["arm", "leg"] : ["arm", "leg", "neck"]} onChange={setPart} />
            {scarf || photo ? (
              <label className="mt-4 flex gap-3 border border-control bg-white p-4">
                <input type="checkbox" className="mt-1 size-5 shrink-0 accent-chalk" checked={line.hair} onChange={(e) => setHair(e.target.checked)} />
                <span><span className="font-semibold">Keep my hair covered.</span> A preview that changes your headscarf won&apos;t count.</span>
              </label>
            ) : null}
            <div className="mt-7 flex flex-wrap gap-3">
              <button type="button" className="btn btn-primary" onClick={() => void start(null)}>See {dress.name} on me</button>
              <button type="button" className="btn btn-secondary" onClick={() => go(1)}>Back</button>
            </div>
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <Fitting
          heading={heading} model={figure} line={line} steps={steps} event={event} finished={finished} failure={failure}
          viewed={viewed} setViewed={setViewed} sharing={sharing} counted={counted} token={token} startDress={dress.id}
          live={live} pictures={pictures} picturesFailed={picturesFailed} before={before}
          onShare={(v) => void share({ sharePreview: v })} onCount={(v) => void share({ shareFit: v })}
          onRetry={() => (["PERSON_PHOTO_REJECTED", "PHOTO_EXPIRED"].includes(failure?.code ?? "") ? go(1) : void start(member))}
          onDelete={member ? remove : null} onChangePhoto={() => go(1)}
          onChangeLine={() => { if (live && own && !photo) { setPhotoError("Please add your photo again. We don't keep a copy."); go(1); } else go(2); }}
        />
      ) : null}
    </div>
  );
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <div className="mx-auto max-w-[640px] px-5 py-20 sm:px-8">
      <h1 className="text-4xl">{title}</h1>
      <p className="mt-4 text-lg text-ink-soft">{text}</p>
      <Link href="/p/demo" className="btn btn-secondary mt-6">Open the demo party</Link>
    </div>
  );
}
