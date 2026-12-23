"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

/** The message of ONE recipient of the queue and "Modifica il messaggio"; remounted (key) for the next one. */
export function QueueMessage({
  message,
  maxLength,
  disabled = false,
  onChange,
}: {
  message: string;
  maxLength?: number;
  disabled?: boolean;
  onChange: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-base">
        <span className="font-medium">Messaggio: </span>
        <span className="line-clamp-3">{message}</span>
      </p>
      <Button
        type="button"
        variant="ghost"
        className="min-h-11 justify-start"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? (
          <ChevronDown aria-hidden className="size-5" />
        ) : (
          <ChevronRight aria-hidden className="size-5" />
        )}
        Modifica il messaggio
      </Button>
      {open ? (
        <>
          <label htmlFor="queue-message" className="text-base font-medium">
            Messaggio
          </label>
          <textarea
            id="queue-message"
            value={message}
            rows={4}
            maxLength={maxLength}
            spellCheck={false}
            autoComplete="off"
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
            className="border-input bg-background min-h-24 w-full rounded-md border p-3 text-base"
          />
        </>
      ) : null}
    </div>
  );
}
