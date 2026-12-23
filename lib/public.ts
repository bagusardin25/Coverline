import { bestCuts } from "./predict";
import type { Garment, Member, Party, PublicMember, PublicParty } from "./types";
import { overall } from "./verdict";

/**
 * The only way member data reaches the group. Someone who keeps their preview
 * private shares their name, size, outfit and one overall answer. Nothing else,
 * unless they choose to be counted: then also which cloths would suit them, without the cut.
 */
export function toPublicMember(m: Member, catalog: Garment[]): PublicMember {
  const open = m.sharePreview, fits = open || m.shareFit ? bestCuts(catalog, m.steps, m.line) : null;
  return {
    id: m.id,
    name: m.name,
    size: m.size,
    model: m.model,
    sharePreview: open,
    line: open ? m.line : null,
    steps: m.steps.map(({ render, verdicts }) => ({
      garmentId: render.garmentId,
      layerId: render.layerId,
      source: render.source,
      overall: overall(verdicts),
      verdicts: open ? verdicts : null,
      imageUrl: open ? render.imageUrl : null,
    })),
    fits: open ? fits : fits && fits.map((f) => ({ ...f, garmentId: null, layerId: null })),
  };
}

export const toPublicParty = (p: Party, catalog: Garment[]): PublicParty => ({ ...p, members: p.members.map((m) => toPublicMember(m, catalog)) });
