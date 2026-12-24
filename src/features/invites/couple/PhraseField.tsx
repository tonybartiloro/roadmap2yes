"use client";

import { useEffect, useId, useRef } from "react";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { PLACEHOLDER_BUTTONS, TEXT_LIMITS, type TextField } from "@/domain/invites";
import { normalizeText } from "@/domain/email-texts";
import { Textarea } from "@/features/decisions/form-bits";
import { cn } from "@/lib/utils";
import { COPY, counter } from "./copy";

type Control = HTMLInputElement | HTMLTextAreaElement;

/**
 * One text of the invitation (phrase, chat message): the field, a counter, buttons that put a piece of data at the
 * cursor, "Torna al testo predefinito" and the save. The checks come from the parent (`error`, `warning`): the same
 * `cleanInviteText` the database applies. Read-only members see the text and no button.
 */
export function PhraseField({
  field,
  label,
  value,
  onChange,
  multiline = false,
  error,
  warning,
  hint,
  readOnly,
  dirty = false,
  saving = false,
  saveLabel,
  onSave,
  onReset,
  placeholders = PLACEHOLDER_BUTTONS,
}: {
  field: TextField;
  label: string;
  value: string;
  onChange: (next: string) => void;
  multiline?: boolean;
  /** Why it cannot be saved: shown under the field with `role="alert"`. */
  error?: string | undefined;
  /** A piece of data that is missing: a note under the field; the text can still be saved (BR5). */
  warning?: string | undefined;
  /** A short line under the counter. */
  hint?: string;
  readOnly: boolean;
  dirty?: boolean;
  saving?: boolean;
  saveLabel?: string;
  /** Absent = nothing is saved from here: no "Salva" button. */
  onSave?: () => void;
  onReset: () => void;
  /** The pieces of data this text takes. */
  placeholders?: typeof PLACEHOLDER_BUTTONS;
}) {
  const id = useId();
  const control = useRef<Control | null>(null);
  const hadFocus = useRef(false);
  const caret = useRef<number | null>(null);
  const used = [...(normalizeText(value) ?? "")].length;
  const over = used > TEXT_LIMITS[field];
  const problem = error;

  // After an insert the new value is rendered: the caret goes after the piece and the focus comes back.
  useEffect(() => {
    const el = control.current;
    if (caret.current === null || !el) return;
    el.focus();
    el.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [value]);

  function insert(token: string) {
    const el = control.current;
    const start = hadFocus.current && el?.selectionStart != null ? el.selectionStart : value.length;
    const end = hadFocus.current && el?.selectionEnd != null ? el.selectionEnd : value.length;
    caret.current = start + token.length;
    onChange(value.slice(0, start) + token + value.slice(end));
  }

  const problemId = `${id}-problem`;
  const noteId = `${id}-note`;
  const counterId = `${id}-counter`;
  const common = {
    id,
    value,
    autoComplete: "off",
    readOnly,
    "aria-describedby": [problem ? problemId : null, warning ? noteId : null, counterId].filter(Boolean).join(" "),
    "aria-invalid": problem ? (true as const) : undefined,
    onFocus: () => {
      hadFocus.current = true;
    },
    onChange: (event: { target: Control }) => onChange(event.target.value),
    ref: (el: Control | null) => {
      control.current = el;
    },
  };

  return (
    <form
      className="flex min-w-0 flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!readOnly && dirty && !saving && !problem) onSave?.();
      }}
    >
      <Label htmlFor={id}>{label}</Label>
      {multiline ? <Textarea {...common} rows={4} /> : <Input {...common} type="text" className="h-11" />}
      {problem ? (
        <p id={problemId} role="alert" className="text-destructive text-sm break-words">
          {problem}
        </p>
      ) : null}
      {warning ? (
        <p id={noteId} role="status" className="text-sm break-words">
          {warning}
        </p>
      ) : null}
      <p id={counterId} className={cn("flex items-center gap-1 text-sm", over ? "text-destructive" : "text-muted-foreground")}>
        {over ? <AlertCircle aria-hidden className="size-4 shrink-0" /> : null}
        {counter(used, field)}
      </p>
      {hint ? <p className="text-muted-foreground text-sm">{hint}</p> : null}
      {readOnly ? null : (
        <>
          <div role="group" aria-label="Puoi inserire" className="flex flex-wrap items-center gap-1.5">
            {placeholders.map(({ label: name, token }) => (
              <Button
                key={token}
                type="button"
                variant="outline"
                className="min-h-11 px-3"
                aria-label={`Inserisci ${name}`}
                onClick={() => insert(token)}
              >
                {name}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onSave ? (
              <Button type="submit" className="min-h-11" disabled={!dirty || saving || Boolean(problem)}>
                {saveLabel}
              </Button>
            ) : null}
            <Button type="button" variant="ghost" className="min-h-11" disabled={saving} onClick={onReset}>
              {COPY.reset}
            </Button>
          </div>
        </>
      )}
    </form>
  );
}
