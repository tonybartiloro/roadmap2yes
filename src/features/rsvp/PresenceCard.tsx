"use client";

import { Check, Clock, X } from "lucide-react";
import { plural } from "@/components/format";
import { Button } from "@/components/ui/button";
import type { RsvpPresenceFilter } from "@/domain/guests";
import type { PresenceCounts } from "./summary";

const TOGGLES = [
  { key: "yes", word: "Sì", Icon: Check },
  { key: "no", word: "No", Icon: X },
  { key: "pending", word: "In attesa", Icon: Clock },
] as const;

/**
 * "Presenze" card (R-07 AC1-AC3): Sì / No / In attesa over the whole list (D3), each number a
 * single-choice filter (`aria-pressed`); a zero is plain text. `onSendLinks` is given only to
 * who can write: without it the empty state has no button.
 */
export function PresenceCard({
  counts,
  hasLinks,
  presence,
  onPresenceChange,
  onSendLinks,
}: {
  counts: PresenceCounts;
  /** At least one link exists (not revoked). */
  hasLinks: boolean;
  presence: RsvpPresenceFilter | null;
  onPresenceChange: (next: RsvpPresenceFilter | null) => void;
  onSendLinks?: () => void;
}) {
  const detail = [
    plural(counts.yesAdults, "adulto", "adulti"),
    plural(counts.yesChildren, "bambino", "bambini"),
    plural(counts.yesInfants, "neonato", "neonati"),
    plural(counts.seats, "posto", "posti"),
  ];
  return (
    <section
      aria-label="Presenze"
      className="border-border bg-card flex flex-col gap-2 rounded-lg border p-3"
      data-testid="presence-card"
    >
      <h2 className="text-base font-semibold">Presenze</h2>
      <div className="grid grid-cols-3 gap-2">
        {TOGGLES.map(({ key, word, Icon }) => {
          const n = counts[key];
          const inner = (
            <>
              <span className="flex flex-col items-center justify-center text-base">
                <Icon aria-hidden className="size-4 shrink-0" />
                {word}
              </span>
              {/* real space between word and number: visible text reads "No 5" (WCAG 2.5.3) */}{" "}
              <span className="text-xl font-semibold">{n}</span>
            </>
          );
          if (n === 0) {
            return (
              <div
                key={key}
                data-testid={`presence-${key}`}
                className="border-border text-muted-foreground flex min-h-14 flex-col items-center justify-center rounded-md border border-dashed px-1 text-center"
              >
                {inner}
              </div>
            );
          }
          const active = presence === key;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              aria-label={`${word} ${n}, mostra solo loro`}
              data-testid={`presence-${key}`}
              onClick={() => onPresenceChange(active ? null : key)}
              className={`focus-visible:ring-ring flex min-h-14 flex-col items-center justify-center rounded-md border px-1 text-center focus-visible:ring-2 focus-visible:outline-none ${
                active
                  ? "border-primary bg-primary text-primary-foreground border-2"
                  : "border-border bg-background"
              }`}
            >
              {inner}
            </button>
          );
        })}
      </div>
      {counts.yes === 0 ? (
        <p className="text-muted-foreground text-base">Ancora nessun sì</p>
      ) : (
        <p className="text-muted-foreground flex flex-wrap gap-x-1 text-base">
          {detail.map((part, i) => (
            <span key={part} className="whitespace-nowrap">
              {part}
              {i < detail.length - 1 ? " ·" : ""}
            </span>
          ))}
        </p>
      )}
      {hasLinks ? null : (
        <div className="flex flex-col items-start gap-2">
          <p className="text-base">Non hai ancora mandato nessun link</p>
          {onSendLinks ? (
            <Button type="button" variant="outline" onClick={onSendLinks}>
              Invia i link
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}
