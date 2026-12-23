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
