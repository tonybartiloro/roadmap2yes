"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { COPY } from "./copy";
import type { EmailService } from "./EmailOffer";
import { EMAIL_OFF, EMAIL_UNKNOWN } from "./email-words";
import { SendMenu, type SendChoice } from "./SendMenu";
import type { InviteCounts, Missing } from "./summary";

const NUMBER = "font-heading text-[34px] leading-9 font-semibold lining-nums";
const FIGURE = "flex flex-col items-start text-sm leading-5 whitespace-nowrap md:flex-row md:items-baseline md:gap-2 md:text-base md:leading-6";
const ACTION = "text-primary ml-auto inline-flex min-h-11 items-center font-semibold md:whitespace-nowrap";

function Figure({ n, label, hidden }: { n: number; label: string; hidden?: boolean }) {
  return (
    <span className={FIGURE} aria-hidden={hidden || undefined}>
      <b className={NUMBER}>{n}</b>
      {label}
    </span>
  );
}

/**
 * Mandati, da mandare, da rimandare. A screen reader hears one sentence; the big numbers are for the eyes, and
 * "da rimandare" is also the way to those people.
 */
function Figures({ counts, onShowResend }: { counts: InviteCounts; onShowResend: (() => void) | undefined }) {
  const resend = counts.resend > 0;
  return (
    <>
      <p className="sr-only" data-testid="invite-counts">
        Mandati {counts.sent} · Da mandare {counts.toSend}
        {resend ? ` · Da rimandare ${counts.resend}` : ""}
      </p>
      <div
        className={cn(
          "flex md:flex-1 md:justify-start md:gap-6 min-[73.75rem]:flex-none min-[73.75rem]:gap-8",
          resend ? "justify-between gap-2" : "gap-8",
        )}
      >
        <Figure n={counts.sent} label={counts.sent === 1 ? "mandato" : "mandati"} hidden />
        <Figure n={counts.toSend} label="da mandare" hidden />
        {!resend ? null : onShowResend ? (
          <button
            type="button"
            aria-label={`${counts.resend} da rimandare, vedi chi sono`}
            onClick={onShowResend}
            className={cn(FIGURE, "text-gold-text focus-visible:ring-ring -my-1 cursor-pointer rounded-md py-1 focus-visible:ring-2 focus-visible:outline-none")}
          >
            <b className={NUMBER}>{counts.resend}</b>
            <span className="font-semibold underline underline-offset-4">da rimandare</span>
          </button>
        ) : (
          <span className="text-gold-text" aria-hidden>
            <Figure n={counts.resend} label="da rimandare" />
          </span>
        )}
      </div>
    </>
  );
}

/** One line on light gold, with what there is to do about it beside it. */
function Notice({ testId, text, children }: { testId: string; text: string; children?: ReactNode }) {
  return (
    <div
      role="note"
      data-testid={testId}
      className="bg-gold-soft text-foreground flex min-h-11 flex-wrap items-center gap-x-3 rounded-[14px] px-3 text-sm leading-5 md:px-4 md:text-base md:leading-6"
    >
      <p className="min-w-0 flex-1 basis-48 py-2">{text}</p>
      {children}
    </div>
  );
}

/**
 * Riepilogo (FEAT-2026-030, AC3): where things stand, the one button that sends, and under it a notice for each thing
 * that is in the way, only when it is.
 */
export function SummaryCard({
  counts,
  missing,
  onShowResend,
  choices,
  changed,
  onShowSaveTheDate,
  service,
  linksExpired,
}: {
  counts: InviteCounts | null;
  missing: readonly Missing[];
  onShowResend?: (() => void) | undefined;
  choices: readonly SendChoice[];
  /** The save the date sent that says something not true any more, one line each. */
  changed: readonly string[];
  onShowSaveTheDate: () => void;
  /** Null = no email for this page or this person. */
  service: EmailService | null;
  linksExpired: boolean;
}) {
  const email = service === "off" ? EMAIL_OFF : service === "unknown" ? EMAIL_UNKNOWN : null;
  return (
    <section aria-labelledby="inv-summary" className="flex flex-col gap-2 md:gap-3">
      <h2 id="inv-summary" className="sr-only">
        Riepilogo
      </h2>
      <div className="bg-card shadow-card flex min-w-0 flex-col gap-2 rounded-xl p-4 md:grid md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-x-6 md:gap-y-1 md:px-6 min-[73.75rem]:flex min-[73.75rem]:flex-row min-[73.75rem]:gap-x-8">
        {counts ? <Figures counts={counts} onShowResend={onShowResend} /> : null}
        <p
          className={cn(
            "text-muted-foreground text-sm leading-5 md:col-start-1 min-[73.75rem]:min-w-0 min-[73.75rem]:flex-1",
            counts && "border-border min-[73.75rem]:border-l min-[73.75rem]:pl-8",
          )}
        >
          {COPY.opensWhenSent}
        </p>
        <SendMenu choices={choices} className="md:col-start-2 md:row-span-2 md:row-start-1 min-[73.75rem]:ml-auto" />
      </div>
      {missing.map((item) => (
        <Notice key={item.key} testId={`missing-${item.key}`} text={item.text}>
          <Link href={item.href} className={ACTION}>
            {item.link}
          </Link>
        </Notice>
      ))}
      {changed.map((line) => (
        <Notice key={line} testId="inv-std-changed" text={line}>
          <button type="button" className={cn(ACTION, "cursor-pointer")} onClick={onShowSaveTheDate}>
            Vai al save the date
          </button>
        </Notice>
      ))}
      {email ? (
        <Notice testId="inv-email-off" text={email.text}>
          {email.fix ? (
            <Link href={email.fix.href} className={ACTION}>
              {email.fix.label}
            </Link>
          ) : null}
        </Notice>
      ) : null}
      {linksExpired ? (
        <Notice testId="inv-links-expired" text="I link sono scaduti: sposta la data per riattivarli.">
          <Link href="/scelte/date" className={ACTION}>
            Vai a Data e location
          </Link>
        </Notice>
      ) : null}
    </section>
  );
}
