"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useHydrated } from "@/components/use-hydrated";
import { Button } from "@/components/ui/button";
import { cleanName, NAME_MAX, untilDay } from "@/domain/photos";
import { seenByText } from "@/domain/photos/gallery";
import { useEarlyInput } from "@/lib/hooks/use-early-input";
import { Cloud, Heart, MapPin, Trash2, Users } from "lucide-react";
import { callCarico } from "./browser";
import type { IdentifyResponse } from "../contract";

/** BR9: read before the first upload, and always reachable afterwards. */
export function Information({
  couple,
  closesOn,
  lastDay,
}: {
  couple: string;
  closesOn: string | null;
  /** With the gallery on: the last day of looking, which the couple may move (BR2). */
  lastDay?: string | null;
}) {
  const facts = [
    {
      icon: Users,
      text: lastDay ? (
        seenByText(lastDay)
      ) : (
        <>
          Le vedranno gli altri invitati, con il tuo nome,{" "}
          <b className={closesOn ? "whitespace-nowrap" : undefined}>
            {closesOn ? untilDay(closesOn) : "fino a 30\u00a0giorni dopo il matrimonio"}
          </b>
          .
        </>
      ),
    },
    {
      icon: Cloud,
      text: `Stanno in uno spazio online scelto da ${couple || "gli sposi"}, che possono scaricarle. Restano lì finché non le cancellano.`,
    },
    {
      icon: Trash2,
      text: "Puoi eliminare le tue quando vuoi, da questo telefono. Di quelle degli altri puoi chiedere che vengano tolte.",
    },
    {
      icon: Heart,
      text: "Carica solo foto che le persone ritratte sarebbero contente di vedere qui. Per i bambini, chiedi prima ai genitori.",
    },
    {
      icon: MapPin,
      text: "Le originali possono dire dove sono state scattate: questo arriva solo agli sposi, ma un video può mostrarlo.",
    },
  ];
  return (
    <ul className="flex flex-col gap-3 text-base">
      {facts.map(({ icon: Icon, text }, i) => (
        <li key={i} className="flex gap-3">
          <Icon className="text-primary mt-0.5 size-5 flex-none" aria-hidden="true" />
          <span>{text}</span>
        </li>
      ))}
    </ul>
  );
}

const PROBLEM: Partial<Record<string, string>> = {
  bad_name: "Scrivi il tuo nome: da 2 a 40 lettere.",
  busy: "Siete in tanti in questo momento: riprova tra poco.",
  link: "Questo indirizzo non funziona più: inquadra di nuovo il codice.",
};

/** The name, one field. `children` sit between the field and the button (the information). */
export function NameForm({
  token,
  initial = "",
  submitLabel,
  onDone,
  children,
  secondary,
}: {
  token: string;
  initial?: string;
  submitLabel: string;
  onDone: (name: string) => void;
  children?: ReactNode;
  /** A second, lighter way out, under the button. */
  secondary?: ReactNode;
}) {
  const [name, setName] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const hydrated = useHydrated();
  // What was typed on a slow phone before the page came alive is kept.
  useEarlyInput("nome-ospite", initial, setName);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const clean = cleanName(name);
    if (!clean) {
      setProblem(PROBLEM["bad_name"]!);
      document.getElementById("nome-ospite")?.focus();
      return;
    }
    setBusy(true);
    setProblem(null);
    const answer = await callCarico<IdentifyResponse>({
      op: "identify",
      token,
      name: clean,
      notice: true,
    });
    setBusy(false);
    if (answer?.ok) return onDone(answer.name);
    setProblem(
      (answer && PROBLEM[answer.reason]) ??
        "Non ci riesco adesso: controlla la connessione e riprova.",
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <label htmlFor="nome-ospite" className="font-semibold">
          Come ti chiami?
        </label>
        <input
          id="nome-ospite"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={NAME_MAX}
          autoComplete="given-name"
          autoCapitalize="words"
          enterKeyHint="done"
          aria-describedby="nome-aiuto"
          aria-invalid={problem !== null}
          className="border-input bg-surface focus-visible:ring-ring h-14 w-full rounded-md border px-4 text-xl focus-visible:ring-2 focus-visible:outline-none"
        />
        {problem ? (
          <p id="nome-aiuto" role="alert" className="text-destructive text-base">
            {problem}
          </p>
        ) : (
          <p id="nome-aiuto" className="text-muted-foreground text-base">
            Compare sulle tue foto.
          </p>
        )}
      </div>
      {children}
      <div className="flex flex-col gap-2">
        <Button
          type="submit"
          size="lg"
          className="h-14 w-full text-lg"
          disabled={!hydrated || busy}
        >
          {busy ? "Un momento…" : submitLabel}
        </Button>
        {secondary}
      </div>
    </form>
  );
}
