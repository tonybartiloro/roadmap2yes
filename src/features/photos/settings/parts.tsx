"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy, Eye, EyeOff, TriangleAlert } from "lucide-react";
import { isOldPage } from "@/components/lost-write";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { explain } from "./codes";

/** Long labels wrap instead of pushing a button out of a narrow card. */
export const WRAP = "h-auto min-h-11 py-2 text-center whitespace-normal";

/** Under the button of a guide. On an old page a reload empties the fields, and a secret is shown only once. */
export const noAnswer = (): string =>
  isOldPage()
    ? "L’app si è aggiornata mentre questa pagina era aperta. Non ricaricatela, o perdete i codici: aprite di nuovo la guida in un’altra scheda, qui mostrateli con l’occhio e copiateli là."
    : "Nessuna risposta. Controllate la connessione e riprovate.";

export function CopyButton({
  text,
  label = "Copia",
  className,
}: {
  text: string;
  label?: string;
  className?: string;
}) {
  const [said, setSaid] = useState<"" | "done" | "failed">("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  async function copy() {
    let done: "done" | "failed" = "done";
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      done = "failed";
    }
    setSaid(done);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaid(""), 4000);
  }
  return (
    <>
      <Button type="button" variant="outline" className={cn(WRAP, className)} onClick={copy}>
        {said === "done" ? <Check aria-hidden /> : <Copy aria-hidden />}
        {said === "done" ? "Copiato" : label}
      </Button>
      <span role="status" className="sr-only">
        {said === "done" ? "Copiato" : ""}
      </span>
      {said === "failed" ? (
        <p className="text-destructive w-full text-sm">
          Non riesco a copiare: selezionate il testo con il dito o col mouse.
        </p>
      ) : null}
    </>
  );
}

/** Something to paste elsewhere: the value selectable, and "Copia". */
export function CopyValue({
  title,
  value,
  code,
}: {
  title: string;
  value: string;
  /** A text to paste whole, shown line by line. */
  code?: boolean;
}) {
  return (
    <div className="bg-muted flex min-w-0 flex-col gap-2 rounded-lg p-3">
      <p className="text-muted-foreground text-sm">{title}</p>
      <p
        className={cn(
          "break-all select-all",
          code ? "font-mono text-sm whitespace-pre-wrap" : "font-semibold",
        )}
        data-testid="copy-value"
      >
        {value}
      </p>
      <div className="flex flex-wrap gap-2">
        <CopyButton text={value} className="bg-card" />
      </div>
    </div>
  );
}

export function WarningBox({ children }: { children: ReactNode }) {
  return (
    <div className="border-warning bg-muted flex min-w-0 items-start gap-3 rounded-lg border-l-4 p-3">
      <TriangleAlert aria-hidden className="text-warning mt-0.5 size-5 shrink-0" />
      <div className="flex min-w-0 flex-col gap-2">{children}</div>
    </div>
  );
}

/** A failure: what happened, what to do, and the code to send from a screenshot. */
export function FailureBox({ code, children }: { code: string; children?: ReactNode }) {
  const { what, todo } = explain(code);
  return (
    <div
      role="alert"
      data-testid="failure"
      className="border-destructive bg-card shadow-card flex min-w-0 flex-col gap-3 rounded-lg border border-l-4 p-4"
    >
      <div>
        <p className="font-semibold">Che cosa è successo</p>
        <p>{what}</p>
      </div>
      <div>
        <p className="font-semibold">Che cosa fare</p>
        <p>{todo}</p>
      </div>
      <p className="font-semibold tabular-nums">
        Codice <span data-testid="failure-code">{code}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        <CopyButton text={`Codice ${code}`} label="Copia il codice" />
        {children}
      </div>
    </div>
  );
}

export function Field({
  id,
  label,
  help,
  error,
  value,
  onChange,
  type = "text",
  masked,
  ...input
}: {
  id: string;
  label: string;
  help?: string;
  error?: string | undefined;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  /** A key: hidden, and never offered to the password manager as the login. */
  masked?: boolean;
} & Omit<React.ComponentProps<"input">, "onChange" | "value" | "type" | "id">) {
  const describedBy =
    [help ? `${id}-help` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") ||
    undefined;
  // Hidden letters are copied as dots: to check a key, or to take it to another tab, it has to be shown.
  const [shown, setShown] = useState(false);
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative min-w-0">
        <Input
          id={id}
          type={type}
          value={value}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
          {...(masked
            ? {
                "data-1p-ignore": true,
                "data-lpignore": "true",
                "data-form-type": "other",
              }
            : {})}
          {...input}
          className={cn(
            masked && "pr-12",
            masked && !shown && "[-webkit-text-security:disc]",
            input.className,
          )}
        />
        {masked ? (
          <button
            type="button"
            aria-label={`${shown ? "Nascondi" : "Mostra"} ${label}`}
            onClick={() => setShown(!shown)}
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring absolute inset-y-0 right-0 inline-flex w-12 items-center justify-center rounded-md outline-none focus-visible:ring-2"
          >
            {shown ? (
              <EyeOff aria-hidden className="size-5" />
            ) : (
              <Eye aria-hidden className="size-5" />
            )}
          </button>
        ) : null}
      </div>
      {help ? (
        <p id={`${id}-help`} className="text-muted-foreground text-sm">
          {help}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
