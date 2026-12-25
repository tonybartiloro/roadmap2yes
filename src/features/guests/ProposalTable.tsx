"use client";

import { useId } from "react";
import { Info } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { seatsText } from "@/domain/guests";
import { cn } from "@/lib/utils";

export interface ProposalPerson {
  id: string;
  name: string;
  firstName: string;
  /** "bambino · in attesa", or empty. */
  tags: string;
}

export interface ProposalCard {
  tableId: string;
  name: string;
  /** "Tavolo 2": the name as said in a sentence. */
  label: string;
  capacity: number;
  /** People already there, by name. */
  here: readonly string[];
  groups: { key: string; name: string; people: ProposalPerson[] }[];
  notes: readonly string[];
}

const SHOWN_HERE = 6;

/** "Già qui: Marta Neri, Luca Verdi"; after six names, "e altri 3". */
export function hereText(names: readonly string[]): string {
  const rest = names.length - SHOWN_HERE;
  const shown = names.slice(0, SHOWN_HERE).join(", ");
  return `Già qui: ${shown}${rest > 0 ? ` e altri ${rest}` : ""}`;
}

// one grid for header and rows: the boxes are on one vertical, and so are the texts on the right
const ROW = "grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-x-3";

/** Why the children without an adult of their group are not ticked. */
export function heldText(names: readonly string[]): string {
  const who = names.length < 2 ? names[0] : `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`;
  return `${who} ${names.length === 1 ? "resta" : "restano"} senza un adulto del gruppo: scegliete voi.`;
}

/** One table of the proposal: who would arrive, who is there, and the seats that follow the ticks. */
export function ProposalTable({
  card,
  off,
  held,
  disabled,
  onSet,
}: {
  card: ProposalCard;
  off: ReadonlySet<string>;
  /** Children without an adult of their group: out until one is ticked. */
  held: ReadonlySet<string>;
  disabled: boolean;
  onSet: (ids: readonly string[], on: boolean) => void;
}) {
  const id = useId();
  const ids = card.groups.flatMap((g) => g.people.map((p) => p.id));
  const ticked = ids.filter((p) => !off.has(p)).length;
  const seated = card.here.length + ticked;
  const alone = card.groups.flatMap((g) => g.people).filter((p) => held.has(p.id));
  const notes = alone.length
    ? [...card.notes, heldText(alone.map((p) => p.firstName))]
    : card.notes;
  return (
    <section
      aria-labelledby={`${id}-name`}
      data-testid="proposal-table"
      className="bg-card shadow-card border-border flex min-w-0 flex-col gap-2 rounded-lg border p-4"
    >
      <div className={cn(ROW, "min-h-11")}>
        <Checkbox
          id={`${id}-all`}
          checked={ticked > 0}
          disabled={disabled}
          onCheckedChange={(on) => onSet(ids, on === true)}
          aria-label={`${card.label}, ${ids.length === 1 ? "1 persona proposta" : `${ids.length} persone proposte`}`}
        />
        <h3 id={`${id}-name`} className="min-w-0 font-semibold break-words">
          <label htmlFor={`${id}-all`} className="flex min-h-11 cursor-pointer items-center">
            <span className="min-w-0">{card.name}</span>
          </label>
        </h3>
        <span className="tabular whitespace-nowrap">
          {seatsText({
            tableId: card.tableId,
            seated,
            infants: 0,
            capacity: card.capacity,
            over: 0,
          })}
        </span>
      </div>
      <span aria-hidden className="bg-muted block h-2 w-full overflow-hidden rounded-full">
        <span
          className="bg-primary block h-full"
          style={{ width: `${Math.min(100, Math.round((seated / card.capacity) * 100))}%` }}
        />
      </span>
      {card.groups.map((group) => (
        <div key={group.key} className="flex flex-col">
          <p className="text-muted-foreground pt-1 text-sm font-semibold break-words">
            {group.name}
          </p>
          <ul>
            {group.people.map((person) => {
              const on = !off.has(person.id);
              return (
                <li key={person.id}>
                  <label className={cn(ROW, "min-h-11 cursor-pointer py-1")}>
                    <Checkbox
                      checked={on}
                      disabled={disabled || held.has(person.id)}
                      onCheckedChange={(next) => onSet([person.id], next === true)}
                      aria-label={`${person.name} al ${card.label}`}
                      aria-describedby={person.tags ? `${id}-${person.id}` : undefined}
                    />
                    <span className={cn("min-w-0 break-words", !on && "text-muted-foreground")}>
                      {person.name}
                    </span>
                    <span
                      id={`${id}-${person.id}`}
                      className="text-muted-foreground text-right text-sm"
                    >
                      {person.tags}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {card.here.length > 0 || notes.length > 0 ? (
        <div className="border-border flex flex-col gap-2 border-t pt-3 text-sm">
          {card.here.length > 0 ? (
            <p className="text-muted-foreground break-words">{hereText(card.here)}</p>
          ) : null}
          {notes.map((note) => (
            <p key={note} className="flex items-start gap-3">
              <span className="flex h-5 w-6 shrink-0 items-center justify-center">
                <Info aria-hidden className="size-4" />
              </span>
              <span className="min-w-0 break-words">{note}</span>
            </p>
          ))}
        </div>
      ) : null}
    </section>
  );
}
