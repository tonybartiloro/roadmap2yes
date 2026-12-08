"use client";

import { useState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useFocusReturn } from "@/lib/hooks/use-focus-return";
import { usePresenceActions } from "./use-presence-actions";
import { markPresencePreview, type MarkPresencePreview, type RsvpResponse } from "./view";

type Choice = "yes" | "no" | "pending";

const CHOICES: readonly { value: Choice; label: string }[] = [
  { value: "yes", label: "Sì" },
  { value: "no", label: "No" },
  { value: "pending", label: "In attesa" },
];
const NAMED = { yes: "Sì", no: "No", pending: "in attesa" } as const;

const people = (n: number) => (n === 1 ? "1 persona" : `${n} persone`);

/** AC17: bulk actions leave the spouses out and say how many ("5 sposi saltati", "1 sposo saltato"). */
export const spousesSkippedText = (n: number): string =>
  n === 1 ? "1 sposo saltato" : `${n} sposi saltati`;

/** Everybody in the selection is a spouse: nothing to do (design "Azioni di massa"). */
export const ONLY_SPOUSES = "Gli sposi non si possono includere: nessuna modifica.";

/** The consequences of a choice, in the words of design §4 (lines at zero are left out). */
export function consequenceLines(
  choice: Choice,
  p: MarkPresencePreview,
): { lines: string[]; preferences: string | null } {
  if (p.toChange === 0) return { lines: [], preferences: null };
  const lines = [
    choice === "pending"
      ? `Tolgo la risposta a ${people(p.toChange)}.`
      : `Segno ${NAMED[choice]} per ${people(p.toChange)}.`,
  ];
  if (p.alreadyAnswered > 0) {
    const had =
      p.alreadyAnswered === 1
        ? "1 aveva già risposto"
        : `${p.alreadyAnswered} avevano già risposto`;
    lines.push(`${had}${p.answeredByGuest > 0 ? `, ${p.answeredByGuest} dall'invitato` : ""}.`);
  }
  const preferences =
    p.preferencesCleared === 0
      ? null
      : p.preferencesCleared === 1
        ? "1 preferenza verrà cancellata."
        : `${p.preferencesCleared} preferenze verranno cancellate.`;
  return { lines, preferences };
}

function unchangedLine(choice: Choice, n: number): string | null {
  if (n === 0) return null;
  if (choice === "pending") {
    return n === 1
      ? "1 è già in attesa: resta come è."
      : `${n} sono già in attesa: restano come sono.`;
  }
  return n === 1
    ? `1 ha già detto ${NAMED[choice]}: resta come è.`
    : `${n} hanno già detto ${NAMED[choice]}: restano come sono.`;
}

/**
 * "Segna presenza di N persone" (design §4, AC7, D4, D10): Sì / No / In attesa with no default, the
 * consequences with the real numbers of what the person sees, then the run with "Segno… N di M".
 * Mounted only while open. While it runs it cannot be closed (Esc, outside, Annulla). `onDone`
 * fires after a complete run (the screen leaves selection mode); the dialog closes itself too.
 */
export function MarkPresenceDialog({
  ids: selected,
  spouseIds,
  responses,
  onOpenChange,
  onDone,
}: {
  ids: readonly string[];
  /** The spouses among the people of the screen: left out of the run and counted (AC17). */
  spouseIds?: ReadonlySet<string>;
  responses: readonly RsvpResponse[];
  onOpenChange: (open: boolean) => void;
  onDone?: () => void;
}) {
  const { mark, progress } = usePresenceActions();
  const [choice, setChoice] = useState<Choice | null>(null);
  const returnFocus = useFocusReturn(true, ["Altro"]);
  const running = progress !== null;
  const unique = [...new Set(selected)];
  const ids = spouseIds ? unique.filter((id) => !spouseIds.has(id)) : unique;
  const skippedSpouses = unique.length - ids.length;
  const onlySpouses = skippedSpouses > 0 && ids.length === 0;
  const total = ids.length;
  const preview = choice
    ? markPresencePreview(ids, choice === "pending" ? null : choice, responses)
    : null;
  const nothing = onlySpouses || (preview !== null && preview.toChange === 0);
  const text = choice && preview ? consequenceLines(choice, preview) : null;
  const same = choice && preview ? unchangedLine(choice, preview.unchanged) : null;

  async function run() {
    if (!choice) return;
    const ok = await mark(ids, choice === "pending" ? null : choice);
    if (ok) {
      onOpenChange(false);
      onDone?.();
    }
  }

  return (
    <AlertDialog open onOpenChange={(next) => (running ? undefined : onOpenChange(next))}>
      <AlertDialogContent onCloseAutoFocus={returnFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>{`Segna presenza di ${people(total)}`}</AlertDialogTitle>
          <AlertDialogDescription>
            Il calcolo è in base a quello che vedi: l&apos;esito vero lo trovi dopo.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <RadioGroup
          aria-label="Cosa segnare"
          value={choice ?? ""}
          disabled={running}
          onValueChange={(value) => setChoice(value as Choice)}
        >
          {CHOICES.map((option) => (
            <label key={option.value} className="flex min-h-11 items-center gap-3 text-base">
              <RadioGroupItem value={option.value} />
              {option.label}
            </label>
          ))}
        </RadioGroup>
        <div aria-live="polite" className="flex flex-col gap-1 text-base">
          {onlySpouses ? (
            <p>{ONLY_SPOUSES}</p>
          ) : text === null ? (
            <p>Scegli cosa segnare.</p>
          ) : nothing ? (
            <>
              <p>Nessuna persona da cambiare.</p>
              {same ? <p>{same}</p> : null}
            </>
          ) : (
            <>
              {text.lines.map((line) => (
                <p key={line}>{line}</p>
              ))}
              {text.preferences ? <p role="status">{text.preferences}</p> : null}
              {same ? <p>{same}</p> : null}
            </>
          )}
          {skippedSpouses > 0 && !onlySpouses ? <p>{spousesSkippedText(skippedSpouses)}.</p> : null}
        </div>
        {progress ? (
          <p role="status" className="text-base font-medium">
            {`Segno… ${progress.done} di ${progress.total}`}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={running}>Annulla</AlertDialogCancel>
          <Button
            type="button"
            disabled={running || choice === null || nothing || onlySpouses}
            onClick={() => void run()}
          >
            {choice ? `Segna ${NAMED[choice]}` : "Segna"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
