"use client";

import type { PaletteNumber, StyleId } from "@/domain/invites";
import { StylePicker } from "./StylePicker";
import type { InvitesDraft } from "./use-invites-draft";

/** Style and colours of the chosen event, saved at once. A cell of the grid of "Aspetto". */
export function LookCard({ draft, readOnly }: { draft: InvitesDraft; readOnly: boolean }) {
  const { event, remembered } = draft;
  const { settings } = draft.save.saved;
  const style = (event === "wedding" ? settings.weddingStyle : settings.partyStyle) as StyleId;
  const palette = (event === "wedding" ? settings.weddingPalette : settings.partyPalette) as PaletteNumber;

  function pick(next: StyleId, nextPalette: PaletteNumber) {
    draft.save.changeSettings(
      event === "wedding"
        ? { wedding_style: next, wedding_palette: nextPalette }
        : { party_style: next, party_palette: nextPalette },
    );
  }

  return (
    <div className="min-w-0 md:col-start-1">
      <StylePicker event={event} style={style} palette={palette} remembered={remembered} onChange={pick} disabled={readOnly} />
    </div>
  );
}
