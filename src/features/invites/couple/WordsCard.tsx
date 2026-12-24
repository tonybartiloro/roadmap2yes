"use client";

import { CARD, CARD_TITLE, FirstPartnerField, SaveError, TimeField } from "./Blocks";
import { PhraseField } from "./PhraseField";
import type { InvitesDraft, TextFieldState } from "./use-invites-draft";

/** "Cosa c'è scritto": the phrase, the hour of the chosen event and "Chi viene per primo". */
export function WordsCard({
  draft,
  phrase,
  names,
  readOnly,
}: {
  draft: InvitesDraft;
  phrase: TextFieldState & { resettable: boolean };
  /** The two first names; null when there are not both. */
  names: readonly [string, string] | null;
  readOnly: boolean;
}) {
  const { event } = draft;
  const { saved, failed, clearFailed, changeSettings } = draft.save;
  const { settings } = saved;
  const wedding = event === "wedding";
  const mine =
    failed && (failed.target === "time" || failed.target === "first" || failed.target.endsWith(".phrase")) ? failed : null;
  return (
    <section aria-labelledby="inv-words" className={CARD}>
      <h2 id="inv-words" className={CARD_TITLE}>
        Cosa c&apos;è scritto
      </h2>
      <PhraseField
        // another event = another text: nothing of the field before stays
        key={event}
        look="page"
        field="phrase"
        label="Frase dell'invito"
        {...phrase}
        hint="{vi} diventa da solo «ti» o «vi»."
        saveLabel="Salva la frase"
      />
      <div className="grid min-w-0 items-start gap-4 md:grid-cols-2 lg:grid-cols-1 min-[73.75rem]:grid-cols-2">
        <TimeField
          key={event}
          label={wedding ? "Ora della cerimonia (facoltativa)" : "Ora del party (facoltativa)"}
          value={wedding ? settings.ceremonyTime : settings.partyTime}
          disabled={readOnly}
          onCommit={(next) => changeSettings(wedding ? { ceremony_time: next } : { party_time: next })}
        />
        {names ? (
          <FirstPartnerField
            first={settings.firstPartner}
            names={names}
            disabled={readOnly}
            onChange={(next) => changeSettings({ first_partner: next })}
          />
        ) : null}
      </div>
      <SaveError failed={mine} onClear={clearFailed} />
    </section>
  );
}
