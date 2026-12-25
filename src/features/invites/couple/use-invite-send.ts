"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { readAgain } from "@/components/lost-write";
import type { ActionResult } from "@/features/decisions/types";
import { markSharedAction, unmarkSharedAction } from "@/features/rsvp/actions";
import { SHARE_ERROR } from "@/features/rsvp/constants";
import { MARK_UNSURE, type SharedWhole } from "@/features/rsvp/invite-send";
import type { SendMark } from "../files/share";
import {
  lastSentAction,
  markSentAction,
  openInviteAction,
  unmarkSentAction,
} from "../send-actions";
import {
  ask,
  isChanged,
  isFinal,
  refusedText,
  STILL_OPEN,
  type Drawn,
  type LastSent,
  type Reply,
  type SentMessage,
} from "./send-invite";

/**
 * The mark of one send in chat and its undo (BR16, ADR-0013), for the sheets and for the queue. `begin` is called in
 * the tap: the request leaves there, the outcome of the share decides. What counts is always ONE write, known by its
 * id: a lost answer is looked for before asking again, and one that turns up later as a second is taken back.
 */

/** What "Condiviso il …" is about, and what its "Annulla" takes back. */
export type Sent =
  | Readonly<{ kind: "copy"; id: string; at: string }>
  /** No copy: without the couple's names (BR4), or on a database that has no archive yet. */
  | Readonly<{ kind: "plain"; previous: SharedWhole; at: string }>;

export type SendProblem = Readonly<{ text: string; retry: (() => void) | null }>;
export type SendWhat = Readonly<{
  channel: "video" | "message";
  drawn: Drawn;
  archived: SentMessage["archived"];
}>;

/** A mark that was written. */
type Written = Readonly<{ id: string; sent: Sent }>;

const NOT_RESTORED =
  "Non sono riuscito a rimettere le cose come prima: il link potrebbe già aprire l'invito.";
const UNDO_ERROR = "Non sono riuscito ad annullare. Riprova.";
const OPEN_ERROR =
  "Non sono riuscito ad aprire l'invito sul link: per ora apre ancora la pagina di prima. Quando tocchi L'ho mandato ci riprovo.";

const copyOf = (id: string, at: string): Written => ({ id, sent: { kind: "copy", id, at } });

export function useInviteSend({
  linkId,
  onChanged,
}: {
  linkId: string;
  /** The invitation is not the one on screen any more: read it and draw it again. */
  onChanged: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);
  const [problem, setProblem] = useState<SendProblem | null>(null);
  /** Something was sent from here and not taken back (an answer in doubt counts). */
  const [sentHere, setSentHere] = useState(false);
  /** After an undo that left no send: the link was open before it, and is still (SEC3-6). */
  const [stillOpen, setStillOpen] = useState(false);
  const alive = useRef(false);
  const running = useRef(false);
  /** Goes up at everything the couple does: a cancellation that comes late counts only if it did not move. */
  const turns = useRef(0);
  /** Sends that counted, and who waits for the open one to end: for a plain share completed late (REV4-16). */
  const counted = useRef(0);
  const waiting = useRef<(() => void)[]>([]);
  const opens = useRef(false);
  /** Every copy already seen on this link: one that is not here and is mine is the lost one. */
  const known = useRef(new Set<string>());
  /** "Scarica il video": the mark that opened the link, waiting for "L'ho mandato". */
  const opened = useRef<Promise<string | null> | null>(null);
  /** What was in that file and in the text copied with it: "L'ho mandato" archives this, not the card of now. */
  const saved = useRef<SendWhat | null>(null);
  /** The last request of a send or of its undo got no answer (REV-1). */
  const unanswered = useRef(false);

  async function tracked<T>(
    call: () => Promise<ActionResult<T>>,
    onLate?: (data: T) => void,
  ): Promise<Reply<T>> {
    const reply = await ask(call, onLate);
    unanswered.current = reply.kind === "lost";
    return reply;
  }

  /** The page is read again; after no answer only once the app answers, or typed text is lost. */
  function reread() {
    if (unanswered.current) readAgain(() => router.refresh());
    else router.refresh();
  }

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  function tell(text: string, retry: (() => void) | null = null) {
    if (alive.current) setProblem({ text, retry });
    else toast.error(text); // the sheet was closed meanwhile: it must not be lost
  }
  function start(): boolean {
    if (running.current) return false;
    running.current = true;
    turns.current++;
    unanswered.current = false;
    setBusy(true);
    setProblem(null);
    setStillOpen(false);
    return true;
  }
  function stop() {
    running.current = false;
    setBusy(false);
    reread();
    for (const go of waiting.current.splice(0)) go();
  }

  /** After every read of the invitation. */
  function sync({ last, opens: open }: { last: LastSent | null; opens: boolean }) {
    opens.current = open;
    if (last) known.current.add(last.id);
    setSent(last?.current ? { kind: "copy", id: last.id, at: last.sentAt } : null);
  }

  /** `true` = this mark is not there any more. */
  async function takeBack({ id, sent: what }: Written): Promise<boolean> {
    if (what.kind === "plain") {
      const { previous } = what;
      const reply = await tracked(() => unmarkSharedAction({ linkId, previous }));
      if (reply.kind !== "ok") return false;
      if (previous.invite_mark) opens.current = Boolean(previous.invite_at);
      return true;
    }
    known.current.add(id);
    const reply = await tracked(() => unmarkSentAction({ sentId: id }));
    if (reply.kind !== "ok") return false;
    opens.current = reply.data.opens;
    return true;
  }

  /** After taking one back: an older send may be in force again, with its own "Annulla". */
  async function showLast(gone: Sent) {
    setSentHere(false);
    setSent(null);
    let left: LastSent | null = null;
    if (gone.kind === "copy") {
      const look = await tracked(() => lastSentAction({ linkId }));
      if (look.kind === "ok") {
        sync(look.data);
        left = look.data.last;
      }
    } else if (!gone.previous.invite_mark) return; // it never had to do with the invitation
    if (!opens.current || left?.current) return;
    if (alive.current) setStillOpen(true);
    else toast(STILL_OPEN);
  }

  /** `find`: the lost write, if it is there (null = this database cannot tell). */
  function run(
    write: () => Promise<ActionResult<Written>>,
    find: (() => Promise<Reply<Written | null>>) | null,
    onKept: () => void = () => {},
  ): SendMark | null {
    if (!start()) return null;
    const turn = turns.current;
    const openedBefore = opens.current;
    let cancelled = false;
    /** The write this send counts as. */
    let mine = null as Written | null;
    const keep = (data: Written) => {
      if (data.sent.kind === "copy") known.current.add(data.id);
      if (mine?.id === data.id) return;
      if (mine) {
        void takeBack(data).then(reread);
        return;
      }
      mine = data;
      counted.current++;
      opens.current = true;
      onKept();
      setProblem(null);
      setSentHere(true);
      setSent(data.sent);
    };
    const undoLate = (data: Written) =>
      void takeBack(data).then((done) => {
        if (done) setProblem(null);
        reread();
      });
    const late = (data: Written) => (cancelled ? undoLate(data) : keep(data));
    const request = () => tracked(write, late);
    const first = request();

    /** Once more, unless the lost one turns out to be there. */
    const again = async (before: Reply<Written>): Promise<Reply<Written>> => {
      if (before.kind === "lost" && find) {
        const look = await find();
        if (look.kind !== "ok") return before;
        if (look.data) return { kind: "ok", data: look.data };
      }
      return request();
    };
    const settle = (reply: Reply<Written>) => {
      // a late answer may have been counted while this one was on its way
      if (reply.kind === "ok") keep(reply.data);
      else if (!mine) {
        const retry = () => {
          if (!start()) return;
          void again(reply).then((next) => {
            settle(next);
            stop();
          });
        };
        if (reply.kind === "lost") {
          setSentHere(true);
          tell(MARK_UNSURE, retry);
        } else {
          tell(refusedText(reply.code, openedBefore), isFinal(reply.code) ? null : retry);
          if (isChanged(reply.code)) onChanged();
        }
      }
    };

    return {
      async done() {
        let reply = await first;
        // `mine`: the answer came after the wait, with the share still open
        if (
          !mine &&
          (reply.kind === "lost" || (reply.kind === "refused" && !isFinal(reply.code)))
        ) {
          reply = await again(reply);
        }
        settle(reply);
        stop();
      },
      async cancel() {
        cancelled = true;
        const reply = await first;
        const shown = mine;
        const written = reply.kind === "ok" ? reply.data : shown;
        if (written) {
          if (!(await takeBack(written))) {
            // it is still there: shown, with its "Annulla"
            keep(written);
            tell(NOT_RESTORED);
          } else if (shown) await showLast(shown.sent);
        } else if (reply.kind === "lost") tell(NOT_RESTORED);
        else if (reply.kind === "refused" && isChanged(reply.code)) {
          tell(refusedText(reply.code, openedBefore));
          onChanged();
        }
        stop();
      },
      async cancelLate() {
        const written = mine;
        const untouched = () => turns.current === turn && !running.current;
        if (written?.sent.kind !== "copy" || !untouched()) return;
        // the partner may have sent it since: then it stays as it is
        const look = await ask(() => lastSentAction({ linkId }));
        if (look.kind !== "ok" || look.data.last?.id !== written.id) return;
        if (!untouched() || !start()) return;
        if (await takeBack(written)) await showLast(written.sent);
        else tell(NOT_RESTORED);
        stop();
      },
    };
  }

  /** The invitation: the mark, "Condiviso" and the copy of `what`, written together. */
  function begin(what: SendWhat, openedMark: string | null = null): SendMark | null {
    const payload = {
      linkId,
      channel: what.channel,
      drawn: what.drawn,
      ...what.archived,
      ...(openedMark ? { opened: openedMark } : {}),
    };
    return run(
      async () => {
        const result = await markSentAction(payload);
        return result.ok
          ? { ok: true, data: copyOf(result.data.sentId, result.data.sentAt) }
          : result;
      },
      async () => {
        const look = await tracked(() => lastSentAction({ linkId }));
        if (look.kind !== "ok") return look;
        const { last } = look.data;
        const lost = last?.mine && !known.current.has(last.id);
        return { kind: "ok", data: lost ? copyOf(last.id, last.sentAt) : null };
      },
      () => {
        if (!openedMark) return;
        opened.current = null;
        saved.current = null;
      },
    );
  }

  /** The invitation on a database without the archive (release 2): the mark and "Condiviso", no copy (REV3-5). */
  function beginUnarchived(): SendMark | null {
    return run(async () => {
      const result = await markSharedAction({ linkId, invite: true });
      if (!result.ok) return result;
      const { previous } = result.data;
      const at = new Date().toISOString();
      return {
        ok: true,
        data: { id: previous.invite_mark ?? at, sent: { kind: "plain", previous, at } },
      };
    }, null);
  }

  /** No name of the couple: today's send, "Condiviso" only once it has left. */
  function beginPlain(): SendMark | null {
    if (!start()) return null;
    const before = counted.current;
    const done = async () => {
      const reply = await tracked(
        () => markSharedAction({ linkId }),
        () => router.refresh(),
      );
      if (reply.kind === "ok") {
        counted.current++;
        setSentHere(true);
        setSent({ kind: "plain", previous: reply.data.previous, at: new Date().toISOString() });
      } else tell(SHARE_ERROR);
      stop();
    };
    return {
      done,
      async cancel() {
        stop();
      },
      release() {
        stop();
        return async () => {
          // one that is open now decides first: if it leaves, this one is already said
          while (running.current) await new Promise<void>((go) => waiting.current.push(go));
          if (counted.current !== before || !start()) return false;
          await done();
          return true;
        };
      },
    };
  }

  /**
   * In the tap of "Scarica il video", before the file is saved: from now the link opens the invitation. `what` is what
   * the file and the copied text say: `confirm` archives it whatever is on screen by then.
   */
  function open(what?: SendWhat): void {
    touch();
    if (what) saved.current = what;
    if (opened.current) return;
    setProblem(null);
    const mine = ask(
      () => openInviteAction({ linkId }),
      ({ mark }) => {
        // after the wait: "L'ho mandato" still takes this mark as its own
        opens.current = true;
        opened.current ??= Promise.resolve(mark);
        setProblem(null);
        router.refresh();
      },
    ).then((reply) => {
      if (reply.kind === "ok") {
        opens.current = true;
        return reply.data.mark;
      }
      if (opened.current === mine) opened.current = null; // the next tap tries again
      if (reply.kind === "lost") tell(MARK_UNSURE);
      else if (isFinal(reply.code)) {
        tell(refusedText(reply.code, opens.current));
        if (isChanged(reply.code)) onChanged();
      } else if (!opens.current) tell(OPEN_ERROR);
      return null;
    });
    opened.current = mine;
  }

  /**
   * "L'ho mandato": the only thing that writes "Condiviso" where files cannot be shared. It archives what `open` was
   * given; `now` only for a caller that gave nothing.
   */
  async function confirm(now?: SendWhat): Promise<void> {
    const what = saved.current ?? now;
    if (running.current || !what) return;
    setBusy(true);
    const mark = await opened.current;
    await begin(what, mark ?? null)?.done();
  }

  /** `false`: the send is still there. */
  async function undo(): Promise<boolean> {
    if (!sent || !start()) return false;
    // `saved` stays: a video downloaded before this send may still be sent, and "L'ho mandato" needs it (REV3-12)
    const gone = await takeBack({ id: sent.kind === "copy" ? sent.id : "", sent });
    if (gone) await showLast(sent);
    else tell(UNDO_ERROR);
    stop();
    return gone;
  }

  /**
   * The couple did something that says the message left (copied it again): a late cancellation is ignored. `archived`:
   * the text just copied, which after a download is the one that goes with the file.
   */
  function touch(archived?: SentMessage["archived"]): void {
    turns.current++;
    if (archived && saved.current) saved.current = { ...saved.current, archived };
  }

  return {
    busy,
    sent,
    sentHere,
    problem,
    stillOpen,
    sync,
    begin,
    beginUnarchived,
    beginPlain,
    open,
    confirm,
    undo,
    touch,
  };
}
