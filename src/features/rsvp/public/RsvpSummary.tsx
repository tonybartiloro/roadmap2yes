import { Check, Clock, X } from "lucide-react";
import type { Ref } from "react";
import { DIET_OPTIONS, fullName, type Person } from "./state";

const DIET_LABEL = new Map<string, string>(DIET_OPTIONS.map((o) => [o.value, o.label]));

/** "Sì, vegetariano, senza glutine" / "No" / "In attesa". */
export function answerText(person: Person, readOnly = false): string {
  if (person.status === "no") return "No";
  if (person.status === null) return readOnly ? "Nessuna risposta" : "In attesa";
  const parts = ["Sì", ...person.diet.map((d) => DIET_LABEL.get(d)?.toLowerCase() ?? d)];
  return parts.join(", ");
}

/**
 * What the server has saved, one line per person. `thanks` adds the confirmation after a submit
 * (role=status panel, focused by the form); `changed` = people whose answers were already changed by
 * someone else while the page was open (AC11).
 */
export function RsvpSummary({
  people,
  thanks,
  title = "Grazie! Abbiamo ricevuto le risposte",
  changed,
  panelRef,
  readOnly = false,
  programme = false,
}: {
  /** The programme of the day is below (FEAT-2026-037): the confirmation says so. */
  programme?: boolean;
  people: readonly Person[];
  thanks: boolean;
  title?: string | undefined;
  changed: readonly string[];
  panelRef?: Ref<HTMLDivElement>;
  /** Closed responses: "Nessuna risposta" instead of "In attesa" (design §7). */
  readOnly?: boolean;
}) {
  const changedNames = people.filter((p) => changed.includes(p.id)).map(fullName);
  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      role={thanks ? "status" : undefined}
      className="bg-card shadow-card rounded-lg p-4 focus:outline-none lg:rounded-xl"
      data-testid="rsvp-summary"
    >
      {thanks ? <h2 className="font-heading mb-2 text-[22px] leading-7">{title}</h2> : null}
      {changedNames.length > 0 ? (
        <p className="mb-3" data-testid="rsvp-changed">
          {changedNames.length === 1
            ? `Le risposte di ${changedNames[0]} erano già cambiate: ecco quelle salvate.`
            : `Le risposte di ${changedNames.join(", ")} erano già cambiate: ecco quelle salvate.`}
        </p>
      ) : null}
      <ul className="flex flex-col gap-2">
        {people.map((person) => {
          const Icon = person.status === "yes" ? Check : person.status === "no" ? X : Clock;
          return (
            <li key={person.id} className="flex items-start gap-2">
              <Icon className="mt-1 size-5 shrink-0" aria-hidden="true" />
              <span>
                {fullName(person)}: <strong>{answerText(person, readOnly)}</strong>
              </span>
            </li>
          );
        })}
      </ul>
      {thanks && programme ? (
        <p className="mt-3">
          <a
            href="#programma"
            className="focus-visible:ring-ring inline-flex min-h-11 items-center font-semibold underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            Qui sotto trovi il programma.
          </a>
        </p>
      ) : null}
    </div>
  );
}
