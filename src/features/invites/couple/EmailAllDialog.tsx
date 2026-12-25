"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { plural } from "@/components/format";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { InviteEvent } from "@/domain/invites";
import { readAgain } from "@/components/lost-write";
import type { Recipient } from "@/features/rsvp/view";
import { useFocusReturn } from "@/lib/hooks/use-focus-return";
import { changedPart, seenMark, type ChangedPart } from "../email/seen";
import type { createGifRunner } from "../files/runner";
import { emailBoardAction, type EmailBoard } from "./email-actions";
import { linksOfNow, withLinks } from "./email-links";
import {
  emailPlan,
  neverEmailed,
  OUT_LABEL,
  OUT_REASONS,
  type EmailContext,
  type EmailJob,
  type EmailPlan,
  type OutReason,
} from "./email-plan";
import { EmailPreviewBox, TroubleText } from "./EmailPreviewBox";
import { NameGroup, RunProgress, RunSummary, useEmailRun, type DoneJob } from "./EmailRunner";
import type { RunOutcome, RunState } from "./email-run";
import {
  DROPPED,
  EMAIL_OFF,
  EMAIL_UNKNOWN,
  laterText,
  limitText,
  openFirst,
  SEE_BLOCKED,
  SEE_FIRST,
  withoutThem,
  wordsChanged,
  type Trouble,
} from "./email-words";
import { hasLongNames } from "./send-invite";
import { useEmailDraft, type EmailDraft } from "./use-email-draft";

const TRIAL = "Prima del primo invio a tutti, usate Manda una prova.";
const EXPIRED: Trouble = { text: "I link sono scaduti: sposta la data per riattivarli." };

type PageContext = Omit<EmailContext, "latest">;
/** `before`: the links the page had when it asked. */
type Board = EmailBoard & Readonly<{ readAt: Date; before: ReadonlySet<string> }>;

async function readBoard(
  page: PageContext,
): Promise<{ ok: true; board: Board } | { ok: false; trouble: Trouble }> {
  const before = new Set(page.snapshot.links.map((l) => l.id));
  const result = await emailBoardAction().catch(() => ({
    ok: false as const,
    message: DROPPED.text,
  }));
  return result.ok
    ? { ok: true, board: { ...result.data, readAt: new Date(), before } }
    : { ok: false, trouble: { text: result.message } };
}

/** The plan of now: what the page knows of the people, the ledger and the links as the board has just read them. */
const planOf = (
  recipients: readonly Recipient[],
  context: PageContext,
  { latest, links, facts, before }: Board,
): EmailPlan =>
  emailPlan(recipients, {
    ...context,
    latest,
    data: facts,
    snapshot: { ...context.snapshot, links: linksOfNow(context.snapshot.links, links, before) },
  });

/** Why somebody chosen before is not to be sent now, about one person. */
const NOW: Partial<Record<OutReason, string>> = {
  no_address: "Non ha più un indirizzo",
  invalid: "L'indirizzo è da correggere",
  text: "Il testo è da completare",
  declined: "Ha risposto No",
  link: "Il link non funziona più",
};
/** Somebody still to do before, and not any more: the ledger, or what changed, says why. */
function outcomeNow({ out, words }: EmailPlan, { key, recipient, event }: EmailJob): RunOutcome {
  const whole = `${recipient.kind}:${recipient.id}`;
  // the reasons about a whole invitation, or a whole card, have its key
  const reason = [key, `${whole}:${event}`, whole].flatMap(
    (k) => out.find((o) => o.key === k)?.reason ?? [],
  )[0];
  if (reason === "sent" || reason === "chat") return { kind: "already" };
  if (reason === "leaving" || reason === "uncertain") return { kind: reason };
  const missing = reason === "text" ? words[event] : null;
  if (missing) return { kind: "skipped", text: missing.text };
  return {
    kind: "skipped",
    text: (reason && NOW[reason]) ?? "Nel frattempo sono cambiati l'indirizzo o il gruppo",
  };
}

/** What the couple has of an email: its place, why there is none, or the email. */
type View = "waiting" | "blocked" | "wordless" | "ready";
const viewOf = (draft: EmailDraft): View =>
  draft.phase === "ready"
    ? "ready"
    : draft.phase === "blocked"
      ? draft.wordless
        ? "wordless"
        : "blocked"
      : "waiting";

/** One address: in or out, and its exact email on request. */
function PersonRow({
  job,
  checked,
  onChecked,
  open,
  onOpen,
  onView,
  locked,
  createRunner,
}: {
  job: EmailJob;
  checked: boolean;
  onChecked: (on: boolean) => void;
  open: boolean;
  onOpen: (open: boolean) => void;
  /** What is on screen of its email. */
  onView: ((event: InviteEvent, view: View) => void) | undefined;
  locked: boolean;
  createRunner: typeof createGifRunner | undefined;
}) {
  const id = useId();
  const { draft, again } = useEmailDraft(open ? job : null, createRunner);
  const view = open ? viewOf(draft) : null;
  const tell = useRef(onView);
  useEffect(() => {
    tell.current = onView;
  });
  useEffect(() => {
    if (view) tell.current?.(job.event, view);
  }, [view, job.event]);
  const label = open ? "Chiudi anteprima" : "Anteprima email";
  return (
    <li className="border-border flex min-w-0 flex-col gap-2 border-b py-2 last:border-b-0">
      <label className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 text-base">
        <Checkbox
          checked={checked}
          disabled={locked}
          onCheckedChange={(next) => onChecked(next === true)}
        />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          {`${job.names}${job.event === "party" ? " (party)" : ""} · ${job.to}`}
          {job.why ? <span className="text-muted-foreground block text-sm">{job.why}</span> : null}
        </span>
      </label>
      <Button
        type="button"
        variant="outline"
        className="min-h-11 self-start"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`${label} per ${job.names}`}
        onClick={() => onOpen(!open)}
      >
        {label}
      </Button>
      <div id={id} hidden={!open}>
        {open ? (
          <EmailPreviewBox draft={draft} names={job.names} to={job.to} onAgain={again} />
        ) : null}
      </div>
    </li>
  );
}

/** Who gets it: each one in or out, with the exact email on request. */
function People({
  jobs,
  open,
  onOpen,
  labels,
  removed,
  onRemoved,
  preview,
  onPreview,
  onView,
  locked = false,
  createRunner,
}: {
  jobs: readonly EmailJob[];
  open: boolean;
  onOpen: (open: boolean) => void;
  /** Of the button, closed and open. */
  labels: readonly [string, string];
  removed: ReadonlySet<string>;
  onRemoved: (next: ReadonlySet<string>) => void;
  /** Key of the one whose email is shown. */
  preview: string | null;
  onPreview: (key: string | null) => void;
  onView?: (event: InviteEvent, view: View) => void;
  /** It is starting with who was ticked: too late to change. */
  locked?: boolean;
  createRunner: typeof createGifRunner | undefined;
}) {
  if (jobs.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Button
        type="button"
        variant="outline"
        className="min-h-11 self-start"
        aria-expanded={open}
        onClick={() => {
          onOpen(!open);
          onPreview(null);
        }}
      >
        {labels[open ? 1 : 0]}
      </Button>
      {open ? (
        <ul className="flex min-w-0 flex-col">
          {jobs.map((job) => (
            <PersonRow
              key={job.key}
              job={job}
              checked={!isOut(job, removed)}
              onChecked={(on) => {
                const next = new Set(removed);
                for (const id of peopleOf(job)) {
                  if (on) next.delete(id);
                  else next.add(id);
                }
                onRemoved(next);
              }}
              open={preview === job.key}
              onOpen={(shown) => onPreview(shown ? job.key : null)}
              onView={onView}
              locked={locked}
              createRunner={createRunner}
            />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Taken off by person and card, never by address: an address can change under the list (REV4-12). */
const peopleOf = (job: EmailJob): string[] => job.ids.map((id) => `${job.event}:${id}`);
const isOut = (job: EmailJob, removed: ReadonlySet<string>): boolean =>
  peopleOf(job).some((id) => removed.has(id));

type Marks = Readonly<Record<InviteEvent, string>>;
type NewWords = NonNullable<RunState["newWords"]>;
/** The words of the emails of each event, as marks to compare. */
function marksOf({ texts, responsesUntil }: EmailBoard["facts"]): Marks {
  const mark = (event: InviteEvent) =>
    seenMark(
      { subject: texts[event].subject.value, email: texts[event].email.value, responsesUntil },
      null,
    );
  return { wedding: mark("wedding"), party: mark("party") };
}
/** The first event of these jobs whose words are not the ones that were on screen. One at a time: each is shown. */
function changedWords(jobs: readonly EmailJob[], shown: Marks, now: Marks): NewWords | null {
  for (const { event } of jobs) {
    const part = changedPart(shown[event], now[event]);
    if (part) return { event, part };
  }
  return null;
}

/** Once on screen it stays seen; that the words lack a datum is undone only by the email itself. */
const nextView = (old: View, view: View): View =>
  old === "ready" || (old === "wordless" && view !== "ready") ? old : view;

/** Words to be seen before anything else leaves. */
type News = Readonly<{
  event: InviteEvent;
  trouble: Trouble;
  /** Asked by "Riprova chi non è partito", not by "Riprendi". */
  retry: boolean;
  /** The new email: `ready` = it has been on screen; `wordless` = there is none to see, and none can leave. */
  view: View;
  /** Another number = shown from the start. */
  turn: number;
}>;

export type EmailAllDialogProps = {
  recipients: readonly Recipient[];
  /** What the page knows; the ledger is read again here, before anything is decided. */
  context: PageContext;
  onOpenChange: (open: boolean) => void;
  returnLabels: readonly string[];
  /** Tests only. */
  createRunner?: typeof createGifRunner;
};

/**
 * "Manda a tutti" (design 3.4; AC13, AC15): who gets it and who does not, then one at a time, then what became of it.
 * "Riprendi" always starts from the ledger: after "Interrompi", after a reload, from the other partner's phone.
 */
export function EmailAllDialog({
  recipients,
  context,
  onOpenChange,
  returnLabels,
  createRunner,
}: EmailAllDialogProps) {
  const router = useRouter();
  const returnFocus = useFocusReturn(true, returnLabels);
  const title = useRef<HTMLHeadingElement | null>(null);
  const [turn, setTurn] = useState(0);
  const [board, setBoard] = useState<Board | null>(null);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [also, setAlso] = useState<{ outdated: boolean; chat: boolean }>({
    outdated: false,
    chat: false,
  });
  const [listed, setListed] = useState(false);
  /** Undefined = nobody touched it: with new words the first email opens by itself. */
  const [preview, setPreview] = useState<string | null | undefined>(undefined);
  /** The words the couple has had on screen, by event. */
  const [shown, setShown] = useState<Marks | null>(null);
  const [news, setNews] = useState<News | null>(null);
  /** Every event whose new email has not been on screen yet, whatever became news after it (REV4-17). */
  const [unseen, setUnseen] = useState<ReadonlyMap<InviteEvent, ChangedPart>>(new Map());
  const [starting, setStarting] = useState(false);
  const [reading, setReading] = useState(false);
  const [wantsOut, setWantsOut] = useState(false);
  /** Everybody chosen at the start, and what became of them in the turns before "Riprendi". */
  const [chosen, setChosen] = useState<readonly EmailJob[]>([]);
  const [before, setBefore] = useState<readonly DoneJob[]>([]);
  const { state: run, start, stop } = useEmailRun(createRunner);

  const page = useRef(context);
  useEffect(() => {
    page.current = context;
  });
  useEffect(() => {
    let live = true;
    void readBoard(page.current).then((result) => {
      if (!live) return;
      setReading(false);
      if (result.ok) setBoard(result.board);
      setTrouble(result.ok ? null : result.trouble);
    });
    return () => {
      live = false;
    };
  }, [turn]);

  const plan = useMemo(
    () => (board ? planOf(recipients, context, board) : null),
    [board, recipients, context],
  );
  const phase = run === null ? "confirm" : run.phase;
  useEffect(() => {
    title.current?.focus();
  }, [phase]);

  const offered = plan
    ? [...plan.jobs, ...(also.outdated ? plan.outdated : []), ...(also.chat ? plan.chat : [])]
    : [];
  const going = offered.filter((job) => !isOut(job, removed));
  const free = board ? Math.max(0, board.cap - board.used) : 0;
  const today = Math.min(going.length, free);
  const groups = new Set(going.map((j) => `${j.recipient.kind}:${j.recipient.id}`)).size;
  const longNames = [
    ...new Map(
      going
        .filter((j) => hasLongNames(j.onCard))
        .map((j) => [`${j.recipient.kind}:${j.recipient.id}:${j.event}`, j]),
    ),
  ];
  const service =
    board?.service === "off" ? EMAIL_OFF : board?.service === "unknown" ? EMAIL_UNKNOWN : null;

  function launch(
    jobs: readonly EmailJob[],
    from: EmailBoard,
    all: readonly EmailJob[],
    settled: readonly DoneJob[],
  ) {
    setChosen(all);
    setBefore(settled);
    const { texts, responsesUntil } = from.facts;
    const seen = ({ event, to }: EmailJob) =>
      seenMark(
        { subject: texts[event].subject.value, email: texts[event].email.value, responsesUntil },
        to,
      );
    setNews(null);
    setListed(false);
    setPreview(undefined);
    setWantsOut(false);
    start(jobs, from.latest, seen, (end) => {
      // the connection dropped: reading at once would lose the report of who got the email (REV-44)
      if (end.trouble === DROPPED) readAgain(() => router.refresh());
      else router.refresh();
      const { newWords } = end;
      if (!newWords) return;
      tellNews(newWords, false);
      // what is shown from here on is what "Riprendi" sends; not read = asked again there
      setStarting(true);
      void readBoard(page.current).then((now) => {
        setStarting(false);
        if (now.ok) markShown(newWords.event, marksOf(now.board.facts));
      });
    });
  }

  /** The list opens on the email that changed; nothing leaves before it is on screen. */
  function tellNews({ event, part }: NewWords, retry: boolean) {
    setListed(true);
    setPreview(undefined);
    setUnseen((old) => new Map(old).set(event, part));
    setNews((old) => ({
      event,
      trouble: wordsChanged(part, retry),
      retry,
      view: "waiting",
      turn: (old?.turn ?? 0) + 1,
    }));
  }
  /** Only the event that is being shown: new words of the other one are still to be seen. */
  const markShown = (event: InviteEvent, now: Marks) =>
    setShown((old) => (old ? { ...old, [event]: now[event] } : old));

  async function begin() {
    if (!board) return;
    setStarting(true);
    setTrouble(null);
    const linked = await withLinks(going);
    setStarting(false);
    if (!linked.ok) return setTrouble(linked.trouble);
    setShown(marksOf(board.facts));
    setUnseen(new Map());
    launch(linked.jobs, board, linked.jobs, []);
  }

  /** From the ledger of now: who got it meanwhile, from here or from the partner, is out. */
  async function resume(wanted: readonly EmailJob[], retry = false) {
    setStarting(true);
    setTrouble(null);
    const fresh = await readBoard(context);
    const now = fresh.ok ? planOf(recipients, context, fresh.board) : null;
    if (!fresh.ok || !now || now.expired) {
      setStarting(false);
      return setTrouble(fresh.ok ? EXPIRED : fresh.trouble);
    }
    const marks = marksOf(fresh.board.facts);
    const changed = shown && changedWords(wanted, shown, marks);
    if (changed) {
      setStarting(false);
      markShown(changed.event, marks);
      return tellNews(changed, retry);
    }
    const keys = new Set(wanted.map((j) => j.key));
    // changed before and never on screen; words that still lack a datum are left out by the plan
    const owed = [...unseen].find(
      ([event]) => !now.words[event] && wanted.some((j) => j.event === event),
    );
    if (owed) {
      setStarting(false);
      return tellNews({ event: owed[0], part: owed[1] }, retry);
    }
    const settled = done.filter((d) => !keys.has(d.job.key));
    const linked = await withLinks(
      [...now.jobs, ...now.outdated, ...now.chat].filter((j) => keys.has(j.key)),
    );
    setStarting(false);
    if (!linked.ok) return setTrouble(linked.trouble);
    const still = new Set(linked.jobs.map((j) => j.key));
    const gone = wanted
      .filter((j) => !still.has(j.key))
      .map((job): DoneJob => ({ job, outcome: outcomeNow(now, job) }));
    // who was taken off after the stop is not left behind: it was a choice
    const all = chosen.filter((j) => keys.has(j.key) || settled.some((d) => d.job.key === j.key));
    launch(linked.jobs, fresh.board, all, [...settled, ...gone]);
  }

  const done: DoneJob[] = [
    ...before,
    ...chosen.flatMap((job) => {
      const outcome = run?.done.get(job.key);
      return outcome ? [{ job, outcome }] : [];
    }),
  ];
  const doneKeys = new Set(done.map((d) => d.job.key));
  const left = chosen.filter((job) => !doneKeys.has(job.key));
  const ticked = (job: EmailJob) => !isOut(job, removed);
  const canRetry = ({ outcome }: DoneJob) => outcome.kind === "failed" && !outcome.final;
  const again = done.filter(canRetry).map((d) => d.job);
  const retry = left.length === 0;
  /** Who is still to go, or to try again: the list, the email shown and the button speak of the same people. */
  const still = retry ? again : left;
  const next = still.filter(ticked);
  const pending = news !== null && (news.view === "waiting" || news.view === "blocked");
  const toSee = pending && next.some((job) => job.event === news.event);
  const opened =
    news &&
    (still.find((j) => j.event === news.event && ticked(j)) ??
      still.find((j) => j.event === news.event));
  const previewed = preview === undefined ? (opened?.key ?? null) : preview;
  const coming = listed && still.some((j) => j.key === previewed && j.event === news?.event);
  const said = news?.trouble ?? run?.trouble ?? null;
  const heading =
    phase === "running"
      ? "Mando le email"
      : phase === "confirm"
        ? "Mandare le email?"
        : left.length > 0
          ? "Mi sono fermato"
          : news
            ? "Non ho ancora riprovato"
            : "Fatto";
  const locked = phase === "running" || starting;

  return (
    <AlertDialog open onOpenChange={(open) => (locked ? setWantsOut(true) : onOpenChange(open))}>
      <AlertDialogContent
        data-testid="email-all"
        className="p-4 sm:p-6"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          title.current?.focus();
        }}
        onCloseAutoFocus={returnFocus}
      >
        <AlertDialogHeader>
          <AlertDialogTitle ref={title} tabIndex={-1} className="outline-none">
            {heading}
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="text-foreground text-base">
              {phase === "running" ? (
                "Una alla volta, ognuna con il suo invito."
              ) : phase === "ended" ? (
                left.length > 0 ? (
                  `Fermo a ${done.length} di ${chosen.length}.`
                ) : news ? (
                  "Prima c'è un'email da guardare."
                ) : (
                  "Ho finito."
                )
              ) : !board ? (
                trouble ? (
                  "Non so ancora a chi mandarle."
                ) : (
                  "Guardo che cosa è già partito…"
                )
              ) : going.length === 0 ? (
                "Adesso non c'è nessuno a cui mandare l'invito per email."
              ) : (
                <>
                  {`${plural(groups, "gruppo", "gruppi")}, ${going.length} email.`}
                  {today === going.length
                    ? " Partono tutte oggi."
                    : free > 0
                      ? ` Oggi ne partono ${today}; ${laterText({ left: going.length - today, cap: board.cap, now: board.readAt })}.`
                      : ""}
                </>
              )}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>

        {phase === "running" && run ? (
          <RunProgress
            state={run}
            before={before.length}
            total={chosen.length}
            wantsOut={wantsOut}
            onStop={stop}
          />
        ) : null}

        {phase === "ended" && run ? (
          <>
            {said ? <TroubleText trouble={said} /> : null}
            <RunSummary done={done} />
            {starting || (retry && !news) ? null : (
              <People
                key={news?.turn}
                jobs={still}
                open={listed}
                onOpen={setListed}
                labels={
                  retry
                    ? ["Vedi chi non è partito", "Nascondi chi non è partito"]
                    : ["Vedi chi manca", "Nascondi chi manca"]
                }
                removed={removed}
                onRemoved={setRemoved}
                preview={previewed}
                onPreview={setPreview}
                onView={(event, view) => {
                  if (view === "ready")
                    setUnseen((old) => new Map([...old].filter(([other]) => other !== event)));
                  setNews((now) =>
                    now && now.event === event ? { ...now, view: nextView(now.view, view) } : now,
                  );
                }}
                createRunner={createRunner}
              />
            )}
            {toSee && !starting ? (
              <p className="text-base">
                {!coming
                  ? openFirst(opened?.names ?? "")
                  : news.view === "blocked"
                    ? SEE_BLOCKED
                    : SEE_FIRST}
              </p>
            ) : null}
            {news?.view === "wordless" && !starting && next.some((j) => j.event === news.event) ? (
              <p className="text-base">
                {withoutThem(
                  news.event,
                  next.some((j) => j.event !== news.event),
                  retry,
                )}
              </p>
            ) : null}
          </>
        ) : null}

        {phase === "confirm" && plan && board ? (
          <>
            {service ? <TroubleText role="note" trouble={service} /> : null}
            {plan.expired ? <TroubleText role="note" trouble={EXPIRED} /> : null}
            {plan.troubles.map((words) => (
              <TroubleText key={words.text} role="note" trouble={words} />
            ))}
            {free === 0 && !service && going.length > 0 ? (
              <TroubleText
                role="note"
                trouble={{
                  text: board.resumeAt
                    ? limitText({
                        ...board,
                        resumeAt: board.resumeAt,
                        left: going.length,
                        now: board.readAt,
                      })
                    : "Per oggi il limite è raggiunto.",
                }}
              />
            ) : null}
            {(["outdated", "chat"] as const).map((kind) =>
              plan[kind].length > 0 ? (
                <label
                  key={kind}
                  className="flex min-h-11 cursor-pointer items-center gap-3 text-base"
                >
                  <Checkbox
                    checked={also[kind]}
                    disabled={locked}
                    onCheckedChange={(next) =>
                      setAlso((now) => ({ ...now, [kind]: next === true }))
                    }
                  />
                  <span className="min-w-0">
                    {kind === "outdated"
                      ? `Anche a chi è da rimandare (${plan.outdated.length})`
                      : `Anche a chi ha già l'invito in chat (${plan.chat.length})`}
                  </span>
                </label>
              ) : null,
            )}
            <People
              jobs={offered}
              open={listed}
              onOpen={setListed}
              labels={["Vedi chi riceve", "Nascondi chi riceve"]}
              removed={removed}
              onRemoved={setRemoved}
              preview={preview ?? null}
              onPreview={setPreview}
              locked={locked}
              createRunner={createRunner}
            />
            <Excluded
              out={plan.out.filter(
                (o) =>
                  !(o.reason === "outdated" && also.outdated) &&
                  !(o.reason === "chat" && also.chat),
              )}
            />
            {longNames.length > 0 ? (
              <NameGroup
                label="Con più di 12 nomi: saranno piccoli"
                entries={longNames.map(([key, { recipient, event }]) => ({
                  key,
                  text: `${recipient.name}${event === "party" ? " (party)" : ""}`,
                }))}
              />
            ) : null}
            {context.data.place === null && going.length > 0 ? (
              <p className="text-base">
                Il luogo non è ancora scelto: l&apos;invito dirà Luogo da confermare.
              </p>
            ) : null}
            {neverEmailed(board.latest) && going.length > 0 ? (
              <p className="text-base">{TRIAL}</p>
            ) : null}
          </>
        ) : null}

        {trouble ? <TroubleText trouble={trouble} /> : null}

        {phase === "running" ? null : (
          <AlertDialogFooter className="flex-wrap">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={locked}
              onClick={() => onOpenChange(false)}
            >
              {phase === "confirm" && going.length > 0 ? "Non ora" : "Chiudi"}
            </Button>
            {phase === "confirm" && (board ? board.service === "unknown" : trouble) ? (
              <Button
                type="button"
                className="min-h-11"
                disabled={reading}
                onClick={() => {
                  setReading(true);
                  setTurn((n) => n + 1);
                }}
              >
                {reading ? "Un attimo…" : "Riprova"}
              </Button>
            ) : null}
            {phase === "confirm" && going.length > 0 && free > 0 && !service ? (
              <Button
                type="button"
                className="min-h-11"
                disabled={locked}
                onClick={() => void begin()}
              >
                {starting
                  ? "Un attimo…"
                  : going.length === 1
                    ? "Manda 1 email"
                    : `Manda ${going.length} email`}
              </Button>
            ) : null}
            {phase === "ended" && still.length > 0 && (next.length > 0 || !retry || news) ? (
              <Button
                type="button"
                variant={retry && !news ? "outline" : "default"}
                className="min-h-11"
                disabled={locked || toSee || next.length === 0}
                onClick={() => void resume(next, retry)}
              >
                {starting
                  ? "Un attimo…"
                  : retry
                    ? `Riprova chi non è partito (${next.length})`
                    : `Riprendi (${next.length === 1 ? "1 rimasto" : `${next.length} rimasti`})`}
              </Button>
            ) : null}
          </AlertDialogFooter>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** "Chi resta fuori", by reason, with the number and the names (AC13). */
function Excluded({
  out,
}: {
  out: readonly {
    reason: (typeof OUT_REASONS)[number];
    key: string;
    names: string;
    to: string | null;
  }[];
}) {
  const id = useId();
  if (out.length === 0) return null;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="text-base font-semibold">
        Chi resta fuori
      </h3>
      {OUT_REASONS.map((reason) => {
        const list = out.filter((o) => o.reason === reason);
        return list.length > 0 ? (
          <NameGroup
            key={reason}
            label={OUT_LABEL[reason]}
            entries={list.map((o) => ({
              key: `${reason}:${o.key}`,
              text: o.to ? `${o.names} · ${o.to}` : o.names,
            }))}
          />
        ) : null;
      })}
    </section>
  );
}
