"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { InviteContent } from "@/domain/invites";
import {
  planPrepared,
  type PreparedInvite,
  type SheetPlan,
} from "@/features/invites/couple/send-invite";
import {
  createVideoRunner,
  type VideoRunner,
  type VideoState,
} from "@/features/invites/files/runner";
import { inviteFonts } from "@/features/invites/fonts";
import { prepareInviteAction } from "@/features/invites/send-actions";
import { getLinkUrlAction } from "./actions";
import { RSVP_STALE_CODES } from "./constants";

/** What the queue reads and draws ahead of the taps (AC11): the invitations and the videos, current and next. */

export type PreparedEntry =
  | Readonly<{ kind: "ready"; url: string; data: PreparedInvite; sheet: SheetPlan }>
  /** A database without the archive (release 2): only the address, the card is the one of the page. */
  | Readonly<{ kind: "ready"; url: string; data: null; sheet: null }>
  /** `gone`: the link does not work any more, there is nothing to try again. */
  | Readonly<{ kind: "error"; gone: boolean }>;

/** The card a video is made of; null when none can be made (no date, a phrase that misses a value, no couple). */
export function videoContent(entry: PreparedEntry | undefined): InviteContent | null {
  if (entry?.kind !== "ready" || !entry.sheet) return null;
  const { plan, phraseMissing } = entry.sheet;
  return plan.kind === "invite" && plan.content.dateKnown && phraseMissing.length === 0
    ? plan.content
    : null;
}

/**
 * `invite_prepare` of the current recipient and, right after, of the next one. Server actions leave one at a time: a
 * reading in the way would hold back the mark of a tap, so nothing is read again unless `live` (the card as the
 * page's fresh data make it) says that the one read ahead is old.
 */
export function usePreparedInvites({
  current,
  next,
  live,
  archive,
}: {
  /** Link ids. */
  current: string | null;
  next: string | null;
  live: string | null;
  /** False: there is no `invite_prepare` to ask. */
  archive: boolean;
}) {
  const [entries, setEntries] = useState<Readonly<Record<string, PreparedEntry>>>({});
  const asked = useRef(new Set<string>());
  const compared = useRef(new Set<string>());
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(
    (linkId: string) => {
      asked.current.add(linkId);
      const read = async (): Promise<PreparedEntry> => {
        const result = archive
          ? await prepareInviteAction({ linkId })
          : await getLinkUrlAction({ linkId });
        if (!result.ok) return { kind: "error", gone: RSVP_STALE_CODES.has(result.code) };
        const { url } = result.data;
        return "drawn" in result.data
          ? { kind: "ready", url, data: result.data, sheet: planPrepared(result.data) }
          : { kind: "ready", url, data: null, sheet: null };
      };
      void read()
        .catch((): PreparedEntry => ({ kind: "error", gone: false }))
        .then((entry) => {
          if (!alive.current) return;
          // a second reading that fails leaves what was there: the mark checks it anyway
          setEntries((all) =>
            entry.kind === "error" && !entry.gone && all[linkId]?.kind === "ready"
              ? all
              : { ...all, [linkId]: entry },
          );
        });
    },
    [archive],
  );

  useEffect(() => {
    for (const linkId of [current, next]) if (linkId && !asked.current.has(linkId)) load(linkId);
  }, [current, next, load]);

  const shown = current ? entries[current] : undefined;
  useEffect(() => {
    if (!current || live === null || shown?.kind !== "ready" || !shown.sheet) return;
    const { plan } = shown.sheet;
    if (plan.kind === "plain" || JSON.stringify(plan.content) === live) return;
    const key = `${current} ${live}`;
    if (compared.current.has(key)) return; // once: the server's answer wins over the page's
    compared.current.add(key);
    load(current);
  }, [current, live, shown, load]);

  /** Asked by a tap: an error goes away at once, so the reading is in sight. */
  const reload = (linkId: string) => {
    setEntries((all) =>
      all[linkId]?.kind === "error"
        ? Object.fromEntries(Object.entries(all).filter(([id]) => id !== linkId))
        : all,
    );
    load(linkId);
  };
  return { entries, reload };
}

const IDLE: VideoState = { phase: "idle" };
const keyOf = (card: InviteContent | null) => (card ? JSON.stringify(card) : null);
const STARTING: VideoState = { phase: "preparing", percent: 0 };

/**
 * The videos of the queue: `current` on screen, `next` made ahead by the same runner, which keeps no others and works
 * only with the page in view. The state always belongs to `current`: never the file of the one before.
 */
export function useQueueVideo({
  current,
  next,
  onUnsupported,
  createRunner = createVideoRunner,
}: {
  current: InviteContent | null;
  next: InviteContent | null;
  /** This browser makes no video, for anybody: called with the card it was found out on. */
  onUnsupported: (content: InviteContent) => void;
  createRunner?: typeof createVideoRunner;
}) {
  const runner = useRef<VideoRunner | null>(null);
  const opened = useRef<InviteContent | null>(null);
  /** `of`: the card as text, as the runner knows it: two namesakes, or the same card read again, are one video. */
  const [now, setNow] = useState<{ of: string | null; video: VideoState; working: boolean }>({
    of: null,
    video: IDLE,
    working: false,
  });
  /** "Annulla", for this card only. */
  const [stopped, setStopped] = useState<InviteContent | null>(null);
  const unsupported = useRef(onUnsupported);
  useEffect(() => {
    unsupported.current = onUnsupported;
  });

  useLayoutEffect(() => {
    const mine = createRunner({ fonts: inviteFonts });
    runner.current = mine;
    const off = mine.subscribe(() => {
      const video = mine.state();
      setNow({ of: keyOf(opened.current), video, working: mine.working() });
      if (video.phase === "failed" && video.reason === "unsupported" && opened.current) {
        unsupported.current(opened.current);
      }
    });
    return () => {
      off();
      mine.dispose();
      runner.current = null;
    };
  }, [createRunner]);

  const wanted = current === stopped ? null : current;
  // before the paint: a video made ahead is there at once
  useLayoutEffect(() => {
    opened.current = wanted;
    if (wanted) runner.current?.open(wanted);
    else runner.current?.cancel();
  }, [wanted, createRunner]);
  useEffect(() => {
    if (wanted && next) runner.current?.ahead(next);
  }, [wanted, next, createRunner]);

  const own = now.of === keyOf(current) && now.video.phase !== "idle" ? now.video : STARTING;
  return {
    video: current === null || current === stopped ? IDLE : own,
    /** One drawing at a time: while a video is made, whoever's, the preview stands still. */
    working: now.working,
    again: () => {
      setStopped(null);
      if (!wanted) return; // it was stopped: the effects above start it again
      runner.current?.open(wanted);
      if (next) runner.current?.ahead(next);
    },
    cancel: () => setStopped(current),
  };
}
