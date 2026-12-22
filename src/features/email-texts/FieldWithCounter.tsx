"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FIELD_LIMITS, type EmailField } from "@/domain/email-texts";
import { Textarea } from "@/features/decisions/form-bits";
import { useEarlyInput } from "@/lib/hooks/use-early-input";
import { cn } from "@/lib/utils";
import { countChars } from "./client";
import { FIELD_LABELS, FORM_COPY, charCounter, insertPlaceholderLabel, overLimit } from "./copy";

type Control = HTMLInputElement | HTMLTextAreaElement;

/**
 * One text field of the form (design 1.3): label, control without `maxLength`, "Puoi usare" buttons that insert at
 * the cursor, Unicode counter, "Vuoto" help and the error, all tied to the control with `aria-describedby`.
 */
export function FieldWithCounter({
  field,
  value,
  onChange,
  placeholders,
  error,
  multiline = false,
  inputRef,
}: {
  field: EmailField;
  value: string;
  onChange: (next: string) => void;
  placeholders: readonly string[];
  error?: string | undefined;
  multiline?: boolean;
  inputRef?: (el: Control | null) => void;
}) {
  const id = useId();
  useEarlyInput(id, value, onChange);
  const control = useRef<Control | null>(null);
  const hadFocus = useRef(false);
  const caret = useRef<number | null>(null);
  const used = countChars(value);
  const over = used > FIELD_LIMITS[field];
  const empty = used === 0;

  // Announced only when the limit is crossed or the field is back inside it, never at every key.
  const [wasOver, setWasOver] = useState(over);
  const [announce, setAnnounce] = useState("");
  if (over !== wasOver) {
    setWasOver(over);
    setAnnounce(over ? overLimit(used, field) : charCounter(used, field));
  }

  // After an insert the new value is rendered: put the caret after the token and give the focus back.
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

  const counterId = `${id}-counter`;
  const emptyId = `${id}-empty`;
  const errorId = `${id}-error`;
  const describedBy =
    [error ? errorId : null, counterId, empty ? emptyId : null].filter(Boolean).join(" ") ||
    undefined;
  const common = {
    id,
    value,
    // No browser restore on reload: an old text would come back over a newer one of the partner.
    autoComplete: "off",
    "aria-describedby": describedBy,
    "aria-invalid": error ? (true as const) : undefined,
    onFocus: () => {
      hadFocus.current = true;
    },
    onChange: (event: { target: Control }) => onChange(event.target.value),
    ref: (el: Control | null) => {
      control.current = el;
      inputRef?.(el);
    },
  };

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{FIELD_LABELS[field]}</Label>
      {multiline ? <Textarea {...common} rows={6} /> : <Input {...common} type="text" />}
      {error ? (
        <p id={errorId} className="text-destructive text-sm break-words">
          {error}
        </p>
      ) : null}
      <p
        id={counterId}
        className={cn(
          "flex items-center gap-1 text-sm",
          over ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {over ? <AlertCircle aria-hidden className="size-4 shrink-0" /> : null}
        <span>
          {charCounter(used, field)}
          {over && !error ? ` · ${overLimit(used, field)}` : ""}
        </span>
      </p>
      <span role="status" className="sr-only">
        {announce}
      </span>
      {placeholders.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground text-sm">{FORM_COPY.placeholdersIntro}</span>
          {placeholders.map((token) => (
            <Button
              key={token}
              type="button"
              variant="outline"
              size="sm"
              aria-label={insertPlaceholderLabel(token, field)}
              onClick={() => insert(token)}
            >
              {token}
            </Button>
          ))}
        </div>
      ) : null}
      {empty ? (
        <p id={emptyId} className="text-muted-foreground text-sm">
          {FORM_COPY.emptyHelp}
        </p>
      ) : null}
    </div>
  );
}
