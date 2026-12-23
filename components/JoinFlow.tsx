"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { apiFor, isLive } from "@/lib/api";
import { asset, isSlow } from "@/lib/device";
import { ApiError } from "@/lib/errors";
import { runFitting, type FittingEvent } from "@/lib/fitting";
import { explain, outfitName } from "@/lib/parts";
import { PhotoProblem, preparePhoto } from "@/lib/photo";
import type { BodyMap } from "@/lib/body-map";
import type { CoverageLine, FittingStep, LimbPart, Measurement, Member, ModelId, PublicParty, Render, Size } from "@/lib/types";
import { overall } from "@/lib/verdict";
import { garment } from "@/mocks/catalog";
import { MODELS } from "@/mocks/people";
import { simulateMeasurement } from "@/mocks/simulate";
import { LineControls } from "./LineControls";
import { Figure3D, Stage3D } from "./Stage3D";
import { TryOnPhoto } from "./TryOnPhoto";
import { SimulatedTag, VerdictChip } from "./ui";

const SIZES: Size[] = ["XS", "S", "M", "L", "XL", "XXL"];
const STEPS = ["About you", "Your photo", "Your line", "Your fitting"];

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
  const [line, setLine] = useState<CoverageLine>({ arm: 0.51, leg: 0.75, neck: 0.35, hair: false });
  const [member, setMember] = useState<Member | null>(null);
  const [event, setEvent] = useState<FittingEvent | null>(null);
  const [steps, setSteps] = useState<FittingStep[]>([]);
  const [finished, setFinished] = useState(false);
  const [failure, setFailure] = useState<{ message: string; code: string } | null>(null);
  const [viewed, setViewed] = useState<number | null>(null);
  const [sharing, setSharing] = useState(false);
  const [deleted, setDeleted] = useState(false);
  /** Finished try-ons, by render. Kept as local addresses, because the pictures only open with this person's own key. */
  const [pictures, setPictures] = useState<Record<string, { url: string; map: BodyMap | null }>>({});
  const opened = useRef<string[]>([]);
  /** The photo you're about to use, with your lines on it. Found before anything is sent, so an unusable photo costs no credit. */
  const [outline, setOutline] = useState<{ url: string; map: BodyMap | null; state: "looking" | "ready" | "failed" } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    apiFor(token).getParty(token).then(setParty, (e: Error) => setMissing(e.message));
    const urls = opened.current;
    return () => { abort.current?.abort(); urls.forEach((u) => URL.revokeObjectURL(u)); };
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

  if (missing) return <Notice title="This invite didn't open" text={missing} />;
  if (deleted) return <Notice title="Everything is deleted" text="Your line, size and previews are gone from this party." />;
  if (!party) return <p role="status" className="mx-auto max-w-[560px] px-5 py-16 text-lg text-ink-soft">Opening your invite…</p>;

  const dress = garment(party.garmentId);
  // Your own photo gets a drawn figure too, for setting the line. It wears a headscarf when you keep your hair covered.
  const figure: ModelId = photo ? (line.hair ? "aisyah" : "maya") : model ?? "maya";
  const scarf = !photo && MODELS[figure].headscarf !== null;
  const models = Object.values(MODELS).filter((m) => !live || m.photo);
  const setPart = (p: LimbPart, v: number) => setLine((l) => ({ ...l, [p]: v }));

  async function pickPhoto(file: File | undefined) {
    if (!file) return;
    setPhotoError(null);
    try {
      const ready = await preparePhoto(file);
      setPhoto({ file: ready, url: URL.createObjectURL(ready) });
      setModel(null);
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
    setFailure(null); setSteps([]); setEvent(null); setFinished(false); setViewed(null);
    go(3);
    abort.current?.abort();
    const controller = (abort.current = new AbortController());
    try {
      // Coming back with another photo or line replaces your earlier answers instead of adding you twice.
      if (!existing && member) { await api.deleteMember(member.id).catch(() => {}); setMember(null); }
      const m = existing ?? (await api.addMember(token, { name: name.trim(), size: size as Size, line, sharePreview: false, consent: true, model: figure }));
      setMember(m);
      await api.uploadPhoto(m.id, await photoToSend());
      await runFitting({
        api, member: m, garmentId: dress.id, pollMs: live ? 1500 : 400, signal: controller.signal, measure: read,
        onEvent: (e) => { setEvent(e); if (e.phase === "step") setSteps((all) => [...all, e.result]); },
      });
      setFinished(true);
    } catch (e) {
      if (controller.signal.aborted) return;
      setFailure({ message: e instanceof Error ? e.message : "Something went wrong.", code: e instanceof ApiError ? e.code : "FAILED" });
    }
  }

  const aboutMissing = [!name.trim() && "your name", !size && "your size", !consent && "your consent"].filter(Boolean) as string[];

  return (
    <div className="mx-auto max-w-[1200px] px-5 pb-24 pt-6 sm:px-8 lg:pt-10">
      <p className="font-medium text-ink-soft">{party.title} · {dress.name} in {dress.colourName.toLowerCase()}</p>
      <ol aria-label="Progress" className="mt-4 grid grid-cols-4 gap-1.5">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? "step" : undefined} className={`border-t-[3px] pt-1.5 text-sm ${i <= step ? "border-ink" : "border-rule text-ink-soft"} ${i === step ? "font-bold" : ""}`}>{s}</li>
        ))}
      </ol>

      {step === 0 ? (
        <form noValidate className="mt-8 max-w-[560px]" onSubmit={(e) => { e.preventDefault(); setTried(true); if (!aboutMissing.length) go(1); }}>
          <h1 ref={heading} tabIndex={-1} className="text-[clamp(2.3rem,6vw,4.4rem)] outline-none">See the dress on you first</h1>
          <p className="mt-3 text-lg text-ink-soft">Your answers stay with you. The group only sees your name, your size and whether the outfit works.</p>
          <label className="mt-7 block font-semibold" htmlFor="name">Your name</label>
          <input id="name" className="field mt-1.5" autoComplete="given-name" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={tried && !name.trim()} />
          <label className="mt-5 block font-semibold" htmlFor="size">Size you usually buy</label>
          <select id="size" className="field mt-1.5" value={size} onChange={(e) => setSize(e.target.value as Size)} aria-invalid={tried && !size}>
            <option value="" disabled>Choose a size</option>
            {SIZES.map((s) => <option key={s}>{s}</option>)}
          </select>
          <label className="mt-6 flex gap-3 border border-control bg-white p-4">
            <input type="checkbox" className="mt-1 size-5 shrink-0 accent-chalk" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>I&apos;m 18 or over, any photo I add is of me, and I agree to it being sent to Clothsy AI to make a try-on. Clothsy deletes uploads within 35 days. <Link href="/privacy" target="_blank" className="link">What happens to it</Link></span>
          </label>
          <p role="alert" className="mt-3 min-h-6 font-medium text-short">{tried && aboutMissing.length ? `Still needed: ${aboutMissing.join(", ")}.` : ""}</p>
          <button className="btn btn-primary mt-3 w-full sm:w-auto">Continue</button>
        </form>
      ) : null}

      {step === 1 ? (
        <div className="mt-8">
          <h1 ref={heading} tabIndex={-1} className="text-[clamp(2.3rem,6vw,4.4rem)] outline-none">Add a photo, or borrow a model</h1>
          <p className="mt-3 max-w-[56ch] text-lg text-ink-soft">Stand facing the camera, head to feet, just you in the frame.</p>
          <div className="mt-7 grid gap-8 md:grid-cols-[2fr_3fr]">
            <div>
              <h2 className="!font-sans text-lg !font-bold !tracking-normal">Your own photo</h2>
              <label className="mt-3 flex min-h-[220px] flex-col items-center justify-center gap-2 border border-dashed border-control bg-white p-5 text-center focus-within:outline-3 focus-within:outline-chalk hover:border-ink">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {photo ? <img src={photo.url} alt="Your chosen photo" className="max-h-[260px] w-auto" /> : <span className="link">Choose a photo</span>}
                <span className="text-sm text-ink-soft">{photo ? "Choose a different one" : "JPEG or PNG, upright"}</span>
                <input type="file" accept="image/jpeg,image/png" className="sr-only" onChange={(e) => void pickPhoto(e.target.files?.[0])} />
              </label>
              <p role="alert" className="mt-2 font-medium text-short">{photoError}</p>
              {photo ? <p className="mt-2 text-[0.95rem] text-ink-soft">{live ? "We removed the location and camera details. This photo goes to Clothsy AI for your try-on, and we don't keep a copy." : "This party uses simulated previews, so your photo stays on this device and the preview uses a drawn figure."}</p> : null}
            </div>
            <fieldset>
              <legend className="text-lg font-bold">{live ? "Someone we made up" : "One of our 3D models"}</legend>
              {live ? <p className="mt-1 text-[0.95rem] text-ink-soft">AI-generated pictures. They aren&apos;t real people.</p> : null}
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {models.map((m) => {
                  const on = model === m.id && !photo;
                  return (
                    <label key={m.id} className={`group flex flex-col overflow-clip bg-stage text-center focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-chalk ${on ? "ring-[3px] ring-ink" : "hover:ring-1 hover:ring-control"}`}>
                      <input type="radio" name="model" className="sr-only" checked={on} onChange={() => { setModel(m.id); setPhoto(null); setPhotoError(null); setLine((l) => ({ ...l, hair: m.headscarf !== null, neck: m.headscarf ? 1 : 0.35 })); }} />
                      <Image unoptimized src={asset(live ? m.photo! : `/film/faces/${m.id}.webp`)} alt="" width={480} height={600} className="aspect-[4/5] w-full object-cover object-top transition-transform duration-[1400ms] ease-[var(--ease-luxe)] group-hover:scale-[1.045]" />
                      <span className={`px-2 py-2.5 text-[0.95rem] ${on ? "font-bold" : ""}`}>{m.label}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </div>
          <div className="mt-8 flex flex-wrap gap-3">
            <button type="button" className="btn btn-primary" disabled={!model && !photo} onClick={() => go(2)}>{model || photo ? "Continue" : "Choose a photo or model"}</button>
            <button type="button" className="btn btn-secondary" onClick={() => go(0)}>Back</button>
          </div>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="mt-8 grid gap-8 md:grid-cols-2">
          <div className="md:order-2">
            <h1 ref={heading} tabIndex={-1} className="text-[clamp(2.3rem,6vw,4.4rem)] outline-none">Where&apos;s your line?</h1>
            <p className="mt-3 text-lg text-ink-soft">Drag each line to where you want to be covered. The group only sees your lines if you share your preview.</p>
          </div>
          {live && outline?.state !== "failed" ? (
            <div className="md:order-1 md:row-span-2">
              {!outline ? <div className="mx-auto aspect-[2/3] w-full max-w-[min(100%,48vh)] bg-stage" /> : <TryOnPhoto className="mx-auto w-full max-w-[min(100%,48vh)]" src={outline.url} alt={photo ? "Your photo with your lines on it" : "The model's photo with your lines on it"} map={outline.map} line={line} onLineChange={setPart} busy={outline.state === "looking"} />}
              <p role="status" className="mt-3 min-h-6 text-center text-[0.95rem] text-ink-soft">{outline?.state === "ready" ? "" : "Finding your outline. This stays on your phone."}</p>
            </div>
          ) : (
          <Stage3D className="bg-stage pt-8 md:order-1 md:row-span-2">
            <SimulatedTag className="absolute -top-8 left-0" />
            <Figure3D model={figure} line={line} onLineChange={setPart} label="Figure with your coverage lines" className="mx-auto h-[50vh] md:h-[min(68vh,680px)] md:!aspect-auto md:w-full" />
          </Stage3D>
          )}
          <div className="md:order-3">
            <LineControls line={line} parts={scarf ? ["arm", "leg"] : ["arm", "leg", "neck"]} onChange={setPart} />
            {scarf || photo ? (
              <label className="mt-4 flex gap-3 border border-control bg-white p-4">
                <input type="checkbox" className="mt-1 size-5 shrink-0 accent-chalk" checked={line.hair} onChange={(e) => setLine((l) => ({ ...l, hair: e.target.checked }))} />
                <span><span className="font-semibold">Keep my hair covered.</span> If a preview changes your headscarf, we throw it out.</span>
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
          heading={heading} name={name.trim()} model={figure} line={line} steps={steps} event={event} finished={finished} failure={failure}
          viewed={viewed} setViewed={setViewed} sharing={sharing} token={token} startDress={dress.id}
          live={live} pictures={pictures} before={photo?.url ?? (live ? asset(MODELS[figure].photo!) : null)} beforeName={photo ? "Your photo" : "Before"}
          onShare={(v) => { setSharing(v); if (member) void api.setSharing(member.id, { sharePreview: v }); }}
          onRetry={() => (failure?.code === "PERSON_PHOTO_REJECTED" ? go(1) : void start(member))}
          onDelete={async () => { if (member) await api.deleteMember(member.id); setDeleted(true); }}
        />
      ) : null}
    </div>
  );
}

function Fitting(p: {
  heading: React.RefObject<HTMLHeadingElement | null>;
  name: string; model: ModelId; line: CoverageLine; steps: FittingStep[]; event: FittingEvent | null; finished: boolean;
  failure: { message: string; code: string } | null; viewed: number | null; setViewed: (n: number) => void;
  sharing: boolean; token: string; startDress: string;
  live: boolean; pictures: Record<string, { url: string; map: BodyMap | null }>; before: string | null; beforeName: string;
  onShare: (v: boolean) => void; onRetry: () => void; onDelete: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const last = p.steps.length - 1;
  const index = p.viewed ?? last;
  const shown = p.steps[index] ?? null;
  const busy = !p.finished && !p.failure;
  const dress = shown ? garment(shown.render.garmentId) : null;
  const layer = shown?.render.layerId ? garment(shown.render.layerId) : null;
  const state = shown ? overall(shown.verdicts) : null;
  const next = busy && shown ? shown.next : null;
  const place = p.event?.phase === "waiting" ? p.event.render.queuePosition ?? 0 : 0;
  // While the next try-on is on its way, the last one stays on screen.
  const picture = shown ? p.pictures[shown.render.id] : p.event?.phase === "checking" ? p.pictures[p.event.render.id] : undefined;

  const status = p.failure ? "The fitting stopped"
    : p.finished ? (state === "covered" ? "This one works for you" : state === "cant_tell" ? "We can't tell from this one" : "Not there yet")
    : next?.action === "swap" ? `Trying ${garment(next.garmentId).name}` : next?.action === "layer" ? `Adding ${garment(next.layerId).name}`
    : p.event?.phase === "checking" ? "Checking your line" : p.event?.phase === "rendering" ? `Putting ${garment(p.startDress).name} on you` : "Getting ready";

  return (
    <div className="mt-8 grid gap-x-8 gap-y-6 md:grid-cols-2 md:grid-rows-[auto_1fr]">
      <div className="md:col-start-2">
        <h1 ref={p.heading} tabIndex={-1} aria-live="polite" className="text-[clamp(2.3rem,6vw,4.4rem)] outline-none">{status}</h1>
        {p.failure ? (
          <div className="mt-4">
            <p className="text-lg">{p.failure.message}</p>
            <div className="mt-5 flex flex-wrap gap-3">
              {p.failure.code === "INSUFFICIENT_CREDITS"
                ? <Link href="/p/demo" className="btn btn-primary">Open the demo party</Link>
                : <button type="button" className="btn btn-primary" onClick={p.onRetry}>{p.failure.code === "PERSON_PHOTO_REJECTED" ? "Choose another photo" : "Try again"}</button>}
            </div>
          </div>
        ) : (
          <p className="mt-3 text-lg text-ink-soft md:min-h-[3.2em]">
            {shown ? explain("you", shown.verdicts) : !p.live ? "This is a simulated preview, so it takes a few seconds." : place > 1 ? `You're number ${place} in line. Keep this page open.` : "Clothsy AI is working on your photo. Keep this page open."}
          </p>
        )}
      </div>

      {p.live && p.before ? (
        <TryOnPhoto
          className="mx-auto w-full max-w-[min(100%,52vh)] self-start md:col-start-1 md:row-span-2 md:row-start-1"
          before={picture ? p.before : null} beforeName={p.beforeName} src={picture?.url ?? p.before} generated={!!picture}
          alt={picture && dress ? `You in ${outfitName(dress, layer)}, made by AI. ${shown ? explain("you", shown.verdicts) : ""}` : "The photo we're using"}
          map={shown ? picture?.map : null} line={p.line} verdicts={shown?.verdicts ?? null} busy={busy}
        />
      ) : (
      <Stage3D className="overflow-hidden bg-stage pt-8 md:col-start-1 md:row-span-2 md:row-start-1">
        <SimulatedTag className="absolute -top-8 left-0" />
        <div>
          <Figure3D model={p.model} dress={dress} layer={layer} line={p.line} verdicts={shown?.verdicts ?? null} label={dress ? `3D figure of you in ${outfitName(dress, layer)}` : "Figure with your lines"} className="mx-auto h-[54vh] md:h-[min(70vh,700px)] md:!aspect-auto md:w-full" />
        </div>
        {busy ? <span aria-hidden className="scan" /> : null}
      </Stage3D>
      )}

      <div className="md:col-start-2">
        {p.steps.length > 0 ? (
          <ol aria-label="Outfits tried" className="border-t border-ink">
            {p.steps.map((s, i) => (
              <li key={s.render.id} className="border-b border-rule">
                <button type="button" aria-pressed={i === index} onClick={() => p.setViewed(i)} className={`flex min-h-14 w-full items-center justify-between gap-3 px-2 py-2 text-left ${i === index ? "bg-white font-semibold" : "hover:bg-white"}`}>
                  <span>{outfitName(garment(s.render.garmentId), s.render.layerId ? garment(s.render.layerId) : null)}</span>
                  <VerdictChip verdict={overall(s.verdicts)} />
                </button>
              </li>
            ))}
          </ol>
        ) : null}

        {p.finished ? (
          <>
            {state !== "covered" && shown && index === last ? <p className="mt-4 font-medium">{shown.next.reason}</p> : null}
            <label className="mt-6 flex gap-3 border border-control bg-white p-4">
              <input type="checkbox" className="mt-1 size-5 shrink-0 accent-chalk" checked={p.sharing} onChange={(e) => p.onShare(e.target.checked)} />
              <span><span className="font-semibold">Share my preview with the group.</span> Off means they only see whether it works.</span>
            </label>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Link href={`/p/${p.token}`} className="btn btn-primary">See the party</Link>
              {asking ? (
                <span className="flex flex-wrap items-center gap-3">
                  <button type="button" className="btn btn-secondary !border-short !text-short" onClick={p.onDelete}>Yes, delete everything</button>
                  <button type="button" className="btn btn-secondary" onClick={() => setAsking(false)}>Keep it</button>
                </span>
              ) : <button type="button" className="btn btn-secondary" onClick={() => setAsking(true)}>Delete my data</button>}
            </div>
          </>
        ) : null}
      </div>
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
