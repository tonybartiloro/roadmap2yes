"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { createGifRunner } from "../files/runner";
import { copyInTap, downloadVideo, SHARE_STILL_OPEN, shareVideo, type SendMark } from "../files/share";
import { prepareTestAction } from "../test/actions";
import { makeTestGif, sendTestEmail } from "../test/client";
import type { PreparedTest, TestScreen } from "../test/contract";
import {
  COPIED_NOTE,
  downloadedNote,
  failedNote,
  LIMIT_WAIT_MS,
  refusedNote,
  sentNote,
  sharedNote,
  SHARE_NOT_OPEN,
  UNSURE_EMAIL,
  UNSURE_SHARE,
  type Note,
  type PrepareFailure,
} from "../test/copy";
import { GIF_TROUBLE } from "./email-words";
import type { SentTest } from "./use-invites-draft";

/**
 * What happens in "Manda una prova": the preparation of what is on screen, and what each button does. NOTHING here
 * saves or marks anything: the one write is the counter of the test emails, on the server.
 */

/** A share of a test leaves no mark: there is nothing to confirm and nothing to take back. */
export const NO_MARK: SendMark = { done: async () => {}, cancel: async () => {} };

type Read = Readonly<{ key: string; test: PreparedTest | null; failure: PrepareFailure | null }>;
type Said = Readonly<{ key: string; note: Note; emailed: boolean }>;

/** What a test is: the screen and what the preparation says of it (the link and the ticket change every time). */
const sentOf = (key: string, test: PreparedTest) => `${key} ${JSON.stringify(test.content)}`;

const sent = (of: string, note: Note): SentTest => ({ of, note, at: Date.now() });

export function useTestInvite(
  screen: TestScreen,
  {
    createGif,
    last,
    onSent,
  }: Readonly<{
    createGif?: typeof createGifRunner | undefined;
    last: SentTest | null;
    onSent?: ((sent: SentTest) => void) | undefined;
  }>,
) {
  const router = useRouter();
  /** Everything that is sent comes from this: another event or other names are another test. */
  const key = JSON.stringify(screen);
  const [turn, setTurn] = useState(0);
  const [read, setRead] = useState<Read | null>(null);
  const [said, setSaid] = useState<Said | null>(null);
  const [openedAt] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  /** The request is on its way: the sheet stays until its answer. */
  const [leaving, setLeaving] = useState(false);
  const [limited, setLimited] = useState(false);
  const [byHand, setByHand] = useState(false);
  const running = useRef(false);
  const stop = useRef<AbortController | null>(null);
  const gif = useRef<{ of: PreparedTest; file: File } | null>(null);
  const latest = useRef(screen);
  useEffect(() => {
    latest.current = screen;
  });

  const readKey = `${turn} ${key}`;
  useEffect(() => {
    let live = true;
    prepareTestAction(latest.current)
      .catch(() => ({ ok: false as const, why: "unavailable" as const }))
      .then((result) => {
        if (!live) return;
        setRead({
          key: readKey,
          test: result.ok ? result.test : null,
          failure: result.ok ? null : result.why,
        });
        if (!result.ok && result.why === "changed") router.refresh();
      });
    return () => {
      live = false;
    };
  }, [readKey, router]);

  // closed while the GIF is being made: it stops, and nothing is sent
  useEffect(() => () => stop.current?.abort(), []);

  useEffect(() => {
    if (!limited) return;
    const timer = setTimeout(() => setLimited(false), LIMIT_WAIT_MS);
    return () => clearTimeout(timer);
  }, [limited]);

  const current = read?.key === readKey ? read : null;
  const test = current?.test ?? null;

  const say = (note: Note, emailed = false) => setSaid({ key, note, emailed });
  const clear = () => {
    setSaid(null);
    setByHand(false);
  };

  async function email(to: string) {
    if (running.current || !test?.email.ok) return;
    clear();
    const address = to.trim();
    if (address === "") return say(refusedNote("address"));
    running.current = true;
    setBusy(true);
    const mine = new AbortController();
    stop.current = mine;
    try {
      let file = gif.current?.of === test ? gif.current.file : null;
      if (!file) {
        const made = await makeTestGif(test.content, mine.signal, createGif);
        if (!made.ok) return say(failedNote(GIF_TROUBLE[made.reason]));
        file = made.file;
        gif.current = { of: test, file };
      }
      mine.signal.throwIfAborted();
      setLeaving(true);
      const reply = await sendTestEmail({ ticket: test.email.ticket, to: address, gif: file });
      const left = reply.kind === "sent" ? sentNote(address) : reply.kind === "uncertain" ? UNSURE_EMAIL : null;
      // kept even if the sheet is gone (the page was left while it travelled)
      if (left) onSent?.(sent(sentOf(key, test), left));
      if (mine.signal.aborted) return;
      if (left) say(left, true);
      else if (reply.kind !== "refused") return;
      else if (reply.why === "limit") setLimited(true);
      else {
        say(refusedNote(reply.why));
        if (reply.why === "expired") setTurn((n) => n + 1);
      }
    } catch {
      // stopped by closing the sheet, or the animation could not even start: nothing left
      if (!mine.signal.aborted) say(failedNote(GIF_TROUBLE.error));
    } finally {
      running.current = false;
      setBusy(false);
      setLeaving(false);
    }
  }

  /** In the tap: no `await` before the share. */
  function share(file: File) {
    if (!test?.chat.ok) return;
    clear();
    const sharing = shareVideo({ file, text: test.chat.text, begin: () => NO_MARK });
    if (!sharing) return say(failedNote(SHARE_STILL_OPEN));
    void sharing.outcome.then((outcome) => {
      if (outcome === "shared") say(sharedNote(sharing.copied));
      else if (outcome === "failed") say(failedNote(SHARE_NOT_OPEN));
      else if (outcome === "uncertain") say(UNSURE_SHARE);
    });
  }

  function download(file: File) {
    if (!test?.chat.ok) return;
    clear();
    say(downloadedNote(downloadVideo(file, test.chat.text)));
  }

  async function copy() {
    if (!test?.chat.ok) return;
    clear();
    const { text } = test.chat;
    if (copyInTap(text)) return say(COPIED_NOTE);
    try {
      await navigator.clipboard.writeText(text);
      say(COPIED_NOTE);
    } catch {
      setByHand(true);
    }
  }

  return {
    test,
    failure: current?.failure ?? null,
    preparing: current === null,
    again: () => {
      clear();
      setTurn((n) => n + 1);
    },
    /**
     * What was said about this test; `emailed` = the email left, or may have. That one stays also when the page is
     * read again meanwhile: only a change made here takes it away.
     */
    said: said && (said.emailed || said.key === key) ? said : null,
    /** The outcome of this very test, sent from a sheet closed since, for the time of the limit of the emails. */
    restored:
      test && last && openedAt - last.at < LIMIT_WAIT_MS && last.of === sentOf(key, test) ? last.note : null,
    say,
    clear,
    busy,
    leaving,
    limited,
    byHand,
    email,
    share,
    download,
    copy,
  };
}

/** Smaller than this it is the browser's bar, not a keyboard. */
const KEYBOARD_MIN = 80;

/**
 * How much of the bottom of the page a phone keyboard covers. The sheet stops above it, so the field being written
 * stays in sight: a fixed element does not move up by itself.
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const look = () => {
      const covered = Math.round(window.innerHeight - view.height - view.offsetTop);
      // zoomed in with two fingers is not a keyboard
      setInset(view.scale <= 1.01 && covered > KEYBOARD_MIN ? covered : 0);
    };
    view.addEventListener("resize", look);
    view.addEventListener("scroll", look);
    return () => {
      view.removeEventListener("resize", look);
      view.removeEventListener("scroll", look);
    };
  }, []);
  useEffect(() => {
    const field = document.activeElement;
    if (inset > 0 && field instanceof HTMLInputElement) field.scrollIntoView?.({ block: "nearest" });
  }, [inset]);
  return inset;
}
