"use client";

import { useId, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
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
  headCount,
  manualPeople,
  MAX_MANUAL_PEOPLE,
  peopleText,
  resolvePeople,
  type CountTriple,
  type EstimateSource,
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

const asPeople = (t: CountTriple): People => ({
  adults: t.adult,
  children: t.child,
  infants: t.infant,
});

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

interface FormProps {
  context: EstimateContext;
  partnerName: string;
  meName: string;
  /** Who changed the number last, when known ("Cambiato da {nome}"). */
  writerName: string | null;
  onDone: (changedBy: string | null) => void;
  onCancel: () => void;
}

function Form({ context, partnerName, meName, writerName, onDone, onCancel }: FormProps) {
  const router = useRouter();
  const uid = useId();
  const resolved = resolvePeople(context.setting, context.counts, context.band);
  const { counts, setting } = context;
  const [source, setSource] = useState<EstimateSource>(resolved.source);
  const [draft, setDraft] = useState<Draft>(
    toDraft(
      setting
        ? manualPeople(setting)
        : resolved.source === "manual" && resolved.people
          ? resolved.people
          : { adults: 0, children: 0, infants: 0 },
    ),
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const options: { value: EstimateSource; label: string; detail: string | null; off: boolean }[] = [
    {
      value: "guest_list",
      label: "La lista invitati",
      detail: counts ? peopleText(asPeople(counts.guestList)) : "numero non disponibile",
      off: counts === null,
    },
    {
      value: "rsvp_yes",
      label: "Chi ha detto sì",
      detail: counts ? peopleText(asPeople(counts.yes)) : "numero non disponibile",
      off: counts === null,
    },
    { value: "manual", label: "Scrivo io i numeri", detail: null, off: false },
  ];

  async function save() {
    let manual: People | undefined;
    if (source === "manual") {
      const parsed = parseDraft(draft);
      if (!parsed) {
        setError(NUMBER_ERROR);
        return;
      }
      manual = parsed;
    }
    setError(null);
    setPending(true);
    const result = await setEstimateAction({ source, ...(manual ? { manual } : {}) });
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    const people =
      manual ?? (counts ? asPeople(source === "guest_list" ? counts.guestList : counts.yes) : null);
    toast(
      people ? `Ora le stime usano ${headCount(people)} persone.` : "Numero per le stime cambiato.",
    );
    router.refresh();
    onDone(meName);
  }

  const emptyManual = source === "manual" && FIELDS.every(([key]) => draft[key].trim() === "");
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
              {resolved.isDefault && o.value === resolved.source ? " (predefinita)" : ""}
            </span>
          </label>
        ))}
      </RadioGroup>
      {source === "manual" ? (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-3 gap-2">
            {FIELDS.map(([key, label]) => (
              <div key={key} className="flex flex-col gap-1.5">
                <Label htmlFor={`${uid}-${key}`}>{label}</Label>
                <Input
                  id={`${uid}-${key}`}
                  inputMode="numeric"
                  autoComplete="off"
                  value={draft[key]}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? errorId : undefined}
                  className="tabular-nums"
                  onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                />
              </div>
            ))}
          </div>
          {emptyManual ? (
            <p className="text-muted-foreground text-sm">
              {resolved.needsReview
                ? "120 dalla fascia che avevi indicato: correggi"
                : "Quante persone pensi di invitare?"}
            </p>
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
  onChanged,
  ...form
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocus?: RefObject<HTMLElement | null>;
  /** After a successful save, with the name of who saved ("Cambiato da {nome}"). */
  onChanged?: (name: string) => void;
} & Omit<FormProps, "onDone" | "onCancel">) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus?.current?.focus();
        }}
      >
        <Form
          {...form}
          onDone={(name) => {
            if (name) onChanged?.(name);
            onOpenChange(false);
          }}
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
