"use client";

import { useId, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { useWrites } from "@/components/use-writes";
import { useWatching } from "@/components/use-watching";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  forPeopleText,
  headCount,
  manualPeople,
  MAX_MANUAL_PEOPLE,
  peopleText,
  resolvePeople,
  type EstimateCounts,
  type EstimateSource,
  type Headcount,
  type People,
} from "@/domain/location-costs";
import { setEstimateAction } from "./actions";
import type { EstimateContext } from "./types";

const NUMBER_ERROR = `Scrivi un numero da 0 a ${MAX_MANUAL_PEOPLE}`;
const FIELDS = [
  ["adults", "Adulti"],
  ["children", "Bambini"],
  ["infants", "Neonati"],
] as const;

type Draft = Record<(typeof FIELDS)[number][0], string>;

const NOBODY: People = { adults: 0, children: 0, infants: 0 };

/** The two parts of a list/yes source, split by the domain (party is 0 without party keys). */
const sourceHeadcount = (
  source: "guest_list" | "rsvp_yes",
  counts: EstimateCounts,
): Headcount | null =>
  resolvePeople(
    {
      source,
      manualAdults: null,
      manualChildren: null,
      manualInfants: null,
      updatedBy: null,
    },
    counts,
    null,
  ).people;

/** "92 persone + 30 solo al party" (no "per"): the confirmation after saving. */
const usedText = (h: Headcount): string => forPeopleText(h).replace(/^per /, "");

/** Today's composition with no party people, "per 92 persone + 30 solo al party" with some (AC11). */
const detailText = (h: Headcount): string =>
  headCount(h.party) > 0 ? forPeopleText(h) : peopleText(h.main);

const toDraft = (p: People): Draft =>
  headCount(p) === 0
    ? { adults: "", children: "", infants: "" }
    : { adults: String(p.adults), children: String(p.children), infants: String(p.infants) };

/** Empty is 0; anything but 0-9999 whole is `null`. */
function parseDraft(draft: Draft): People | null {
  const out: Record<string, number> = {};
  for (const [key] of FIELDS) {
    const raw = draft[key].trim();
    if (raw !== "" && !/^\d{1,4}$/.test(raw)) return null;
    out[key] = raw === "" ? 0 : Number(raw);
  }
  return out as unknown as People;
}

/**
 * Adults, children and infants of one part. With a `legend` it is a fieldset ("Tutto" / "Solo al
 * party") and every field has a full accessible name ("Adulti, solo al party"); without, the three
 * plain fields of today.
 */
function NumberFields({
  idPrefix,
  legend,
  suffix,
  help,
  draft,
  onChange,
  error,
}: {
  idPrefix: string;
  legend?: string;
  suffix?: string;
  help?: string;
  draft: Draft;
  onChange: (next: Draft) => void;
  /** Id of the error message, when there is one. */
  error: string | null;
}) {
  const helpId = `${idPrefix}-help`;
  const describedBy = [error, help ? helpId : null].filter(Boolean).join(" ") || undefined;
  const fields = (
    <div className="grid grid-cols-3 gap-2">
      {FIELDS.map(([key, label]) => (
        <div key={key} className="flex flex-col gap-1.5">
          <Label htmlFor={`${idPrefix}-${key}`}>{label}</Label>
          <Input
            id={`${idPrefix}-${key}`}
            inputMode="numeric"
            autoComplete="off"
            value={draft[key]}
            {...(suffix ? { "aria-label": `${label}, ${suffix}` } : {})}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            className="tabular-nums"
            onChange={(e) => onChange({ ...draft, [key]: e.target.value })}
          />
        </div>
      ))}
    </div>
  );
  if (!legend) return fields;
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="text-base leading-6 font-semibold">{legend}</legend>
      {fields}
      {help ? (
        <p id={helpId} className="text-muted-foreground text-sm">
          {help}
        </p>
      ) : null}
    </fieldset>
  );
}

interface FormProps {
  context: EstimateContext;
  partnerName: string;
  /** Who changed the number last, when known ("Cambiato da {nome}"). */
  writerName: string | null;
  onDone: () => void;
  onCancel: () => void;
}

function Form({ context, partnerName, writerName, onDone, onCancel }: FormProps) {
  const router = useRouter();
  const uid = useId();
  const resolved = resolvePeople(context.setting, context.counts, context.band);
  const { counts, setting } = context;
  // Nothing readable and nothing chosen yet: do not preselect (and then freeze, D2) a source that is off.
  const [source, setSource] = useState<EstimateSource>(
    !setting && counts === null ? "manual" : resolved.source,
  );
  // The party part exists only with the party columns (`partyReady`); below it the dialog is as before.
  const partyReady = context.partyReady === true;
  const start: Headcount = setting
    ? manualPeople(setting)
    : resolved.source === "manual" && resolved.people
      ? resolved.people
      : { main: NOBODY, party: NOBODY };
  const [draft, setDraft] = useState<Draft>(toDraft(start.main));
  const [partyDraft, setPartyDraft] = useState<Draft>(toDraft(start.party));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const { ask } = useWrites();
  const watching = useWatching();

  const listPeople = counts ? sourceHeadcount("guest_list", counts) : null;
  const yesPeople = counts ? sourceHeadcount("rsvp_yes", counts) : null;
  const saidNo = counts?.no ? counts.no.adult + counts.no.child + counts.no.infant : 0;
  const options: { value: EstimateSource; label: string; detail: string | null; off: boolean }[] = [
    {
      value: "guest_list",
      label: "La lista invitati",
      detail: listPeople
        ? `${detailText(listPeople)}${saidNo > 0 ? ", senza chi ha detto no" : ""}`
        : "numero non disponibile",
      off: counts === null,
    },
    {
      value: "rsvp_yes",
      label: "Chi ha detto sì",
      detail: yesPeople ? detailText(yesPeople) : "numero non disponibile",
      off: counts === null,
    },
    { value: "manual", label: "Scrivo io i numeri", detail: null, off: false },
  ];

  async function save() {
    let manual: People | undefined;
    let manualParty: People | undefined;
    if (source === "manual") {
      const parsed = parseDraft(draft);
      const parsedParty = partyReady ? parseDraft(partyDraft) : NOBODY;
      if (!parsed || !parsedParty) {
        setError(NUMBER_ERROR);
        return;
      }
      manual = parsed;
      if (partyReady) manualParty = parsedParty;
    }
    setError(null);
    setPending(true);
    const result = await ask(
      "la scelta sul numero di persone",
      () =>
        setEstimateAction({
          source,
          ...(manual ? { manual } : {}),
          ...(manualParty ? { manualParty } : {}),
        }),
      watching,
    );
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    const people: Headcount | null = manual
      ? { main: manual, party: manualParty ?? NOBODY }
      : source === "guest_list"
        ? listPeople
        : yesPeople;
    toast(people ? `Ora le stime usano ${usedText(people)}.` : "Numero per le stime cambiato.");
    router.refresh();
    onDone();
  }

  const emptyManual =
    source === "manual" &&
    FIELDS.every(
      ([key]) => draft[key].trim() === "" && (!partyReady || partyDraft[key].trim() === ""),
    );
  const errorId = `${uid}-error`;
  return (
    <>
      <DialogHeader>
        <DialogTitle>Per quante persone?</DialogTitle>
        <DialogDescription>Vale per tutte le location e per {partnerName}.</DialogDescription>
      </DialogHeader>
      <RadioGroup
        value={source}
        onValueChange={(v) => setSource(v as EstimateSource)}
        aria-label="Da dove prendere il numero"
      >
        {options.map((o) => (
          <label
            key={o.value}
            className="flex min-h-11 cursor-pointer items-start gap-3 py-1.5"
            data-testid={`source-${o.value}`}
          >
            <RadioGroupItem value={o.value} disabled={o.off} className="mt-0.5" />
            <span className="min-w-0 break-words">
              {o.label}
              {o.detail ? ` (${o.detail})` : ""}
              {resolved.isDefault && !o.off && o.value === resolved.source ? " (predefinita)" : ""}
            </span>
          </label>
        ))}
      </RadioGroup>
      {source === "manual" ? (
        <div className="flex flex-col gap-2">
          <div className={partyReady ? "grid grid-cols-1 gap-4 sm:grid-cols-2" : undefined}>
            <NumberFields
              idPrefix={`${uid}-main`}
              {...(partyReady ? { legend: "Tutto", suffix: "tutto" } : {})}
              draft={draft}
              onChange={setDraft}
              error={error ? errorId : null}
            />
            {partyReady ? (
              <NumberFields
                idPrefix={`${uid}-party`}
                legend="Solo al party"
                suffix="solo al party"
                help="Lascia vuoto se non ci sono."
                draft={partyDraft}
                onChange={setPartyDraft}
                error={error ? errorId : null}
              />
            ) : null}
          </div>
          {!setting && resolved.needsReview ? (
            <p className="text-muted-foreground text-sm">
              120 dalla fascia che avevi indicato: correggi
            </p>
          ) : emptyManual ? (
            <p className="text-muted-foreground text-sm">Quante persone pensi di invitare?</p>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      {writerName ? (
        <p className="text-muted-foreground text-sm">Cambiato da {writerName}</p>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
          Annulla
        </Button>
        <Button type="button" onClick={save} disabled={pending}>
          {pending ? "Un attimo…" : "Salva"}
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * "Per quante persone?" (AC3, D3): one number for the whole wedding, last write wins. Opens over the
 * cost sheet without closing it; on close the focus goes back to `returnFocus` ("Cambia"), which a
 * Radix dialog without a trigger would not do by itself.
 */
export function GuestCountDialog({
  open,
  onOpenChange,
  returnFocus,
  ...form
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocus?: RefObject<HTMLElement | null>;
} & Omit<FormProps, "onDone" | "onCancel">) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus?.current?.focus();
        }}
      >
        <Form {...form} onDone={() => onOpenChange(false)} onCancel={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
