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
    pill: "text-primary md:bg-muted",
  },
  {
    key: "no",
    word: "no",
    tone: "no",
    dot: "bg-destructive",
    pill: "text-destructive md:bg-wine-soft",
  },
  {
    key: "pending",
    word: "in attesa",
    tone: "wait",
    dot: "bg-gold",
    pill: "text-gold-text md:bg-gold-soft",
  },
] as const;

/** A 44 px target around a pill 32 px high (the row takes the 6 px back above and below). */
const CHIP =
  "group inline-flex h-11 min-w-11 items-center justify-center focus-visible:outline-none max-md:justify-start";
const PILL =
  "inline-flex h-8 items-center gap-1.5 rounded-full border border-transparent text-sm font-semibold whitespace-nowrap max-md:-ml-px md:px-3";

/** The row as one string: also its `aria-label` (the focus returns to it by that label). */
export const deadlineRowLabel = (row: { text: string; action: string | null }): string =>
  row.action ? `${row.text} · ${row.action}` : row.text;

/**
 * Text of the deadline row (design §1.1): "Risposte aperte fino al 12 giu", "Le risposte si chiudono
 * stasera alle 23:59", "Risposte chiuse il 12 giu"; with no deadline "Nessuna scadenza delle
 * risposte" for who can set it, and no row at all for a read-only person. `null` = no row. The day
 * is the effective one (date + 30 when it comes first); "closed" is the database's word.
 */
export function deadlineRowText(
  snapshot: Pick<RsvpSnapshot, "responsesUntil" | "weddingDate" | "deadlineClosed">,
  today: PlainDate,
  canWrite: boolean,
): { text: string; action: string | null } | null {
  const effective = effectiveDeadline(snapshot);
  if (!effective && snapshot.deadlineClosed) {
    // no deadline chosen, yet closed: the 30 days after the wedding are over
    return { text: "Risposte chiuse 30 giorni dopo il matrimonio", action: null };
  }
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
  // each part after the first carries its "·" on the left; the one that starts a line has it cut off
  const [first, ...rest] = detail;
  return (
    <>
      {counts.yesParty > 0 ? (
        <p className="text-sm" data-testid="presence-party">
          Sì {counts.yes}, di cui {counts.yesParty} solo al party
        </p>
      ) : null}
      <p className="text-muted-foreground overflow-hidden text-sm">
        <span className="-ml-3 flex flex-wrap">
          <span className="pl-3 whitespace-nowrap">Sì: {first}</span>
          {rest.map((part) => (
            <span key={part} className="relative pl-3 whitespace-nowrap">
              <span className="absolute left-0 w-3 text-center"> · </span>
              {part}
            </span>
          ))}
        </span>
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
      className={`${DEADLINE_BUTTON} ${SUMMARY_LINK}`}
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
/** In the narrow summary column (from 1680 px) every link is a whole row, the arrow at the edge. */
export const SUMMARY_LINK = "min-[105rem]:w-full min-[105rem]:justify-between";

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
    <div className="-my-1.5 flex flex-wrap items-center gap-x-4 md:gap-x-2">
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
          // the same pill, neutral: nothing to filter
          return (
            <span key={key} data-testid={`presence-${key}`} className={CHIP}>
              <span className={`${PILL} text-muted-foreground md:border-border`}>{inner}</span>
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
            className={CHIP}
          >
            <span
              className={`${PILL} group-focus-visible:ring-ring group-focus-visible:ring-2 ${
                active ? "gel bg-primary text-primary-foreground px-3 forced-colors:border-4" : pill
              }`}
            >
              {inner}
            </span>
          </button>
        );
      })}
    </div>
  ) : null;
  const short = deadline ? shortDeadlineText(deadline.text) : null;
  return (
    <section
      aria-label={counts ? "Presenze" : "Riepilogo"}
      // less padding under the last row: its 44 px already leave room under the words
      className="bg-card shadow-card flex min-w-0 flex-col gap-2 rounded-[24px] px-4 pt-3.5 pb-1 max-md:gap-1.5 md:px-5 md:pt-[18px] md:pb-3"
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
              className="pt-1 [&>div:last-child]:mt-2 md:[&>div:last-child]:mt-3"
              segments={TOGGLES.map(({ key, word, tone }) => ({
                value: counts[key],
                tone,
                label: word,
              }))}
              legend={chips}
            />
            <div className="mt-3 hidden md:block">
              <YesDetail counts={counts} />
            </div>
          </div>
        ) : null}
      </div>
      {counts && !hasLinks ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="text-sm">Non hai ancora mandato nessun link</p>
          {onSendLinks ? (
            <Button type="button" variant="outline" onClick={onSendLinks}>
              Invia i link
            </Button>
          ) : null}
        </div>
      ) : null}
      <div className="border-border flex flex-wrap items-center gap-x-6 border-t max-md:justify-between md:gap-x-3 md:pt-1 md:max-lg:flex-col md:max-lg:items-start min-[80rem]:gap-x-6 min-[105rem]:flex-col min-[105rem]:items-stretch">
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
