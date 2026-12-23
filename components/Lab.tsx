"use client";

import { useEffect, useRef, useState } from "react";
import { measureImage, type Crop, type Detail } from "@/lib/measure";

const COLOURS = ["", "#e8a100", "#e0218a", "#ff7f50", "#2140c9", "#17693f"];
const CROPS: Crop[] = ["whole", "half", "limb"];
const fmt = (n: number | null | undefined) => (n === null || n === undefined ? "–" : n.toFixed(2));

/** /lab?src=/models/hana.jpg,/models/thea.jpg */
export function Lab() {
  const [sources, setSources] = useState<string[]>([]);
  useEffect(() => { setSources((new URLSearchParams(window.location.search).get("src") ?? "/models/hana.jpg,/models/thea.jpg").split(",")); }, []);
  return (
    <div className="p-5">
      <p className="text-sm">hair amber · body skin pink · face coral · clothes blue · other green</p>
      {sources.map((s) => <div key={s} className="mt-3 flex gap-4">{CROPS.map((c) => <Bench key={c} src={s} crop={c} />)}</div>)}
    </div>
  );
}

function Bench({ src, crop }: { src: string; crop: Crop }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    (async () => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const out = await measureImage(img, crop);
      if (!live || !canvas.current) return;
      const W = 280, k = W / img.naturalWidth, H = Math.round(img.naturalHeight * k), ctx = canvas.current.getContext("2d")!;
      canvas.current.width = W; canvas.current.height = H;
      ctx.drawImage(img, 0, 0, W, H);
      if (out.maps) {
        const legsFrom = out.pose[23]!.y;
        ctx.globalAlpha = 0.55;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const X = x / k, Y = y / k, c = COLOURS[Y > legsFrom ? out.maps.legs(X, Y) || out.maps.arms(X, Y) : out.maps.arms(X, Y) || out.maps.head(X, Y)];
          if (c) { ctx.fillStyle = c; ctx.fillRect(x, y, 1, 1); }
        }
        ctx.globalAlpha = 1; ctx.fillStyle = "#fff"; ctx.strokeStyle = "#000";
        for (const i of [0, 9, 10, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) { const p = out.pose[i]!; ctx.beginPath(); ctx.arc(p.x * k, p.y * k, 3, 0, 7); ctx.fill(); ctx.stroke(); }
      }
      setD(out);
    })().catch((e: unknown) => setError(String(e)));
    return () => { live = false; };
  }, [src, crop]);
  const r = d?.reading;
  return (
    <figure data-bench={`${src}|${crop}`} data-map={d?.map && crop === "half" ? JSON.stringify(d.map) : undefined} data-result={d ? JSON.stringify({ arm: r?.arm, leg: r?.leg, neck: r?.neck, hair: r?.hairShare, sides: r?.sides, ms: Math.round(d.ms) }) : error || undefined}>
      <canvas ref={canvas} />
      <figcaption className="text-xs">{crop}: {error || (r ? `arm ${fmt(r.arm)} leg ${fmt(r.leg)} neck ${fmt(r.neck)} hair ${fmt(r.hairShare)} · ${Math.round(d!.ms)} ms` : d ? "no body" : "…")}</figcaption>
    </figure>
  );
}
