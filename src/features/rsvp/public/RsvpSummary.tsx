import { Check, Clock, Heart, X } from "lucide-react";
import type { Ref } from "react";
import { Burst } from "@/components/motion/Burst";
import { CARD_TITLE } from "./styles";
import { DIET_OPTIONS, fullName, type Person } from "./state";

const DIET_LABEL = new Map<string, string>(DIET_OPTIONS.map((o) => [o.value, o.label]));

const answerText = (person: Person, readOnly: boolean): string => {
  if (person.status === "yes") return "Ci sono";
  if (person.status === "no") return "Non ci sono";
  return readOnly ? "Nessuna risposta" : "In attesa";
};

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
      className="focus-visible:outline-none"
      data-testid="rsvp-summary"
    >
      {/* a yes just saved: in a box of its own, so no word is ever under the dots */}
      {thanks && people.some((person) => person.status === "yes") ? (
        <div aria-hidden className="relative mx-auto mb-1 size-11 print:hidden">
          <Heart className="text-primary absolute inset-0 m-auto size-5" />
          <Burst radius={20} className="top-1/2 left-1/2" />
        </div>
      ) : null}
      <h2 className={`${CARD_TITLE} mb-2`}>
        {thanks ? title : people.length === 1 ? "La tua risposta" : "Le vostre risposte"}
      </h2>
      {changedNames.length > 0 ? (
        <p className="mb-3" data-testid="rsvp-changed">
          {changedNames.length === 1
            ? `Le risposte di ${changedNames[0]} erano già cambiate: ecco quelle salvate.`
            : `Le risposte di ${changedNames.join(", ")} erano già cambiate: ecco quelle salvate.`}
        </p>
      ) : null}
      <ul className="divide-border divide-y">
        {people.map((person) => {
          const Icon = person.status === "yes" ? Check : person.status === "no" ? X : Clock;
          return (
            <li
              key={person.id}
              className="grid min-h-[50px] grid-cols-[minmax(0,1fr)_auto] content-center items-center gap-x-4 py-2"
            >
              <span className="wrap-anywhere">
                {fullName(person)}
                <span className="sr-only">: </span>
              </span>
              <strong
                className={`flex items-center gap-1.5 text-right font-semibold ${person.status === "yes" ? "text-primary" : "text-muted-foreground"}`}
              >
                <Icon className="size-[18px] shrink-0" aria-hidden="true" />
                {answerText(person, readOnly)}
              </strong>
              {person.diet.length > 0 ? (
                <span className="text-muted-foreground col-start-1 text-[15px] leading-[22px]">
                  <span className="sr-only">, </span>
                  {person.diet.map((d) => DIET_LABEL.get(d) ?? d).join(", ")}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      {thanks && programme ? (
        <p className="mt-2">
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
