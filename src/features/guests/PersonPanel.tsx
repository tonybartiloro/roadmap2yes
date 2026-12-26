"use client";

import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CATEGORY_LABELS, isSpouse } from "@/domain/guests";
import { DIET_OPTIONS } from "@/features/rsvp/constants";
import { cn } from "@/lib/utils";
import { Avatar } from "./Avatar";
import type { GuestView } from "./data";
import { GuestInvite } from "./GuestInvite";
import { PRESENCE_VIEW, StateText } from "./GuestRow";
import type { GuestSheetRsvp } from "./GuestSheet";
import type { ColumnPresence } from "./use-column-presence";
import {
  fullName,
  initials,
  lastAnswer,
  sideText,
  SPOUSE_PRESENCE,
  type PartnerNames,
} from "./view";

/** The heading that names the column. */
export const PERSON_TITLE_ID = "person-name";

const CHOICES = ["yes", "no", "pending"] as const;
const DIET_LABELS = new Map<string, string>(DIET_OPTIONS.map((o) => [o.value, o.label]));

/**
 * Three toggle buttons, not radios: the arrows of a radio group would write on their way, and a
 * write starts only with a click, Space or Enter. While it is at work the focus stays where it is.
 */
function PresenceChoice({ name, value }: { name: string; value: ColumnPresence }) {
  return (
    <div
      role="group"
      aria-label={`Presenza di ${name}`}
      className="tint grid grid-cols-3 gap-1 rounded-full p-1"
    >
      {CHOICES.map((key) => (
        <button
          key={key}
          type="button"
          aria-pressed={value.shown === key}
          aria-disabled={value.pending || undefined}
          onClick={() => value.choose(key)}
          className={cn(
            "focus-visible:ring-ring aria-pressed:bg-pill min-h-11 rounded-full px-1 text-sm font-semibold focus-visible:ring-2 focus-visible:outline-none aria-disabled:opacity-60 forced-colors:aria-pressed:border-2",
            value.shown === key
              ? cn(PRESENCE_VIEW[key].word, "dark:text-foreground")
              : "text-foreground",
          )}
        >
          {PRESENCE_VIEW[key].text}
        </button>
      ))}
    </div>
  );
}

/**
 * The person chosen in the list, in the right column (design §3): read only, but for "Presenza".
 * "Modifica" opens the sheet of today.
 */
export function PersonPanel({
  person,
  rsvp,
  partners,
  groupName,
  tableText,
  withParty,
  canWrite,
  presenceOf,
  onEdit,
  onDelete,
  settling = false,
}: {
  /** Just took the place of a removed person: clicks of the same pointer are dropped. */
  settling?: boolean;
  person: GuestView;
  rsvp: GuestSheetRsvp | null;
  partners: PartnerNames;
  groupName: string | null;
  /** "Tavolo 2, posto 3" or "Senza tavolo"; `null` without tables. */
  tableText: string | null;
  /** The database has "Viene a". */
  withParty: boolean;
  canWrite: boolean;
  presenceOf: (person: GuestView, rsvp: GuestSheetRsvp) => ColumnPresence;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const name = fullName(person);
  const spouse = isSpouse(person);
  const role = spouse ? "Sposi" : person.witness ? "Testimone" : null;
  const response = rsvp?.response ?? null;
  const diet =
    rsvp?.presence === "yes" && response
      ? [...response.diet.map((d) => DIET_LABELS.get(d) ?? d), response.dietNote ?? ""]
          .filter(Boolean)
          .join(", ")
      : "";
  const details: [string, string | null | undefined][] = [
    ["Tipo", CATEGORY_LABELS[person.category]],
    ["Lato", sideText(person.side, partners)],
    ["Tavolo", tableText],
    [
      "Viene a",
      withParty ? (person.partyOnly === true ? "Solo al party" : "Matrimonio e party") : null,
    ],
    ["Telefono", person.phone],
    ["Email", person.email],
    ["Dieta", diet],
    ["Note", person.notes],
  ];
  const writable = Boolean(rsvp?.canWrite && rsvp.writesReady && !spouse);
  return (
    <div
      className="bg-card shadow-card flex flex-col gap-4 rounded-[24px] p-5"
      onClickCapture={(event) => {
        if (!settling) return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <div className="flex items-center gap-3">
        <Avatar text={initials(person)} className="size-16 text-xl" />
        <div className="min-w-0">
          <h2
            id={PERSON_TITLE_ID}
            tabIndex={-1}
            className="font-heading text-2xl font-semibold [overflow-wrap:anywhere] outline-none"
          >
            {name}
          </h2>
          {groupName || role ? (
            <p className="text-muted-foreground text-sm break-words">
              {[groupName, role].filter(Boolean).join(" · ")}
            </p>
          ) : null}
        </div>
      </div>
      {rsvp ? (
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-semibold">Presenza</p>
          {writable ? (
            <PresenceChoice name={name} value={presenceOf(person, rsvp)} />
          ) : (
            <StateText tone={rsvp.presence} text={PRESENCE_VIEW[rsvp.presence].text} />
          )}
          {spouse ? <p className="text-muted-foreground text-sm">{SPOUSE_PRESENCE}</p> : null}
          {response ? (
            <p className="text-muted-foreground text-sm">{lastAnswer(response)}</p>
          ) : null}
        </div>
      ) : null}
      <dl className="grid grid-cols-[112px_minmax(0,1fr)] gap-y-2 text-base">
        {details.map(([term, value]) =>
          value ? (
            <div key={term} className="contents">
              <dt className="text-muted-foreground">{term}</dt>
              <dd className="min-w-0 [overflow-wrap:anywhere]">{value}</dd>
            </div>
          ) : null,
        )}
      </dl>
      {canWrite ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={onEdit}>
            <Pencil aria-hidden />
            Modifica
          </Button>
          {spouse ? null : (
            <Button type="button" variant="ghost" className="text-destructive" onClick={onDelete}>
              <Trash2 aria-hidden />
              Elimina
            </Button>
          )}
        </div>
      ) : null}
      {rsvp && !spouse && (rsvp.invite || rsvp.email) ? (
        <div className="border-border flex flex-col gap-2 border-t pt-4">
          <h3 className="font-semibold">Il suo invito</h3>
          <GuestInvite rsvp={rsvp} titled />
        </div>
      ) : null}
      <button
        type="button"
        className="text-primary focus-visible:ring-ring sr-only rounded-md text-sm font-semibold focus-visible:not-sr-only focus-visible:min-h-11 focus-visible:ring-2"
        // the row may be in a closed group or filtered out: then the search field
        onClick={() =>
          (
            document.querySelector<HTMLElement>(`button[data-guest-id="${person.id}"]`) ??
            document.getElementById("guest-search")
          )?.focus()
        }
      >
        Torna alla lista
      </button>
    </div>
  );
}
