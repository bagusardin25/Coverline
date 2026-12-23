import type { Member, Party, PublicMember, PublicParty } from "./types";
import { overall } from "./verdict";

/**
 * The only way member data reaches the group. Someone who keeps their preview
 * private shares their name, size, outfit and one overall answer. Nothing else.
 */
export function toPublicMember(m: Member): PublicMember {
  const open = m.sharePreview;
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
  };
}

export const toPublicParty = (p: Party): PublicParty => ({ ...p, members: p.members.map(toPublicMember) });
