/** Clothsy works well below this size, and it keeps an upload far under our 4 MB limit. */
const LONGEST = 2048;

export const fitWithin = (w: number, h: number, longest = LONGEST) => {
  const k = Math.min(1, longest / Math.max(w, h));
  return { w: Math.round(w * k), h: Math.round(h * k) };
};

export class PhotoProblem extends Error {}

/**
 * Turns a phone photo into the one we send. Drawing it again makes it smaller and leaves the
 * location, camera and time behind, because only the pixels are copied.
 */
export async function preparePhoto(file: File): Promise<File> {
  if (!["image/jpeg", "image/png"].includes(file.type)) throw new PhotoProblem("Use a JPEG or PNG photo.");
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!bitmap) throw new PhotoProblem("This file didn't open as a photo. Try another one.");
  try {
    const { width, height } = bitmap;
    if (height < 800 || height < width * 1.2) throw new PhotoProblem("Use an upright photo that shows you from head to feet, at least 800 pixels tall.");
    const { w, h } = fitWithin(width, height), canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    // A see-through PNG would turn black as a JPEG.
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.92));
    canvas.width = canvas.height = 0;
    if (!blob) throw new PhotoProblem("This photo didn't open. Try another one.");
    return new File([blob], "photo.jpg", { type: "image/jpeg" });
  } finally { bitmap.close(); }
}
