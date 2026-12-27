"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DateField } from "@/components/DateField";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { PanelContent } from "@/features/timeline/PanelContent";
import { useAsOpened } from "@/components/use-as-opened";
import { useFocusReturn } from "@/lib/hooks/use-focus-return";
import type { PlainDate } from "@/lib/dates/plain-date";
import { setDeadlineAction } from "./actions";
import { withArticle } from "./public/format";
import { deadlineWarnings, deadlineWarningText, formatDayMonth } from "./view";

const FIELD_ID = "deadline-date";

export const DEADLINE_PAST = "Questa data è già passata. Scegline una da oggi in poi.";
export const DEADLINE_INVALID = "Scegli una data entro i prossimi 3 anni.";
export const DEADLINE_EMPTY = "Scegli una data.";
export const DEADLINE_GENERIC = "Non sono riuscito a salvare la scadenza. Riprova.";
export const DEADLINE_BR6 =
  "I messaggi che hai già mandato restano come sono: chi apre il link vede sempre la scadenza aggiornata.";
export const DEADLINE_TODAY = "Le risposte si chiudono stasera alle 23:59.";

/**
 * "Scadenza delle risposte" (design §5, AC9). Mount it while open (a read-only person gets no sheet,
 * only the line). `today` is the Europe/Rome day (injectable clock); `version` is `deadlineVersion`
 * (0 = never set). A partner's change (`deadline_changed`) refreshes the screen: when the new
 * values arrive the field shows them and the notice names the new date; the person saves again.
 */
export function DeadlineSheet({
  responsesUntil: liveUntil,
  version: liveVersion,
  weddingDate,
  today,
  onOpenChange,
  returnFocusLabels = ["Altro"],
}: {
  responsesUntil: PlainDate | null;
  version: number;
  weddingDate: PlainDate | null;
  today: PlainDate;
  onOpenChange: (open: boolean) => void;
  /**
   * `aria-label`s of the buttons that can open the sheet, tried when the opener is gone or never had
   * the focus (Safari): the card row's label and "Altro". The opener itself wins when it is still there.
   */
  returnFocusLabels?: readonly string[];
}) {
  const router = useRouter();
  const returnFocus = useFocusReturn(true, returnFocusLabels);
  const fieldId = FIELD_ID;
  const [{ responsesUntil, version }, follow] = useAsOpened({
    responsesUntil: liveUntil,
    version: liveVersion,
  });
  const [value, setValue] = useState<string>(responsesUntil ?? "");
  const [seenVersion, setSeenVersion] = useState(version);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [changedAt, setChangedAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  // The partner's value arrives with a new version: the field follows it (during render, no effect).
  if (version !== seenVersion) {
    setSeenVersion(version);
    setValue(responsesUntil ?? "");
    setFieldError(null);
  }

  const chosen = value === "" ? null : value;
  const warning = deadlineWarnings(chosen, { weddingDate })[0];
  const changedText =
    changedAt === null
      ? null
      : version === changedAt
        ? "Il tuo partner ha appena cambiato la scadenza. Controlla e salva di nuovo."
        : responsesUntil
          ? `Il tuo partner ha appena cambiato la scadenza: ora è ${withArticle(formatDayMonth(responsesUntil))}. Controlla e salva di nuovo.`
          : "Il tuo partner ha appena tolto la scadenza. Controlla e salva di nuovo.";

  async function save(until: PlainDate | null) {
    setFailure(null);
    setFieldError(null);
    if (until !== null) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(until)) return setFieldError(DEADLINE_INVALID);
      if (until < today) return setFieldError(DEADLINE_PAST);
    }
    follow();
    setBusy(true);
    let result: Awaited<ReturnType<typeof setDeadlineAction>>;
    try {
      result = await setDeadlineAction({ until, expectedVersion: version });
    } catch {
      setBusy(false);
      return setFailure(DEADLINE_GENERIC);
    }
    setBusy(false);
    if (result.ok) {
      toast(until === null ? "Scadenza tolta." : "Scadenza salvata.");
      onOpenChange(false);
      router.refresh();
      return;
    }
    if (result.code === "deadline_past") return setFieldError(DEADLINE_PAST);
    if (result.code === "deadline_invalid") return setFieldError(DEADLINE_INVALID);
    if (result.code === "deadline_changed") {
      setChangedAt(version);
      router.refresh();
      return;
    }
    setFailure(result.code === "session" ? result.message : DEADLINE_GENERIC);
  }

  return (
    <Sheet open onOpenChange={(next) => (busy ? undefined : onOpenChange(next))}>
      <PanelContent
        aria-describedby="deadline-hint"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          document.getElementById(fieldId)?.focus();
        }}
        onCloseAutoFocus={returnFocus}
      >
        <SheetHeader>
          <SheetTitle>Scadenza delle risposte</SheetTitle>
          <SheetDescription id="deadline-hint">
            Valgono fino alle 23:59 di quel giorno.
          </SheetDescription>
        </SheetHeader>
        <DateField
          id={fieldId}
          label="Rispondono entro il"
          value={value}
          min={today}
          disabled={busy}
          {...(fieldError ? { error: fieldError } : {})}
          onChange={(next) => {
            setValue(next);
            setFieldError(null);
          }}
        />
        {chosen === today ? (
          <p role="status" className="text-base">
            {DEADLINE_TODAY}
          </p>
        ) : null}
        {warning ? (
          <p role="status" className="text-base">
            {deadlineWarningText(warning)}
          </p>
        ) : null}
        {changedText ? (
          <p role="status" className="text-base font-medium">
            {changedText}
          </p>
        ) : null}
        <p className="text-muted-foreground text-base">{DEADLINE_BR6}</p>
        {failure ? (
          <p role="alert" className="text-destructive text-base">
            {failure}
          </p>
        ) : null}
        <SheetFooter>
          <Button
            type="button"
            disabled={busy}
            onClick={() => (chosen === null ? setFieldError(DEADLINE_EMPTY) : void save(chosen))}
          >
            {busy ? "Un attimo…" : "Salva"}
          </Button>
          {responsesUntil !== null ? (
            <Button type="button" variant="outline" disabled={busy} onClick={() => void save(null)}>
              Togli la scadenza
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            Annulla
          </Button>
        </SheetFooter>
      </PanelContent>
    </Sheet>
  );
}
