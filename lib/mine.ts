/** Which person you are in each party, on this browser. It lets you come back to your own result, change it or delete it. */
const KEY = "coverline.mine.v1";
let memory: Record<string, string> = {};

function all(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try { return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, string>; } catch { return memory; }
}

export const myId = (token: string): string | null => all()[token] ?? null;

export function setMyId(token: string, id: string | null) {
  const next = { ...all() };
  if (id) next[token] = id; else delete next[token];
  memory = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* Storage can be switched off. Then it lasts as long as the page. */ }
}
