"use client";

import { MusicPicker } from "../music/MusicPicker";
import { CARD, CARD_TITLE, SaveError } from "./Blocks";
import { COPY } from "./copy";
import type { InvitesDraft } from "./use-invites-draft";

/** "Musica": the track of the opening for the chosen event, saved at once. */
export function MusicCard({ draft, readOnly }: { draft: InvitesDraft; readOnly: boolean }) {
  const { event } = draft;
  const { saved, failed, clearFailed, changeSettings } = draft.save;
  const { weddingMusic, partyMusic } = saved.settings;
  return (
    <section aria-labelledby="inv-music" className={CARD}>
      <div className="flex flex-col gap-1">
        <h2 id="inv-music" className={CARD_TITLE}>
          Musica
        </h2>
        <p className="text-muted-foreground text-sm">{COPY.music}</p>
      </div>
      <MusicPicker
        // another event: what was playing belongs to the one before
        key={event}
        labelledBy="inv-music"
        value={event === "wedding" ? weddingMusic : partyMusic}
        onChange={(next) =>
          changeSettings(event === "wedding" ? { wedding_music: next } : { party_music: next })
        }
        disabled={readOnly}
      />
      <SaveError failed={failed?.target === "music" ? failed : null} onClear={clearFailed} />
    </section>
  );
}
