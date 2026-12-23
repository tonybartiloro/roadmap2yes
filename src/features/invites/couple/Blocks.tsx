"use client";

import { useId } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup } from "@/components/ui/radio-group";
import { COPY } from "./copy";
import { Choice } from "./StylePicker";
import type { InviteCounts, Missing } from "./summary";
import type { FirstPartner } from "../data";

/** Riepilogo: the numbers, what is missing with the way to fix it, and the lines of the design. No switch (AC1). */
export function SummaryBlock({ counts, missing, canWrite }: { counts: InviteCounts | null; missing: readonly Missing[]; canWrite: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      {counts ? (
        <p className="text-lg font-medium" data-testid="invite-counts">
          Mandati {counts.sent} · Da mandare {counts.toSend}
          {counts.resend > 0 ? ` · Da rimandare ${counts.resend}` : ""}
        </p>
      ) : null}
      {missing.map((item) => (
        <div key={item.key} className="border-border flex flex-col items-start gap-1 rounded-md border p-3" data-testid={`missing-${item.key}`}>
          <p>{item.text}</p>
          <Link href={item.href} className="text-primary inline-flex min-h-11 items-center underline underline-offset-4">
            {item.link}
          </Link>
        </div>
      ))}
      <p>{COPY.opensWhenSent}</p>
      {canWrite ? <p className="text-muted-foreground">{COPY.trial}</p> : <p className="text-muted-foreground">{COPY.readOnly}</p>}
    </div>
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
      <Label htmlFor={id}>{label}</Label>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          key={value ?? ""}
          id={id}
          type="time"
          className="h-11 w-40"
          defaultValue={value ?? ""}
          disabled={disabled}
          onBlur={(event) => {
            const next = event.currentTarget.value === "" ? null : event.currentTarget.value;
            if (next !== value) onCommit(next);
          }}
          onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
        />
        {value && !disabled ? (
          <Button type="button" variant="ghost" className="min-h-11" onClick={() => onCommit(null)}>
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
    <div className="flex min-w-0 flex-col gap-2">
      <p id={label} className="text-base font-medium">
        Chi viene per primo
      </p>
      <RadioGroup
        aria-labelledby={label}
        value={String(first)}
        onValueChange={(next) => (next === "1" || next === "2") && onChange(next === "1" ? 1 : 2)}
        className="grid-cols-1 sm:grid-cols-2"
        disabled={disabled}
      >
        <Choice value="1" checked={first === 1} disabled={disabled}>
          <span className="font-medium break-words">{`${names[0]} e ${names[1]}`}</span>
        </Choice>
        <Choice value="2" checked={first === 2} disabled={disabled}>
          <span className="font-medium break-words">{`${names[1]} e ${names[0]}`}</span>
        </Choice>
      </RadioGroup>
    </div>
  );
}
