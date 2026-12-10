"use client";

import { Check, ChevronRight, Clock, X } from "lucide-react";
import { formatDayMonth as shortDay, plural } from "@/components/format";
import { withArticle } from "./public/format";
import { Button } from "@/components/ui/button";
import type { RsvpPresenceFilter } from "@/domain/guests";
import type { PlainDate } from "@/lib/dates/plain-date";
import type { PresenceCounts } from "./summary";
import { effectiveDeadline, type RsvpSnapshot } from "./view";

const TOGGLES = [
  { key: "yes", word: "Sì", Icon: Check },
  { key: "no", word: "No", Icon: X },
  { key: "pending", word: "In attesa", Icon: Clock },
] as const;

/** The row as one string: also its `aria-label` (the focus returns to it by that label). */
export const deadlineRowLabel = (row: { text: string; action: string | null }): string =>
  row.action ? `${row.text} · ${row.action}` : row.text;

/**
 * Text of the deadline row (design §1.1): "Risposte aperte fino al 12 giu", "Le risposte si chiudono
 * stasera alle 23:59", "Risposte chiuse il 12 giu"; with no deadline "Nessuna scadenza delle
 * risposte" for who can set it, and no row at all for a read-only person. `null` = no row. The day
 * is the effective one (the links expiry when it comes first); "closed" is the database's word.
 */
export function deadlineRowText(
  snapshot: Pick<RsvpSnapshot, "responsesUntil" | "expiresOn" | "deadlineClosed">,
  today: PlainDate,
  canWrite: boolean,
): { text: string; action: string | null } | null {
  const effective = effectiveDeadline(snapshot);
  if (!effective)
    return canWrite ? { text: "Nessuna scadenza delle risposte", action: "Imposta" } : null;
  if (snapshot.deadlineClosed) {
    return { text: `Risposte chiuse ${withArticle(shortDay(effective.on))}`, action: null };
  }
  return {
    text:
      effective.on === today
        ? "Le risposte si chiudono stasera alle 23:59"
        : `Risposte aperte fino ${withArticle(shortDay(effective.on), "al")}`,
    action: null,
  };
}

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
  deadline,
  onDeadline,
  titleRef,
}: {
  counts: PresenceCounts;
  /** At least one link exists (not revoked). */
  hasLinks: boolean;
  presence: RsvpPresenceFilter | null;
  onPresenceChange: (next: RsvpPresenceFilter | null) => void;
  onSendLinks?: () => void;
  /** The deadline row (`deadlineRowText`); absent on an old schema or for nothing to say. */
  deadline?: { text: string; action: string | null } | null;
  /** Given only to who can write: the row becomes a button that opens "Scadenza delle risposte". */
  onDeadline?: () => void;
  /** The "Presenze" title takes the focus when the date notice goes away (`tabIndex=-1`). */
  titleRef?: React.Ref<HTMLHeadingElement>;
}) {
  const detail = [
    plural(counts.yesAdults, "adulto", "adulti"),
    plural(counts.yesChildren, "bambino", "bambini"),
    plural(counts.yesInfants, "neonato", "neonati"),
    // With party-only people the seats are not the yes: say so (design §5); with none, as today.
    counts.yesParty > 0 ? `Posti a tavola ${counts.seats}` : plural(counts.seats, "posto", "posti"),
  ];
  return (
    <section
      aria-label="Presenze"
      className="border-border bg-card flex flex-col gap-2 rounded-lg border p-3"
      data-testid="presence-card"
    >
      <h2 ref={titleRef} tabIndex={-1} className="text-base font-semibold outline-none">
        Presenze
      </h2>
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
      {counts.yesParty > 0 ? (
        <p className="text-base" data-testid="presence-party">
          Sì {counts.yes}, di cui {counts.yesParty} solo al party
        </p>
      ) : null}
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
      {deadline ? (
        onDeadline ? (
          <button
            type="button"
            aria-label={deadlineRowLabel(deadline)}
            onClick={onDeadline}
            className="text-primary focus-visible:ring-ring -mx-1 flex min-h-11 items-center justify-between gap-2 rounded-md px-1 text-left text-base focus-visible:ring-2 focus-visible:outline-none"
          >
            <span>{deadlineRowLabel(deadline)}</span>
            <ChevronRight aria-hidden className="size-5 shrink-0" />
          </button>
        ) : (
          <p className="text-muted-foreground text-base" data-testid="deadline-row">
            {deadline.text}
          </p>
        )
      ) : null}
    </section>
  );
}
