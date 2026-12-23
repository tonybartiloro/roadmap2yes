import type { InviteContent, InviteEvent } from "@/domain/invites";
import { emailFailedText, type LatestSent } from "@/domain/invites/sent";
import type { ActionResult } from "@/features/decisions/types";
import type { EmailCard, EmailReply } from "../email/answer";
import type { Send } from "../email/client";
import type { ChangedPart } from "../email/seen";
import type { VideoFailure, VideoRunner } from "../files/runner";
import type { EmailJob } from "./email-plan";
import {
  ADDRESS_CHANGED,
  DROPPED,
  GIF_TROUBLE,
  limitText,
  NO_DATE,
  skipText,
  stopTrouble,
  textTrouble,
  wordsChanged,
  type Trouble,
} from "./email-words";
import { planPrepared, type PreparedInvite } from "./send-invite";

/**
 * "Manda a tutti" (FEAT-2026-026, T29, AC15): one address at a time, in the browser. No React and no network of its
 * own, so its rules are tested alone:
 *   * one animation and one request at a time; the next animation is made while an email leaves;
 *   * something wrong with one person goes on to the next, something wrong for everybody stops;
 *   * nothing is ever sent twice from here: after an answer that never came the ledger says what happened;
 *   * "Interrompi" never cuts a request that has left: an email nobody knows of would be left behind.
 */

export type RunOutcome =
  | Readonly<{ kind: "sent" }>
  /** `final`: that address refuses emails, so trying again is of no use until it is corrected. */
  | Readonly<{ kind: "failed"; text: string; final: boolean }>
  | Readonly<{ kind: "uncertain" }>
  /** It had left before this turn: from here, from another phone or from the partner. */
  | Readonly<{ kind: "already" }>
  /** One was leaving at that moment: nobody can say yet how it ends. */
  | Readonly<{ kind: "leaving" }>
  /** Nothing left, and the couple has something to look at. */
  | Readonly<{ kind: "skipped"; text: string }>;

export type RunState = Readonly<{
  phase: "running" | "ended";
  current: EmailJob | null;
  /** "Interrompi" was pressed: the one that is leaving comes to its end. */
  stopping: boolean;
  /** The page is hidden: nothing new leaves. */
  paused: boolean;
  /** By key of the job; who is not here is still to be sent. */
  done: ReadonlyMap<string, RunOutcome>;
  /** What stopped everybody; null = the end, or "Interrompi". */
  trouble: Trouble | null;
  /** It stopped because the words are not the ones that were on screen: the new ones are to be seen first. */
  newWords: Readonly<{ event: InviteEvent; part: ChangedPart }> | null;
}>;

type Prepared = Pick<PreparedInvite, "drawn" | "chat">;
export type RunDeps = Readonly<{
  prepare(linkId: string): Promise<ActionResult<Prepared>>;
  gifs: Pick<VideoRunner, "open" | "ahead" | "cancel" | "state" | "subscribe">;
  /** The mark of the words and the address on screen when it started. */
  seen(job: EmailJob): string;
  send(card: Send, after: string | null): Promise<EmailReply>;
  /** The last sends, read again; null = it could not be read. */
  ledger(): Promise<LatestSent | null>;
  /** Undefined with the page in view, or a promise for when it is back. */
  hold(): Promise<void> | undefined;
  now(): Date;
}>;

export type EmailRun = Readonly<{
  state(): RunState;
  subscribe(listener: () => void): () => void;
  stop(): void;
  /** Resolves at the end, whatever it is. */
  over: Promise<void>;
}>;

export type DrawnCard = Readonly<{ card: EmailCard; content: InviteContent }>;
export type CardTrouble =
  /** This person only. */
  | Readonly<{ ok: false; skip: string }>
  /** The words of this event lack a datum: the other event goes on (BR5). */
  | Readonly<{ ok: false; event: InviteEvent; trouble: Trouble }>
  /** Everybody. */
  | Readonly<{ ok: false; stop: Trouble }>;
export type CardResult = Readonly<{ ok: true; drawn: DrawnCard }> | CardTrouble;

/** The card of one person from what `invite_prepare` said: the animation is drawn ONLY from here (ADR-0013). */
export function drawnCard(prepared: Prepared, guestId: string, linkId: string): CardResult {
  const { wedding, party } = prepared.drawn;
  if (!wedding && !party) return { ok: false, stop: stopTrouble({ kind: "stop", why: "no_couple" }) };
  const part = [wedding, party].find((card) => card?.people.some((p) => p.id === guestId));
  if (!part?.hash) return { ok: false, skip: skipText("changed") };
  const only = { wedding: part.event === "wedding" ? part : null, party: part.event === "party" ? part : null };
  const { plan, phraseMissing: missing } = planPrepared({ drawn: only, chat: prepared.chat });
  if (plan.kind === "plain") return { ok: false, stop: stopTrouble({ kind: "stop", why: "no_couple" }) };
  if (!plan.content.dateKnown) return { ok: false, stop: NO_DATE };
  if (missing.length > 0) {
    const trouble = textTrouble({ event: part.event, field: "phrase", missing, invalid: null });
    return { ok: false, event: part.event, trouble };
  }
  return {
    ok: true,
    drawn: { card: { linkId, event: part.event, guestId, hash: part.hash }, content: plan.content },
  };
}

/** `prepare` failed: a link that is gone is about these people, the rest is about everybody. */
export function prepareTrouble(failure: { code: string; message: string }): CardTrouble {
  if (failure.code.startsWith("link_") || failure.code === "stale") return { ok: false, skip: skipText("link") };
  if (failure.code === "session" || failure.code === "forbidden") {
    return { ok: false, stop: stopTrouble({ kind: "stop", why: failure.code }) };
  }
  return { ok: false, stop: { text: failure.message } };
}

const failedFor = (reason: string | null): RunOutcome => ({
  kind: "failed",
  text: emailFailedText(reason),
  final: reason === "address",
});

/** What the ledger says of an email whose answer never came; null = nothing is there. */
export function lostOutcome(
  ids: readonly string[],
  before: LatestSent,
  now: LatestSent,
): Readonly<{ sendId: string; outcome: RunOutcome }> | null {
  for (const id of ids) {
    const sendId = now.emails?.byGuest[id];
    if (sendId === undefined || sendId === before.emails?.byGuest[id]) continue;
    const email = now.emails?.copies.find((copy) => copy.id === sendId)?.email;
    const outcome: RunOutcome =
      email?.status === "sent"
        ? { kind: "sent" }
        : email?.status === "failed"
          ? failedFor(email.reason)
          : { kind: "uncertain" };
    return { sendId, outcome };
  }
  return null;
}

export function startEmailRun(jobs: readonly EmailJob[], latest: LatestSent, deps: RunDeps): EmailRun {
  const listeners = new Set<() => void>();
  const { gifs } = deps;
  let state: RunState = {
    phase: "running",
    current: jobs[0] ?? null,
    stopping: false,
    paused: false,
    done: new Map(),
    trouble: null,
    newWords: null,
  };
  let known = latest;
  /** Events whose words cannot leave: asked once, then nobody of theirs is tried. */
  const wordless = new Map<InviteEvent, string>();
  /** The card of the next one, asked for while this one is at work. */
  let coming: { key: string; card: Promise<CardResult> } | null = null;
  let askStop: () => void = () => {};
  const stopAsked = new Promise<void>((resolve) => {
    askStop = resolve;
  });

  const set = (patch: Partial<RunState>) => {
    state = { ...state, ...patch };
    for (const listener of [...listeners]) listener();
  };
  const settle = (job: EmailJob, outcome: RunOutcome) => {
    set({ done: new Map(state.done).set(job.key, outcome) });
    return true;
  };
  const halt = (trouble: Trouble) => {
    set({ trouble });
    return false;
  };

  async function cardOf(job: EmailJob): Promise<CardResult> {
    // the links were read after they were created: these people are not together any more
    if (job.linkId === null) return { ok: false, skip: skipText("changed") };
    try {
      const result = await deps.prepare(job.linkId);
      return result.ok ? drawnCard(result.data, job.guestId, job.linkId) : prepareTrouble(result);
    } catch {
      return { ok: false, stop: DROPPED };
    }
  }

  function prepareNext(next: EmailJob) {
    const card = cardOf(next);
    coming = { key: next.key, card };
    void card.then((ready) => {
      if (ready.ok && !state.stopping && state.phase === "running") gifs.ahead(ready.drawn.content);
    });
  }

  /** The animation, why there is none, or null after "Interrompi". */
  function gifOf(content: InviteContent): Promise<File | VideoFailure | null> {
    gifs.open(content);
    return new Promise((resolve) => {
      let off: () => void = () => {};
      const look = () => {
        const now = gifs.state();
        if (now.phase === "preparing") return;
        off();
        resolve(now.phase === "ready" ? now.file : now.phase === "failed" ? now.reason : null);
      };
      off = gifs.subscribe(look);
      look();
    });
  }

  const withoutWords = (job: EmailJob, event: InviteEvent, { text }: Trouble) => {
    wordless.set(event, text);
    return settle(job, { kind: "skipped", text });
  };

  /** One person, to the end. True = go on with the next. */
  async function sendTo(job: EmailJob, next: EmailJob | undefined): Promise<boolean> {
    const words = wordless.get(job.event);
    if (words !== undefined) return settle(job, { kind: "skipped", text: words });
    const early = coming?.key === job.key ? await coming.card : null;
    coming = null;
    let result = early?.ok ? early : await cardOf(job);
    // twice at most: the data changed while the animation was being made, so it is made again, once (AC14)
    for (let again = false; ; again = true) {
      if (state.stopping) return false;
      if (!result.ok) {
        if ("stop" in result) return halt(result.stop);
        if ("event" in result) return withoutWords(job, result.event, result.trouble);
        return settle(job, { kind: "skipped", text: result.skip });
      }
      const { card, content } = result.drawn;
      const making = gifOf(content);
      if (next && !again) prepareNext(next);
      const gif = await making;
      if (gif === null || state.stopping) return false;
      if (typeof gif === "string") {
        const text = GIF_TROUBLE[gif];
        // this phone cannot make any: the next one would end the same way
        return gif === "unsupported" || gif === "too-slow" ? halt({ text }) : settle(job, { kind: "skipped", text });
      }
      const hidden = deps.hold();
      if (hidden) {
        set({ paused: true });
        await Promise.race([hidden, stopAsked]);
        set({ paused: false });
        if (state.stopping) return false;
      }
      const reply = await deps.send({ ...card, seen: deps.seen(job), gif }, job.after);
      if (reply.kind === "skip" && reply.why === "changed" && "what" in reply && reply.what) {
        // words are the same for everybody, so everybody waits; an address is hers alone
        if (reply.what === "address") return settle(job, { kind: "skipped", text: ADDRESS_CHANGED });
        set({ newWords: { event: card.event, part: reply.what } });
        return halt(wordsChanged(reply.what));
      }
      if (reply.kind === "skip" && reply.why === "changed" && !again) {
        result = await cardOf(job);
        continue;
      }
      return take(job, reply);
    }
  }

  async function take(job: EmailJob, reply: EmailReply): Promise<boolean> {
    switch (reply.kind) {
      case "sent":
      case "uncertain":
        return settle(job, { kind: reply.kind });
      case "failed":
        return settle(job, failedFor(reply.reason));
      case "skip":
        if (reply.why === "busy") return settle(job, { kind: "leaving" });
        if (reply.why === "already") return settle(job, { kind: "already" });
        if (reply.why === "uncertain") return settle(job, { kind: "uncertain" });
        return settle(job, { kind: "skipped", text: skipText(reply.why) });
      case "stop":
        if (reply.why === "text") return withoutWords(job, reply.event, stopTrouble(reply));
        return halt(
          reply.why === "limit"
            ? { text: limitText({ ...reply, left: jobs.length - state.done.size, now: deps.now() }) }
            : stopTrouble(reply),
        );
      case "lost": {
        const read = await deps.ledger();
        if (!read) return halt(DROPPED);
        const found = lostOutcome(job.ids, known, read);
        known = read;
        // nothing there: it stays among those who are left, and the database refuses a double anyway
        return found ? settle(job, found.outcome) : true;
      }
    }
  }

  async function work() {
    // a turn later: whoever started it is listening by then
    await Promise.resolve();
    for (const [i, job] of jobs.entries()) {
      if (state.stopping) return;
      set({ current: job });
      if (!(await sendTo(job, jobs[i + 1]))) return;
    }
  }

  const over = work()
    .catch(() => void halt({ text: GIF_TROUBLE.error }))
    .then(() => {
      gifs.cancel();
      set({ phase: "ended", current: null, paused: false });
    });

  return {
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    stop() {
      if (state.phase === "ended" || state.stopping) return;
      set({ stopping: true });
      askStop();
      // an animation half made is of no use; a request that has left goes on to its answer
      gifs.cancel();
    },
    over,
  };
}
