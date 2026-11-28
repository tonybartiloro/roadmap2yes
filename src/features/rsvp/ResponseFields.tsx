"use client";

import { DIET_OPTIONS } from "./constants";
import { NOTE_MAX } from "./public/state";
import type { PresenceStatus, RsvpResponse } from "./view";

/**
 * The answer fields of the person sheet (design §3). Shares only constants and texts with the public
 * form (`RsvpPersonCard`): `DIET_OPTIONS`, `NOTE_MAX`, the labels. The markup stays separate (P5):
 * radios here are 44 px, the public ones 48.
 */

export const NOTE_LABEL = "Allergie o altro";
export const DIET_LEGEND = "Preferenze alimentari";

export const PRESENCE_CHOICES: readonly { value: PresenceStatus | null; label: string }[] = [
  { value: null, label: "In attesa" },
  { value: "yes", label: "Sì" },
  { value: "no", label: "No" },
];

/** What the fields hold. `note` is the raw text of the field. */
export interface ResponseDraft {
  status: PresenceStatus | null;
  diet: string[];
  note: string;
}

export const draftOf = (response: RsvpResponse | null): ResponseDraft => ({
  status: response?.status ?? null,
  diet: response ? [...response.diet] : [],
  note: response?.dietNote ?? "",
});

/** What is written: No and "In attesa" carry no preferences, diet in the order of the options. */
export function valuesOf(draft: ResponseDraft) {
  const yes = draft.status === "yes";
  const note = draft.note.trim();
  return {
    status: draft.status,
    diet: yes ? DIET_OPTIONS.filter((o) => draft.diet.includes(o.value)).map((o) => o.value) : [],
    dietNote: yes && note !== "" ? note : null,
  };
}

/** Same presence and same preferences (what counts as "the response changed"). */
export function sameResponse(a: ResponseDraft, b: ResponseDraft): boolean {
  return JSON.stringify(valuesOf(a)) === JSON.stringify(valuesOf(b));
}

/** The stored answer has preferences that No or "In attesa" would delete. */
export function hasPreferences(response: RsvpResponse | null): boolean {
  return (
    response?.status === "yes" &&
    (response.diet.length > 0 || (response.dietNote ?? "").trim() !== "")
  );
}

export function ResponseFields({
  draft,
  onChange,
  warning,
  idPrefix = "response",
}: {
  draft: ResponseDraft;
  onChange: (next: ResponseDraft) => void;
  /** "Le preferenze di {nome} verranno cancellate." while it applies. */
  warning: string | null;
  idPrefix?: string;
}) {
  const noteId = `${idPrefix}-note`;
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        {PRESENCE_CHOICES.map((choice) => (
          <label
            key={choice.label}
            className="border-input has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:checked]:border-primary has-[:focus-visible]:ring-ring flex min-h-11 cursor-pointer items-center justify-center rounded-md border px-2 text-center text-base has-[:focus-visible]:ring-2"
          >
            <input
              type="radio"
              name={`${idPrefix}-status`}
              checked={draft.status === choice.value}
              onChange={() => onChange({ ...draft, status: choice.value })}
              className="sr-only"
            />
            {choice.label}
          </label>
        ))}
      </div>
      <p
        role="status"
        className="text-foreground bg-muted rounded-md px-3 py-2 text-base empty:hidden"
      >
        {warning}
      </p>
      {draft.status === "yes" ? (
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-base font-medium">{DIET_LEGEND}</legend>
          {DIET_OPTIONS.map((option) => (
            <label key={option.value} className="flex min-h-11 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                value={option.value}
                checked={draft.diet.includes(option.value)}
                onChange={(event) =>
                  onChange({
                    ...draft,
                    diet: event.target.checked
                      ? [...draft.diet, option.value]
                      : draft.diet.filter((d) => d !== option.value),
                  })
                }
                className="accent-primary size-6 shrink-0"
              />
              {option.label}
            </label>
          ))}
          <label htmlFor={noteId} className="mt-2 text-base font-medium">
            {NOTE_LABEL}
          </label>
          <textarea
            id={noteId}
            value={draft.note}
            maxLength={NOTE_MAX}
            // Health data of a third party: no browser form memory or spell-check service.
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            onChange={(event) => onChange({ ...draft, note: event.target.value })}
            className="border-input bg-background min-h-24 w-full rounded-md border px-3 py-2 text-base"
          />
          <span className="text-muted-foreground text-sm" aria-hidden="true">
            {draft.note.length} / {NOTE_MAX}
          </span>
        </fieldset>
      ) : null}
    </>
  );
}
