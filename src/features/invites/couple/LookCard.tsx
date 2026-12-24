"use client";

import type { InviteContent, PaletteNumber, StyleId } from "@/domain/invites";
import { CARD, CARD_TITLE, SaveError } from "./Blocks";
import { StylePicker } from "./StylePicker";
import type { InvitesDraft } from "./use-invites-draft";

/** "Aspetto": style and colours of the chosen event, saved at once. */
export function LookCard({
  draft,
  readOnly,
  cardOf,
}: {
  draft: InvitesDraft;
  readOnly: boolean;
  /** The invitation on screen in a style and colour, for the tiles. */
  cardOf: (style: StyleId, palette: PaletteNumber) => InviteContent | null;
}) {
  const { event, remembered } = draft;
  const { saved, failed, clearFailed, changeSettings } = draft.save;
  const { settings } = saved;
  const style = (event === "wedding" ? settings.weddingStyle : settings.partyStyle) as StyleId;
  const palette = (event === "wedding" ? settings.weddingPalette : settings.partyPalette) as PaletteNumber;

  function pick(next: StyleId, nextPalette: PaletteNumber) {
    changeSettings(
      event === "wedding"
        ? { wedding_style: next, wedding_palette: nextPalette }
        : { party_style: next, party_palette: nextPalette },
    );
  }

  return (
    <section aria-labelledby="inv-look" className={CARD}>
      <h2 id="inv-look" className={CARD_TITLE}>
        Aspetto
      </h2>
      <StylePicker
        look="tiles"
        event={event}
        style={style}
        palette={palette}
        remembered={remembered}
        onChange={pick}
        disabled={readOnly}
        cardOf={cardOf}
      />
      <SaveError failed={failed?.target === "look" ? failed : null} onClear={clearFailed} />
    </section>
  );
}
