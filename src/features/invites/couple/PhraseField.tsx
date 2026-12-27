"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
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
 *
 * `look="page"` (the Inviti tab, FEAT-2026-030): "Non salvato" by the label, "Inserisci" only while the field has the
 * focus, "Salva" only when the text changed, the reset only when `resettable`. Without it (save the date) every
 * button is always there.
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
  look,
  resettable = true,
  autoFocus = false,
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
  look?: "page";
  /** With `look="page"`: the text is not the default one. */
  resettable?: boolean;
  /** With `look="page"`: the field takes the focus when it appears. */
  autoFocus?: boolean;
}) {
  const id = useId();
  const page = look === "page";
  const control = useRef<Control | null>(null);
  const block = useRef<HTMLDivElement | null>(null);
  const pressed = useRef(false);
  const hadFocus = useRef(false);
  const caret = useRef<number | null>(null);
  const [active, setActive] = useState(false);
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

  useEffect(() => {
    if (autoFocus) control.current?.focus();
  }, [autoFocus]);

  // The field grows with its text also where `field-sizing` is not known.
  useLayoutEffect(() => {
    const el = control.current;
    if (!page || !(el instanceof HTMLTextAreaElement)) return;
    if (typeof CSS !== "undefined" && CSS.supports?.("field-sizing", "content")) return;
    el.style.height = "auto";
    if (el.scrollHeight > 0) el.style.height = `${el.scrollHeight + 2}px`;
  }, [value, page]);

  // Buttons under the field go away when the focus leaves, but never while a pointer is down: what is below would
  // move from under the finger and the tap would be lost.
  useEffect(() => {
    if (!active) return;
    const down = () => {
      pressed.current = true;
    };
    const up = () => {
      pressed.current = false;
      setTimeout(() => {
        if (block.current && !block.current.contains(document.activeElement)) setActive(false);
      }, 0);
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", up, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", up, true);
    };
  }, [active]);

  function insert(token: string) {
    const el = control.current;
    const start = hadFocus.current && el?.selectionStart != null ? el.selectionStart : value.length;
    const end = hadFocus.current && el?.selectionEnd != null ? el.selectionEnd : value.length;
    caret.current = start + token.length;
    onChange(value.slice(0, start) + token + value.slice(end));
  }

  /** A button that goes away with what it did gives the focus back to the field. */
  function keepFocus() {
    const at = document.activeElement;
    if (at !== control.current && block.current?.contains(at)) control.current?.focus();
  }

  const problemId = `${id}-problem`;
  const noteId = `${id}-note`;
  const counterId = `${id}-counter`;
  const unsavedId = `${id}-unsaved`;
  const common = {
    id,
    value,
    autoComplete: "off",
    readOnly,
    "aria-describedby": [
      problem ? problemId : null,
      warning ? noteId : null,
      page && dirty ? unsavedId : null,
      counterId,
    ]
      .filter(Boolean)
      .join(" "),
    "aria-invalid": problem ? (true as const) : undefined,
    onFocus: () => {
      hadFocus.current = true;
      setActive(true);
    },
    // one line: a pasted line break becomes a space
    onChange: (event: { target: Control }) =>
      onChange(
        page && !multiline ? event.target.value.replace(/[\r\n]+/g, " ") : event.target.value,
      ),
    ref: (el: Control | null) => {
      control.current = el;
    },
  };

  const problems = (
    <>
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
    </>
  );

  const submit = (event: { preventDefault: () => void }) => {
    event.preventDefault();
    if (readOnly || !dirty || saving || problem) return;
    keepFocus();
    onSave?.();
  };

  if (page) {
    const save = !readOnly && dirty && onSave;
    const reset = !readOnly && resettable;
    const box =
      "focus-visible:border-primary focus-visible:ring-primary px-3.5 focus-visible:ring-1 focus-visible:ring-offset-0";
    return (
      <form
        className="flex min-w-0 flex-col gap-1.5"
        data-saved={dirty ? undefined : true}
        onSubmit={submit}
      >
        <div className="flex items-baseline justify-between gap-2">
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <label htmlFor={id} className="text-sm leading-5 font-semibold">
              {label}
            </label>
            {dirty ? (
              <span
                id={unsavedId}
                className="bg-gold-soft text-gold-text rounded-xl px-2.5 text-sm leading-5 font-semibold"
              >
                Non salvato
              </span>
            ) : null}
          </span>
          <span
            id={counterId}
            className={cn(
              "flex shrink-0 items-center gap-1 text-sm",
              over ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {over ? <AlertCircle aria-hidden className="size-4 shrink-0" /> : null}
            {`${used} di ${TEXT_LIMITS[field]}`}
          </span>
        </div>
        <div
          ref={block}
          className="flex min-w-0 flex-col gap-1.5"
          onBlur={(event) => {
            if (!pressed.current && !event.currentTarget.contains(event.relatedTarget))
              setActive(false);
          }}
        >
          <Textarea
            {...common}
            rows={multiline ? 3 : 1}
            className={cn(
              box,
              "bg-surface [field-sizing:content] resize-none py-[9px] leading-6",
              multiline ? "min-h-24" : "min-h-11 overflow-hidden",
            )}
            {...(multiline
              ? {}
              : {
                  onKeyDown: (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
                    if (event.key !== "Enter") return;
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  },
                })}
          />
          {problems}
          {/* the focus stays where it is when one of these buttons is pressed */}
          <div
            className="flex min-w-0 flex-col gap-1.5 empty:hidden"
            onMouseDown={(event) => event.preventDefault()}
          >
            {active && !readOnly ? (
              <>
                <div
                  role="group"
                  aria-label="Puoi inserire"
                  className="flex flex-wrap items-center gap-x-2"
                >
                  <span className="text-muted-foreground text-sm" aria-hidden>
                    Inserisci
                  </span>
                  {placeholders.map(({ label: name, token }) => (
                    <button
                      key={token}
                      type="button"
                      className="group flex h-11 min-w-11 cursor-pointer items-center justify-center rounded-2xl"
                      aria-label={`Inserisci ${name}`}
                      onClick={() => insert(token)}
                    >
                      <span className="bg-muted group-hover:bg-muted/70 flex h-8 items-center rounded-2xl px-3 text-sm font-semibold">
                        {name}
                      </span>
                    </button>
                  ))}
                </div>
                {hint ? <p className="text-muted-foreground text-sm">{hint}</p> : null}
              </>
            ) : null}
            {save || reset ? (
              <div className="mt-3.5 flex flex-wrap items-center gap-x-6 gap-y-2">
                {save ? (
                  <Button type="submit" disabled={saving || Boolean(problem)}>
                    {saveLabel}
                  </Button>
                ) : null}
                {reset ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-auto min-h-11 px-0 text-left whitespace-normal hover:bg-transparent hover:underline"
                    disabled={saving}
                    onClick={() => {
                      keepFocus();
                      onReset();
                    }}
                  >
                    {COPY.reset}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </form>
    );
  }

  return (
    <form className="flex min-w-0 flex-col gap-2" onSubmit={submit}>
      <Label htmlFor={id}>{label}</Label>
      {multiline ? (
        <Textarea {...common} rows={4} />
      ) : (
        <Input {...common} type="text" className="h-11" />
      )}
      {problems}
      <p
        id={counterId}
        className={cn(
          "flex items-center gap-1 text-sm",
          over ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {over ? <AlertCircle aria-hidden className="size-4 shrink-0" /> : null}
        {counter(used, field)}
      </p>
      {hint ? <p className="text-muted-foreground text-sm">{hint}</p> : null}
      {readOnly ? null : (
        <>
          <div
            role="group"
            aria-label="Puoi inserire"
            className="flex flex-wrap items-center gap-1.5"
          >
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
              <Button
                type="submit"
                className="min-h-11"
                disabled={!dirty || saving || Boolean(problem)}
              >
                {saveLabel}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              className="min-h-11"
              disabled={saving}
              onClick={onReset}
            >
              {COPY.reset}
            </Button>
          </div>
        </>
      )}
    </form>
  );
}
