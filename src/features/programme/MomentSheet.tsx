"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useWrites } from "@/components/use-writes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { isAfterMidnight, type Audience } from "@/domain/programme";
import { useConflict } from "@/features/budget/use-conflict";
import { Field, Textarea } from "@/features/decisions/form-bits";
import {
  SheetAlert,
  SheetButtons,
  SheetForm,
  SheetFrame,
  type SheetFrameProps,
} from "@/features/suppliers/SheetFrame";
import { addMomentAction, updateMomentAction } from "./actions";
import { AUDIENCE_LABELS, formatMomentConflictValue, MOMENT_FIELD_LABELS } from "./field-labels";
import type { MomentStart } from "./MomentList";
import { NOTE_MAX, PLACE_MAX, schemas, TITLE_MAX } from "./schemas";
import type { Moment, VersionedResult } from "./types";

/** Who reads it, in the words under each choice (design.md). */
const AUDIENCE_HINTS: Readonly<Record<Audience, string>> = {
  all: "anche chi viene solo al party",
  wedding: "chi è invitato a tutto",
  party: "chi è invitato solo al party; chi viene a tutto non lo legge",
};
const AUDIENCES = ["all", "wedding", "party"] as const;
/** The counter of the note appears from here. */
const NOTE_NEAR = NOTE_MAX - 50;
export const GONE = "Questo momento non c'è più.";

type FieldName = "starts" | "title" | "place" | "note";
type Errors = Partial<Record<FieldName, string>>;

export type MomentSheetProps = Pick<SheetFrameProps, "open" | "onOpenChange" | "fallbackFocus"> & {
  /** `null` to add. */
  moment: Moment | null;
  /** What a suggestion of the first visit puts in the fields. */
  start?: MomentStart | null;
  /** The chosen location, "Nome, Comune". */
  place: string | null;
  /** Guests are reading the programme now. */
  visible: boolean;
  onSaved: (id: string) => void;
  /** "Elimina": the screen does it, and offers "Annulla". */
  onDelete: (moment: Moment) => void;
};

export function MomentSheet(props: MomentSheetProps) {
  const [pending, setPending] = useState(false);
  return (
    <SheetFrame
      open={props.open}
      onOpenChange={props.onOpenChange}
      fallbackFocus={props.fallbackFocus}
      title={props.moment ? "Modifica il momento" : "Aggiungi un momento"}
      pending={pending}
    >
      {/* Mounted only while open: every opening starts clean. */}
      <Body {...props} pending={pending} setPending={setPending} />
    </SheetFrame>
  );
}

function Body({
  moment,
  start,
  place: weddingPlace,
  visible,
  onOpenChange,
  onSaved,
  onDelete,
  pending,
  setPending,
}: MomentSheetProps & { pending: boolean; setPending: (pending: boolean) => void }) {
  const router = useRouter();
  const { ask } = useWrites();
  const id = useId();
  const fields = useRef<HTMLDivElement>(null);
  const [starts, setStarts] = useState(moment?.starts ?? start?.starts ?? "");
  const [title, setTitle] = useState(moment?.title ?? start?.title ?? "");
  const [audience, setAudience] = useState<Audience>(
    moment?.audience ?? start?.audience ?? "wedding",
  );
  const [place, setPlace] = useState(moment?.place ?? "");
  const [note, setNote] = useState(moment?.note ?? "");
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);

  // Focus on the first field to fix.
  useEffect(() => {
    if (Object.keys(errors).length === 0) return;
    fields.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  function finish(result: VersionedResult) {
    if (result.ok && moment) {
      onSaved(moment.id);
      onOpenChange(false);
    } else if (!result.ok) {
      setFormError(result.message);
    }
  }

  const conflict = useConflict({
    labels: MOMENT_FIELD_LABELS,
    formatValue: formatMomentConflictValue,
    partnerName: "Il partner",
    onResolved: finish,
    onCancel: () => {
      onOpenChange(false);
      router.refresh();
    },
  });

  async function submit() {
    setFormError(null);
    const parsed = schemas.add.safeParse({ starts, title, audience, place, note });
    if (!parsed.success) {
      const found: Errors = {};
      for (const issue of parsed.error.issues) {
        found[issue.path[0] as FieldName] ??= issue.message;
      }
      setErrors(found);
      return;
    }
    setErrors({});
    const values = parsed.data;
    const what = `la scheda di «${values.title}»`;

    if (!moment) {
      setPending(true);
      const added = await ask(
        what,
        () => addMomentAction(values),
        () => true,
      );
      setPending(false);
      if (!added.ok) return setFormError(added.message);
      onSaved(added.data.id);
      onOpenChange(false);
      return;
    }

    const send = (version: number) =>
      ask(
        what,
        () => updateMomentAction({ id: moment.id, version, ...values }),
        () => true,
      ) as Promise<VersionedResult>;
    setPending(true);
    const result = await send(moment.version);
    setPending(false);
    // Deleted by the other partner: nothing to compare, what was typed stays here.
    if (!result.ok && "conflict" in result && result.conflict.current === null) {
      setFormError(GONE);
      router.refresh();
      return;
    }
    if (conflict.handle(result, { ...values }, send, `questo momento («${moment.title}»)`)) return;
    finish(result);
  }

  return (
    <>
      <SheetForm
        onSubmit={() => void submit()}
        footer={
          <>
            {visible ? (
              <p className="text-muted-foreground text-sm">
                Gli invitati lo vedono appena salvate.
              </p>
            ) : null}
            {formError ? <SheetAlert>{formError}</SheetAlert> : null}
            <SheetButtons label="Salva" pending={pending} onCancel={() => onOpenChange(false)} />
          </>
        }
      >
        <div ref={fields} className="flex flex-col gap-4">
          <div className="grid items-start gap-3 min-[360px]:grid-cols-[9rem_minmax(0,1fr)]">
            <Field label="Ora" error={errors.starts}>
              {(control) => (
                <Input
                  {...control}
                  type="time"
                  required
                  value={starts}
                  onChange={(event) => setStarts(event.target.value)}
                />
              )}
            </Field>
            <Field label="Titolo" error={errors.title}>
              {(control) => (
                <Input
                  {...control}
                  required
                  autoComplete="off"
                  maxLength={TITLE_MAX}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                />
              )}
            </Field>
          </div>
          {starts && isAfterMidnight(starts) ? (
            <p className="text-muted-foreground -mt-2 text-sm">
              Dopo mezzanotte: va in fondo al programma.
            </p>
          ) : null}

          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-base leading-6 font-semibold">Chi lo vede</legend>
            <RadioGroup value={audience} onValueChange={(next) => setAudience(next as Audience)}>
              {AUDIENCES.map((value) => (
                <div key={value} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3 py-1.5">
                  <RadioGroupItem
                    value={value}
                    id={`${id}-${value}`}
                    aria-describedby={`${id}-${value}-hint`}
                  />
                  <span className="flex min-w-0 flex-col">
                    <Label htmlFor={`${id}-${value}`} className="leading-6">
                      {AUDIENCE_LABELS[value]}
                    </Label>
                    <span id={`${id}-${value}-hint`} className="text-muted-foreground text-sm">
                      {AUDIENCE_HINTS[value]}
                    </span>
                  </span>
                </div>
              ))}
            </RadioGroup>
          </fieldset>

          <Field
            label="Luogo (facoltativo)"
            error={errors.place}
            hint={`${
              weddingPlace
                ? `Lasciatelo vuoto se è ${weddingPlace}: gli invitati lo vedono già in alto.`
                : "Lasciatelo vuoto se è il luogo del matrimonio."
            } Se lo scrivete e poi cambia, correggetelo qui.`}
          >
            {(control) => (
              <Input
                {...control}
                autoComplete="off"
                maxLength={PLACE_MAX}
                value={place}
                onChange={(event) => setPlace(event.target.value)}
              />
            )}
          </Field>

          <Field
            label="Nota (facoltativa)"
            error={errors.note}
            hint={note.length >= NOTE_NEAR ? `${note.length} di ${NOTE_MAX} caratteri` : undefined}
          >
            {(control) => (
              <Textarea
                {...control}
                rows={3}
                maxLength={NOTE_MAX}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            )}
          </Field>

          {moment ? (
            <Button
              type="button"
              variant="outline"
              className="text-destructive self-start"
              disabled={pending}
              onClick={() => {
                onOpenChange(false);
                onDelete(moment);
              }}
            >
              Elimina
            </Button>
          ) : null}
        </div>
      </SheetForm>
      {conflict.dialog}
    </>
  );
}
