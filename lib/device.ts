/** Phones and small tablets: less memory, and a browser that closes a page that takes too much of it. */
export const isSmall = () => window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 640;

/** True when the visitor asked for less data, or their connection can't carry a film. */
export function isSlow() {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !!c?.saveData || /(^|-)[23]g$/.test(c?.effectiveType ?? "");
}

/** Lets the page answer a scroll or a tap before the next piece of heavy work. */
export const breathe = () => new Promise<void>((done) => { setTimeout(done, 0); });

/** Pictures, film and 3D under `public`. The version changes with the files, so browsers can keep them for good. */
export const asset = (path: string) => `${path}?v=${process.env.NEXT_PUBLIC_ASSETS ?? "0"}`;

/** The check reads pictures through WebGL. Without it the models still load, and then fail on every picture. */
export function canCheck(): boolean {
  try {
    const canvas = document.createElement("canvas"), gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!gl;
  } catch { return false; }
}
