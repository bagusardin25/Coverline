const KEY = "coverline.3d";
let open = 0;

const put = (on: boolean) => { try { if (on) sessionStorage.setItem(KEY, "on"); else sessionStorage.removeItem(KEY); } catch { /* Storage can be switched off. Then there's just no guard. */ } };
const mark = () => put(open > 0 && !document.hidden);
/** Leaving or reloading on purpose isn't a crash. */
const leave = () => put(false);

/** A page that the browser had to close never got to clean up. If the mark is still there on load, the 3D was too much for this device. */
const crashed = (() => { try { return sessionStorage.getItem(KEY) === "on"; } catch { return false; } })();
if (crashed) put(false);

/** False after a crash in this tab, so a reload shows flat drawings instead of crashing again. */
export const may3D = () => !crashed;
export function hold3D(on: boolean) {
  if (on && open === 0) { document.addEventListener("visibilitychange", mark); window.addEventListener("pagehide", leave); window.addEventListener("pageshow", mark); }
  open += on ? 1 : -1; mark();
  if (!on && open === 0) { document.removeEventListener("visibilitychange", mark); window.removeEventListener("pagehide", leave); window.removeEventListener("pageshow", mark); }
}
