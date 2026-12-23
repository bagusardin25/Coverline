"use client";

import type { ImageSegmenter, PoseLandmarker } from "@mediapipe/tasks-vision";
import { CLASS, JOINT, readBody, type ClassAt, type Landmark, type Reading } from "./measure-core";
import { mapBody, type BodyMap } from "./body-map";
import type { Measurement } from "./types";

const MODELS = "https://storage.googleapis.com/mediapipe-models";
let ready: Promise<{ pose: PoseLandmarker; segmenter: ImageSegmenter }> | null = null;

/** Loads the two models once. The photo itself never leaves the device for this step. */
export function loadModels() {
  return (ready ??= (async () => {
    const { FilesetResolver, ImageSegmenter, PoseLandmarker } = await import("@mediapipe/tasks-vision");
    const files = await FilesetResolver.forVisionTasks("/vendor/mediapipe");
    const [pose, segmenter] = await Promise.all([
      PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: `${MODELS}/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task` }, runningMode: "IMAGE", numPoses: 1 }),
      ImageSegmenter.createFromOptions(files, { baseOptions: { modelAssetPath: `${MODELS}/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite` }, runningMode: "IMAGE", outputCategoryMask: true, outputConfidenceMasks: false }),
    ]);
    return { pose, segmenter };
  })().catch((e) => { ready = null; throw e; }));
}

interface Box { x: number; y: number; size: number }

/** Square around the points, so the model sees the body undistorted and as large as possible. */
function boxAround(points: { x: number; y: number }[], pad: number): Box {
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const size = Math.max(x1 - x0, y1 - y0) * (1 + pad * 2);
  return { x: (x0 + x1 - size) / 2, y: (y0 + y1 - size) / 2, size };
}

const SIDE = 512;

function classMap(segmenter: ImageSegmenter, image: CanvasImageSource, b: Box): ClassAt {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIDE;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#e6e6e6";
  ctx.fillRect(0, 0, SIDE, SIDE);
  ctx.drawImage(image, b.x, b.y, b.size, b.size, 0, 0, SIDE, SIDE);
  let mask: Uint8Array = new Uint8Array(), w = 1, h = 1;
  segmenter.segment(canvas, (r) => { const m = r.categoryMask!; mask = m.getAsUint8Array().slice(); w = m.width; h = m.height; });
  return (x, y) => {
    const u = Math.floor(((x - b.x) / b.size) * w), v = Math.floor(((y - b.y) / b.size) * h);
    return u < 0 || v < 0 || u >= w || v >= h ? CLASS.background : mask[v * w + u]!;
  };
}

export type Crop = "whole" | "half" | "limb";
export interface Detail { reading: Reading | null; map: BodyMap | null; pose: Landmark[]; maps: { arms: ClassAt; legs: ClassAt; head: ClassAt } | null; ms: number }

/** Reads how far a person is covered in an image. `reading` is null when no single body was found. */
export async function measureImage(image: HTMLImageElement | ImageBitmap, crop: Crop = "whole"): Promise<Detail> {
  const { pose: finder, segmenter } = await loadModels();
  const t0 = performance.now();
  const w = "naturalWidth" in image ? image.naturalWidth : image.width, h = "naturalHeight" in image ? image.naturalHeight : image.height;
  const found = finder.detect(image).landmarks[0];
  if (!found) return { reading: null, map: null, pose: [], maps: null, ms: performance.now() - t0 };
  const pose = found.map((p) => ({ x: p.x * w, y: p.y * h, visibility: p.visibility ?? 0 }));
  const pick = (...j: number[]) => j.map((i) => pose[i]!);
  const J = JOINT;

  const headTop = { x: pose[J.nose]!.x, y: pose[J.nose]!.y - (pose[J.mouthL]!.y - pose[J.nose]!.y) * 5 };
  const whole = boxAround([...pose, headTop], 0.05);
  const upper = boxAround([headTop, ...pick(J.shoulderL, J.shoulderR, J.elbowL, J.elbowR, J.wristL, J.wristR, J.hipL, J.hipR)], 0.08);
  const lower = boxAround(pick(J.hipL, J.hipR, J.kneeL, J.kneeR, J.ankleL, J.ankleR, 31, 32), 0.1);

  let maps: NonNullable<Detail["maps"]>;
  if (crop === "whole") { const m = classMap(segmenter, image, whole); maps = { arms: m, legs: m, head: m }; }
  else if (crop === "half") { const u = classMap(segmenter, image, upper); maps = { arms: u, head: u, legs: classMap(segmenter, image, lower) }; }
  else {
    const l = classMap(segmenter, image, boxAround(pick(J.shoulderL, J.elbowL, J.wristL), 0.2)), r = classMap(segmenter, image, boxAround(pick(J.shoulderR, J.elbowR, J.wristR), 0.2));
    const mid = (pose[J.shoulderL]!.x + pose[J.shoulderR]!.x) / 2, leftIsRight = pose[J.shoulderL]!.x > mid;
    maps = { arms: (x, y) => ((x > mid) === leftIsRight ? l(x, y) : r(x, y)), legs: classMap(segmenter, image, lower), head: classMap(segmenter, image, boxAround([headTop, ...pick(J.shoulderL, J.shoulderR)], 0.1)) };
  }
  const reading = readBody(pose, maps);
  return { reading, map: mapBody(pose, maps, reading, w, h), pose, maps, ms: performance.now() - t0 };
}

/** Reads a photo or a finished try-on. When no single body is found, every part comes back unread, and the check won't guess. */
export async function readPicture(picture: Blob): Promise<{ measurement: Measurement; map: BodyMap | null }> {
  const image = await createImageBitmap(picture);
  try {
    // Two crops, not one: on a real try-on, a small gap of skin under a headscarf was lost at full-body size.
    const { reading: r, map } = await measureImage(image, "half");
    return { map, measurement: { arm: r?.arm ?? null, leg: r?.leg ?? null, neck: r?.neck ?? null, scarfFrom: r?.scarfFrom ?? null, hairVisible: r?.hairVisible ?? null } };
  } finally { image.close(); }
}
