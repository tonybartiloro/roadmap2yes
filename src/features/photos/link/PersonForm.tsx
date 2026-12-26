"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useHydrated } from "@/components/use-hydrated";
import { Button } from "@/components/ui/button";
import type { IdentifyResponse, LinkPerson } from "../contract";
import { callCarico } from "../public/browser";

const PROBLEM: Partial<Record<string, string>> = {
  busy: "Siete in tanti in questo momento: riprova tra poco.",
  link: "Questo indirizzo non funziona più: apri di nuovo il link che hai ricevuto.",
};

/**
 * "Chi sei?" on a personal link (design.md): the people of the link with a yes, then the information and "Ho
 * capito". With one person there is nothing to choose.
 */
export function PersonForm({
  token,
  people,
  onDone,
  onStale,
  children,
  secondary,
}: {
  token: string;
  people: readonly LinkPerson[];
  onDone: (name: string) => void;
  /** The list is old: that person is not there any more. */
  onStale: () => void;
  children?: ReactNode;
  secondary?: ReactNode;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const hydrated = useHydrated();
  const many = people.length > 1;
  const person = many ? chosen : (people[0]?.id ?? null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!person) return;
    setBusy(true);
    setProblem(null);
    const answer = await callCarico<IdentifyResponse>({
      op: "choose",
      token,
      person,
      notice: true,
    });
    setBusy(false);
    if (answer?.ok) return onDone(answer.name);
    if (answer?.reason === "no_name") onStale();
    setProblem(
      (answer && PROBLEM[answer.reason]) ??
        "Non ci riesco adesso: controlla la connessione e riprova.",
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      {many ? (
        <fieldset className="flex flex-col gap-2" disabled={!hydrated}>
          <legend className="sr-only">Chi sei?</legend>
          {people.map(({ id, name }) => (
            <label
              key={id}
              className="border-input bg-surface has-checked:border-primary has-checked:bg-muted has-focus-visible:ring-ring flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border px-4 py-2 text-xl has-checked:font-semibold has-focus-visible:ring-2"
            >
              <input
                type="radio"
                name="persona"
                value={id}
                checked={chosen === id}
                onChange={() => setChosen(id)}
                className="border-input checked:border-primary size-5 flex-none appearance-none rounded-full border-2 checked:border-[6px] focus-visible:outline-none forced-colors:appearance-auto"
              />
              <span className="min-w-0 wrap-anywhere">{name}</span>
            </label>
          ))}
        </fieldset>
      ) : null}
      {children}
      <div className="flex flex-col gap-2">
        {problem ? (
          <p role="alert" className="text-destructive text-base">
            {problem}
          </p>
        ) : null}
        <Button
          type="submit"
          size="lg"
          className="h-14 w-full text-lg"
          disabled={!hydrated || busy || !person}
        >
          {busy ? "Un momento…" : person ? "Ho capito, continua" : "Prima dicci chi sei"}
        </Button>
        {secondary}
      </div>
    </form>
  );
}
