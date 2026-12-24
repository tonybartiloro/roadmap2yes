"use client";

import { ChevronRight } from "lucide-react";
import { formatDayMonth as shortDay, plural } from "@/components/format";
import { withArticle } from "./public/format";
import { StackedBar } from "@/components/StackedBar";
import { Button } from "@/components/ui/button";
import type { RsvpPresenceFilter } from "@/domain/guests";
import type { PlainDate } from "@/lib/dates/plain-date";
import type { PresenceCounts } from "./summary";
import { effectiveDeadline, type RsvpSnapshot } from "./view";

const TOGGLES = [
  {
    key: "yes",
    word: "sì",
    tone: "yes",
    dot: "bg-success",
    pill: "text-primary md:bg-muted md:rounded-full md:px-3",
  },
  {
    key: "no",
    word: "no",
    tone: "no",
    dot: "bg-destructive",
    pill: "text-destructive md:bg-wine-soft md:rounded-full md:px-3",
  },
  {
    key: "pending",
    word: "in attesa",
    tone: "wait",
    dot: "bg-gold",
    pill: "text-gold-text md:bg-gold-soft md:rounded-full md:px-3",
  },
] as const;

/** A 44 px target; from 768 px a pill. */
const CHIP =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 text-sm font-semibold whitespace-nowrap";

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

/** "Risposte fino al 30 giu": the deadline in the few words of a phone. */
export const shortDeadlineText = (text: string): string =>
  text
    .replace("Risposte aperte fino ", "Risposte fino ")
    .replace("Nessuna scadenza delle risposte", "Nessuna scadenza");

/** "Sì: 19 adulti · 3 bambini · 1 neonato · 23 posti", and who of them comes only to the party. */
export function YesDetail({ counts }: { counts: PresenceCounts }) {
  const detail = [
    plural(counts.yesAdults, "adulto", "adulti"),
    plural(counts.yesChildren, "bambino", "bambini"),
    plural(counts.yesInfants, "neonato", "neonati"),
    // With party-only people the seats are not the yes: say so (design §5); with none, as today.
    counts.yesParty > 0 ? `Posti a tavola ${counts.seats}` : plural(counts.seats, "posto", "posti"),
  ];
  if (counts.yes === 0) return <p className="text-muted-foreground text-sm">Ancora nessun sì</p>;
  return (
    <>
      {counts.yesParty > 0 ? (
        <p className="text-sm" data-testid="presence-party">
          Sì {counts.yes}, di cui {counts.yesParty} solo al party
        </p>
      ) : null}
      <p className="text-muted-foreground flex flex-wrap gap-x-1 text-sm">
        <span>Sì:</span>
        {detail.map((part, i) => (
          <span key={part} className="whitespace-nowrap">
            {part}
            {i < detail.length - 1 ? " ·" : ""}
          </span>
        ))}
      </p>
    </>
  );
}

/** The deadline: a button for who can set it, else text. */
export function DeadlineRow({
  deadline,
  onDeadline,
}: {
  deadline: { text: string; action: string | null };
  onDeadline?: (() => void) | undefined;
}) {
  return onDeadline ? (
    <button
      type="button"
      aria-label={deadlineRowLabel(deadline)}
      onClick={onDeadline}
      className={DEADLINE_BUTTON}
    >
      <span>{deadlineRowLabel(deadline)}</span>
      <ChevronRight aria-hidden className="size-4 shrink-0" />
    </button>
  ) : (
    <p
      className="text-muted-foreground flex min-h-11 items-center text-sm"
      data-testid="deadline-row"
    >
      {deadline.text}
    </p>
  );
}
const DEADLINE_BUTTON =
  "text-primary focus-visible:ring-ring flex min-h-11 items-center gap-1 rounded-md text-left text-sm font-semibold focus-visible:ring-2 focus-visible:outline-none";

/**
 * The summary of Persone (design §3): the number (`lead`), the bar of the answers with three filters
 * under it, the yes in detail, the deadline and `extra` (Per lato, Riepilogo alimentare). On a phone
 * the detail and `extra` are in the "Presenze" sheet, opened by "Dettagli". Numbers are over the whole
 * list (D3), a zero is plain text. `onSendLinks` is given only to who can write. Without `counts`
 * (database without RSVP) only the number and `extra` are left.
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
  lead,
  action,
  extra,
  onDetails,
}: {
  counts: PresenceCounts | null;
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
  lead?: React.ReactNode;
  /** "Manda gli inviti": the top right corner from 768 px (the caller places it on a phone). */
  action?: boolean;
  extra?: React.ReactNode;
  onDetails?: () => void;
}) {
  const chips = counts ? (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 md:gap-x-2">
      {TOGGLES.map(({ key, word, dot, pill }) => {
        const n = counts[key];
        const active = presence === key;
        const inner = (
          <>
            <span
              aria-hidden
              className={`size-2 shrink-0 rounded-full ${active ? "bg-current" : dot}`}
            />
            {n} {word}
          </>
        );
        if (n === 0) {
          return (
            <span
              key={key}
              data-testid={`presence-${key}`}
              className={`${CHIP} text-muted-foreground`}
            >
              {inner}
            </span>
          );
        }
        return (
          <button
            key={key}
            type="button"
            aria-pressed={active}
            aria-label={`${n} ${word}, mostra solo loro`}
            data-testid={`presence-${key}`}
            onClick={() => onPresenceChange(active ? null : key)}
            className={`${CHIP} focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none ${
              active
                ? "bg-primary text-primary-foreground rounded-full px-3 forced-colors:border-4"
                : pill
            }`}
          >
            {inner}
          </button>
        );
      })}
    </div>
  ) : null;
  const short = deadline ? shortDeadlineText(deadline.text) : null;
  return (
    <section
      aria-label={counts ? "Presenze" : "Riepilogo"}
      className="bg-card shadow-card flex min-w-0 flex-col gap-2 rounded-[24px] p-4 md:px-[22px] md:py-[18px]"
      data-testid={counts ? "presence-card" : "people-card"}
    >
      <div
        className={`flex flex-col gap-x-4 gap-y-2 min-[22.5rem]:flex-row min-[22.5rem]:items-start md:gap-x-6 min-[105rem]:flex-col ${
          action ? "md:pr-[15rem] min-[105rem]:pr-0" : ""
        }`}
      >
        {lead}
        {counts ? (
          <div className="min-w-0 flex-1 self-stretch">
            <h2 ref={titleRef} tabIndex={-1} className="sr-only">
              Presenze
            </h2>
            <StackedBar
              className="pt-1 [&>div:last-child]:mt-1"
              segments={TOGGLES.map(({ key, word, tone }) => ({
                value: counts[key],
                tone,
                label: word,
              }))}
              legend={chips}
            />
            <div className="hidden md:block">
              <YesDetail counts={counts} />
            </div>
          </div>
        ) : null}
      </div>
      {counts && !hasLinks ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-sm">Non hai ancora mandato nessun link</p>
          {onSendLinks ? (
            <Button type="button" variant="outline" onClick={onSendLinks}>
              Invia i link
            </Button>
          ) : null}
        </div>
      ) : null}
      <div className="border-border flex flex-wrap items-center gap-x-6 border-t pt-1 max-md:justify-between">
        {deadline ? (
          <>
            <div className="max-md:hidden">
              <DeadlineRow deadline={deadline} onDeadline={onDeadline} />
            </div>
            <p className="text-muted-foreground text-sm md:hidden">{short}</p>
          </>
        ) : null}
        {extra}
        {onDetails ? (
          <button
            type="button"
            onClick={onDetails}
            className={`${DEADLINE_BUTTON} ml-auto md:hidden`}
          >
            Dettagli
          </button>
        ) : null}
      </div>
    </section>
  );
}
