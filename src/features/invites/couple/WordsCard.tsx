"use client";

import { FirstPartnerField, TimeField } from "./Blocks";
import { PhraseField } from "./PhraseField";
import type { InvitesDraft, TextFieldState } from "./use-invites-draft";

/** The phrase, the two hours and "Chi viene per primo". Cells of the grid of "Aspetto". */
export function WordsCard({
  draft,
  phrase,
  names,
  readOnly,
}: {
  draft: InvitesDraft;
  phrase: TextFieldState;
  /** The two first names; null when there are not both. */
  names: readonly [string, string] | null;
  readOnly: boolean;
}) {
  const { saved, changeSettings } = draft.save;
  const { settings } = saved;
  return (
    <>
      <div className="min-w-0 md:col-start-1">
        <PhraseField
          field="phrase"
          label="Frase dell'invito"
          {...phrase}
          hint="{vi} diventa da solo «ti» o «vi»."
          saveLabel="Salva la frase"
        />
      </div>
      <div className="grid min-w-0 gap-4 sm:grid-cols-2 md:col-start-1">
        <TimeField
          label="Ora della cerimonia (facoltativa)"
          value={settings.ceremonyTime}
          disabled={readOnly}
          onCommit={(next) => changeSettings({ ceremony_time: next })}
        />
        <TimeField
          label="Ora del party (facoltativa)"
          value={settings.partyTime}
          disabled={readOnly}
          onCommit={(next) => changeSettings({ party_time: next })}
        />
      </div>
      {names ? (
        <div className="min-w-0 md:col-start-1">
          <FirstPartnerField
            first={settings.firstPartner}
            names={names}
            disabled={readOnly}
            onChange={(next) => changeSettings({ first_partner: next })}
          />
        </div>
      ) : null}
    </>
  );
}
