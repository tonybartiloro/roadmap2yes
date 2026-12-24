"use client";

import { useId } from "react";
import { RadioGroup as RadioPrimitive } from "radix-ui";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { COPY } from "./copy";
import type { FirstPartner } from "../data";
import type { Failed } from "./useInvitesSave";

/** The shapes of the Inviti tab (FEAT-2026-030): one card, one card title, one field label, one segmented control. */
export const CARD = "bg-card shadow-card flex min-w-0 flex-col gap-5 rounded-xl p-4 md:p-6";
export const CARD_TITLE = "text-[23px] leading-7 font-semibold";
export const FIELD_LABEL = "text-sm leading-5 font-semibold";
export const SEGMENTS = "bg-muted grid grid-cols-2 gap-1 rounded-[16px] p-1";
/** 36 px tall inside a 44 px box: the hit area reaches the edges of the box. */
export const SEGMENT = cn(
  "text-muted-foreground relative flex min-h-9 min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-[12px]",
  "px-2 py-1 text-center text-sm leading-5 font-semibold break-words after:absolute after:inset-x-0 after:-inset-y-1",
  "data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=checked]:bg-card data-[state=checked]:text-foreground",
  "disabled:cursor-not-allowed disabled:opacity-60",
);

/** A save that failed, in the card that was touched (AC10). */
export function SaveError({ failed, onClear }: { failed: Failed | null; onClear: () => void }) {
  if (!failed) return null;
  return (
    <Alert variant="destructive" role="alert">
      <AlertDescription className="flex flex-col items-start gap-2">
        <span>{failed.message}</span>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            onClear();
            failed.retry();
          }}
        >
          {COPY.retry}
        </Button>
      </AlertDescription>
    </Alert>
  );
}

/**
 * An optional time, `HH:MM`. It is saved when the person leaves the field (a half-typed time is never saved);
 * "Togli l'ora" puts the line away. The key makes the field take the saved value again after an undo.
 */
export function TimeField({
  label,
  value,
  onCommit,
  disabled,
}: {
  label: string;
  value: string | null;
  onCommit: (next: string | null) => void;
  disabled: boolean;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className={FIELD_LABEL}>
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Input
          key={value ?? ""}
          id={id}
          type="time"
          className="w-36 px-3.5"
          defaultValue={value ?? ""}
          disabled={disabled}
          onBlur={(event) => {
            const next = event.currentTarget.value === "" ? null : event.currentTarget.value;
            if (next !== value) onCommit(next);
          }}
          onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
        />
        {value && !disabled ? (
          <Button type="button" variant="ghost" className="px-0 hover:bg-transparent hover:underline" onClick={() => onCommit(null)}>
            Togli l&apos;ora
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** "Chi viene per primo": the two orders written out with the names, e.g. "Jolanda e Tito" and "Tito e Jolanda". */
export function FirstPartnerField({
  first,
  names,
  onChange,
  disabled,
}: {
  first: FirstPartner;
  names: readonly [string, string];
  onChange: (next: FirstPartner) => void;
  disabled: boolean;
}) {
  const label = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <p id={label} className={FIELD_LABEL}>
        Chi viene per primo
      </p>
      <RadioPrimitive.Root
        aria-labelledby={label}
        value={String(first)}
        onValueChange={(next) => (next === "1" || next === "2") && onChange(next === "1" ? 1 : 2)}
        className={SEGMENTS}
        disabled={disabled}
      >
        <RadioPrimitive.Item value="1" className={SEGMENT}>
          {`${names[0]} e ${names[1]}`}
        </RadioPrimitive.Item>
        <RadioPrimitive.Item value="2" className={SEGMENT}>
          {`${names[1]} e ${names[0]}`}
        </RadioPrimitive.Item>
      </RadioPrimitive.Root>
    </div>
  );
}
