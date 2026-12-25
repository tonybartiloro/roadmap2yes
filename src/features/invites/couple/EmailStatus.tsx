"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { readAgain } from "@/components/lost-write";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { joinNames } from "@/domain/invites";
import { emailFailedText, type LatestSent } from "@/domain/invites/sent";
import { NativeSelect } from "@/features/decisions/form-bits";
import { PLACE_NOT_CHOSEN } from "@/features/rsvp/invite-send";
import { formatSharedDay } from "@/features/rsvp/view";
import { PanelContent } from "@/features/timeline/PanelContent";
import { useFocusReturn } from "@/lib/hooks/use-focus-return";
import type { EmailReply } from "../email/answer";
import { resendInviteEmail, sendInviteEmail } from "../email/client";
import type { createGifRunner } from "../files/runner";
import { emailBoardAction } from "./email-actions";
import { MissingAddress } from "./EmailOffer";
import { emailStatusText, type EmailJob, type WithoutAddress } from "./email-plan";
import { EmailPreviewBox, TroubleText } from "./EmailPreviewBox";
import { lostOutcome } from "./email-run";
import { changedText, KEEP_OPEN, limitText, NOBODY_CHOSEN, skipText, stopTrouble, TWICE, WAIT_TO_CLOSE, type Trouble } from "./email-words";
import { LongNamesNotice } from "./LongNamesNotice";
import { hasLongNames } from "./send-invite";
import { useEmailDraft } from "./use-email-draft";
import { useLeaveGuard } from "./use-leave-guard";

/** Who an email is for: the address may change under the screen, the person must not (REV4-11). */
type Who = Pick<EmailJob, "event" | "guestId">;
const isFor = (job: EmailJob, who: Who | null): boolean =>
  who !== null && job.event === who.event && job.ids.includes(who.guestId);

type Result = Readonly<{
  who: Who;
  /** Said politely, or as an alert. */
  ok: boolean;
  trouble: Trouble;
  /** The email "Manda di nuovo" would repeat: from now on it asks first. */
  seen?: string;
}>;

/** The answer in words; `lost` has its own way. */
function resultOf(job: EmailJob, reply: Exclude<EmailReply, { kind: "lost" }>, now: Date): Result {
  const say = (text: string, more: Partial<Result> = {}): Result => ({ who: job, ok: false, trouble: { text }, ...more });
  switch (reply.kind) {
    case "sent":
      return say(`Inviata il ${formatSharedDay(now.toISOString())}`, { ok: true, seen: reply.sendId });
    case "uncertain":
      return say("Non sappiamo se è partita. Chiedi se è arrivata prima di mandarla di nuovo.", { seen: reply.sendId });
    case "failed":
      return say(`Non partita: ${emailFailedText(reply.reason)}.`);
    case "skip":
      switch (reply.why) {
        case "busy":
          return say(`Un'altra email per ${job.names} sta già partendo. Aspetta che finisca.`);
        case "already":
          return say(`Questa email è già partita il ${formatSharedDay(reply.sentAt)}.`, { seen: reply.sendId });
        case "uncertain":
          return say("Non sappiamo se quella di prima è partita.", { seen: reply.sendId });
        case "changed":
          return say(changedText("what" in reply ? reply.what : undefined));
        default:
          return say(`${skipText(reply.why)}.`);
      }
    case "stop":
      return reply.why === "limit"
        ? say(limitText({ ...reply, left: 0, now }))
        : { who: job, ok: false, trouble: stopTrouble(reply) };
  }
}

export type EmailSheetProps = {
  firstNames: readonly string[];
  /** The addresses of the recipient (`recipientEmails`), read again after every send. */
  jobs: readonly EmailJob[];
  without: readonly WithoutAddress[];
  /** The one to start from: the person whose sheet it was opened from. */
  guestId?: string | undefined;
  latest: LatestSent;
  placeKnown: boolean;
  onSplitGroup?: (() => void) | undefined;
  onOpenGuest: (guestId: string) => void;
  onOpenChange: (open: boolean) => void;
  returnLabels: readonly string[];
  /** Tests only. */
  createRunner?: typeof createGifRunner;
};

const DONE = new Set<EmailJob["state"]>(["sent", "chat", "leaving", "invalid"]);

/**
 * "Manda per email" to one recipient (AC13, AC16): one address at a time, the exact email with its animation, one tap.
 * Only an email that may have arrived already asks first ("Manda di nuovo"). Nothing is sent again by itself.
 */
export function EmailSheet({
  firstNames,
  jobs,
  without,
  guestId,
  latest,
  placeKnown,
  onSplitGroup,
  onOpenGuest,
  onOpenChange,
  returnLabels,
  createRunner,
}: EmailSheetProps) {
  const router = useRouter();
  const title = useRef<HTMLHeadingElement | null>(null);
  const returnFocus = useFocusReturn(true, returnLabels);
  const [chosen, setChosen] = useState<Who | null>(() => {
    const asked = jobs.find((j) => guestId !== undefined && j.ids.includes(guestId));
    if (asked && guestId !== undefined) return { event: asked.event, guestId };
    return jobs.find((j) => !DONE.has(j.state)) ?? jobs[0] ?? null;
  });
  // nobody else in the place of who was chosen: an email goes to the person on screen, or to nobody
  const job = jobs.find((j) => isFor(j, chosen)) ?? null;
  const { draft, again } = useEmailDraft(job && job.state !== "invalid" ? job : null, createRunner);
  const [accepted, setAccepted] = useState<Who | null>(null);
  const [sending, setSending] = useState(false);
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<Result | null>(null);
  const wentBack = useLeaveGuard(sending);
  const [wantsOut, setWantsOut] = useState(false);
  const [checking, check] = useTransition();
  const result = answer && job && isFor(job, answer.who) ? answer : null;
  const seen = result?.seen ?? (job && (job.state === "sent" || job.state === "uncertain") ? job.after : null);
  const ready = draft.phase === "ready" ? draft : null;
  const waiting = ready !== null && hasLongNames(ready.names) && !(job && isFor(job, accepted));
  const failed = !result?.ok && (job?.state === "failed" || job?.state === "refused");
  const off = !ready || sending || waiting || ready.mail.to === null || (job?.state === "leaving" && !result);

  /** The answer never came: the ledger knows, and nothing is sent again meanwhile. */
  async function lookUp(mine: EmailJob): Promise<Result> {
    const board = await emailBoardAction().catch(() => null);
    const say = (text: string): Result => ({ who: mine, ok: false, trouble: { text } });
    // trying again is safe: the database refuses a second one it has not been told about
    if (!board?.ok) return say("La connessione è caduta: non so se è partita. Quando torna, riprova: se è partita te lo dico.");
    const found = lostOutcome(mine.ids, latest, board.data.latest);
    if (!found) return say("La connessione è caduta e l'email non risulta partita. Riprova.");
    const { sendId, outcome } = found;
    if (outcome.kind === "sent") return resultOf(mine, { kind: "sent", sendId, used: 0, cap: 0 }, new Date());
    if (outcome.kind === "failed") return say(`Non partita: ${outcome.text}.`);
    return resultOf(mine, { kind: "uncertain", sendId }, new Date());
  }

  async function send(repeat: string | null) {
    if (!job || !ready || sending) return;
    setAsking(false);
    setAnswer(null);
    setWantsOut(false);
    setSending(true);
    const card = { ...ready.card, seen: ready.mail.seen, gif: ready.gif };
    const reply = await (repeat ? resendInviteEmail(card, repeat) : sendInviteEmail(card, job.after));
    const next = reply.kind === "lost" ? await lookUp(job) : resultOf(job, reply, new Date());
    setSending(false);
    setAnswer(next);
    if (reply.kind === "skip" && reply.why === "changed") again();
    if (reply.kind === "lost") readAgain(() => router.refresh());
    else router.refresh();
  }

  /** Not away while it leaves: the answer would be lost. */
  const openGuest = (id: string) => (sending ? setWantsOut(true) : onOpenGuest(id));
  const label = seen !== null ? "Manda di nuovo" : failed ? "Riprova" : "Manda per email";
  return (
    <Sheet open onOpenChange={(open) => (sending ? setWantsOut(true) : onOpenChange(open))}>
      <PanelContent
        aria-describedby="send-email-names"
        data-testid="send-email"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          title.current?.focus();
        }}
        onCloseAutoFocus={returnFocus}
      >
        <SheetHeader>
          <SheetTitle ref={title} tabIndex={-1} className="outline-none">
            Manda per email
          </SheetTitle>
          <SheetDescription id="send-email-names">{joinNames([...firstNames])}</SheetDescription>
        </SheetHeader>

        {!job && jobs.length > 0 ? (
          <p role="alert" className="bg-muted rounded-md p-3 text-base">
            {NOBODY_CHOSEN}
          </p>
        ) : null}
        {jobs.length > (job ? 1 : 0) ? (
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor="send-email-to">A chi</Label>
            <NativeSelect
              id="send-email-to"
              value={job?.key ?? ""}
              disabled={sending}
              onChange={(event) => {
                setChosen(jobs.find((j) => j.key === event.target.value) ?? null);
                setAnswer(null);
              }}
            >
              {job ? null : <option value="">Scegli</option>}
              {jobs.map((j) => (
                <option key={j.key} value={j.key}>
                  {`${j.names}${j.event === "party" ? " (party)" : ""}, ${j.to}`}
                </option>
              ))}
            </NativeSelect>
            <p className="text-muted-foreground text-sm">Ogni indirizzo riceve la sua email.</p>
          </div>
        ) : null}

        {job ? (
          <>
            <p className="text-base [overflow-wrap:anywhere]" data-testid="email-to">
              <span className="font-medium">{job.names}</span>
              {` · ${job.to}`}
            </p>
            {result ? null : (
              <p className="text-base" data-testid="email-status">
                {emailStatusText(job)}
              </p>
            )}
            {job.state === "leaving" && !result ? (
              // it ends by itself, or after 2 minutes nobody knows: either way the page has to ask
              <Button type="button" variant="outline" className="min-h-11 self-start" disabled={checking}
                onClick={() => check(() => router.refresh())}
              >
                {checking ? "Un attimo…" : "Controlla"}
              </Button>
            ) : null}
            {job.state === "invalid" || job.state === "refused" ? (
              <Button type="button" variant="outline" className="min-h-11 self-start" onClick={() => openGuest(job.guestId)}>
                {`Apri la scheda di ${job.names}`}
              </Button>
            ) : null}
            {placeKnown || job.state === "invalid" ? null : (
              <p role="note" className="bg-muted rounded-md p-3 text-base">
                {PLACE_NOT_CHOSEN}
              </p>
            )}
            {job.state === "invalid" ? null : (
              <>
                <EmailPreviewBox draft={draft} names={job.names} to={job.to} onAgain={again} />
                {waiting ? (
                  <LongNamesNotice count={ready.names} onSplit={onSplitGroup} onSendAnyway={() => setAccepted(job)} />
                ) : null}
                {/* above the button: that is where the eyes are after the tap */}
                <div role="status" className="empty:hidden">
                  {result?.ok ? <p className="bg-muted rounded-md p-3 text-base">{result.trouble.text}</p> : null}
                </div>
                {result && !result.ok ? <TroubleText trouble={result.trouble} /> : null}
                {draft.phase === "blocked" ? null : (
                  <Button
                    type="button"
                    variant={result?.ok || job.state === "sent" ? "outline" : "default"}
                    className="min-h-12"
                    disabled={off}
                    onClick={() => (seen !== null ? setAsking(true) : void send(null))}
                  >
                    {sending ? "Un attimo…" : label}
                  </Button>
                )}
              </>
            )}
            {sending ? <p className="text-muted-foreground text-sm">{KEEP_OPEN}</p> : null}
            {sending && (wantsOut || wentBack) ? (
              <p role="alert" className="text-base">
                {WAIT_TO_CLOSE}
              </p>
            ) : null}
          </>
        ) : null}
        <MissingAddress without={without} onOpenGuest={openGuest} />

        <AlertDialog open={asking && job !== null && draft.phase !== "blocked"} onOpenChange={setAsking}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Mandare di nuovo?</AlertDialogTitle>
              <AlertDialogDescription>{TWICE}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>No</AlertDialogCancel>
              <Button type="button" className="min-h-11" disabled={off} onClick={() => void send(seen)}>
                {off ? "Un attimo…" : "Manda di nuovo"}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PanelContent>
    </Sheet>
  );
}
