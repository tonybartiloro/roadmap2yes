"use client";

/** The list of the gallery: read in pieces of 120, read again on return, kept when a read fails. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { GalleriaRequest, GalleryCursor, GalleryFile, ListResponse } from "../../contract";

/** Our server, given by the page: null = no answer (the network). */
export type CallGalleria = <T>(request: GalleriaRequest) => Promise<T | null>;

/** Coming back to the page after this long reads it again. */
const STALE_MS = 60_000;

type Listed = {
  /** Which list this is: an answer for the other one is never shown. */
  mine: boolean;
  files: GalleryFile[];
  next: GalleryCursor | null;
  photos: number;
  videos: number;
  phase: "loading" | "ready" | "error" | "paused" | "off";
  /** A later read did not arrive: what is shown stays. */
  failed: boolean;
};

const empty = (mine: boolean): Listed => ({
  mine,
  files: [],
  next: null,
  photos: 0,
  videos: 0,
  phase: "loading",
  failed: false,
});

export function useGallery({
  token,
  call,
  mine,
  reloadKey,
  onGone,
}: {
  token: string;
  call: CallGalleria;
  mine: boolean;
  reloadKey: unknown;
  /** The gallery is not shown any more, or the address does not work: the page is asked again. */
  onGone?: () => void;
}) {
  const [state, setState] = useState(() => empty(mine));
  const [busy, setBusy] = useState(false);
  const list = state.mine === mine ? state : empty(mine);

  const latest = useRef(list);
  const props = useRef({ call, onGone });
  useEffect(() => {
    latest.current = list;
    props.current = { call, onGone };
  });
  /** A read from the start makes every older answer useless. */
  const turn = useRef(0);
  const flying = useRef(false);
  const readAt = useRef(0);

  const ask = useCallback(
    async (after?: GalleryCursor) => {
      const answer = await props.current.call<ListResponse>({
        op: "list",
        token,
        mine,
        ...(after ? { after } : {}),
      });
      return answer ?? ({ ok: false, reason: "retry" } as const);
    },
    [token, mine],
  );

  const refused = useCallback(
    (reason: string) => {
      if (reason === "off" || reason === "link") {
        setState({ ...empty(mine), phase: "off" });
        props.current.onGone?.();
      } else if (reason === "paused") {
        setState({ ...empty(mine), phase: "paused" });
      } else {
        setState((now) => {
          const kept = now.mine === mine && now.phase === "ready";
          return kept ? { ...now, failed: true } : { ...empty(mine), phase: "error" };
        });
      }
    },
    [mine],
  );

  /** From the start, as far as it was already read: what was hidden or deleted goes. */
  const read = useCallback(async () => {
    const mineTurn = ++turn.current;
    const want = latest.current.files.length;
    flying.current = true;
    const files: GalleryFile[] = [];
    let answer = await ask();
    while (answer.ok) {
      files.push(...answer.files);
      if (files.length >= want || !answer.next) break;
      answer = await ask(answer.next);
    }
    if (mineTurn !== turn.current) return;
    flying.current = false;
    readAt.current = Date.now();
    setBusy(false);
    if (!answer.ok) return refused(answer.reason);
    const { next, photos, videos } = answer;
    setState({ mine, files, next, photos, videos, phase: "ready", failed: false });
  }, [ask, mine, refused]);

  const more = useCallback(async () => {
    const { next } = latest.current;
    if (!next || flying.current) return;
    const mineTurn = turn.current;
    flying.current = true;
    setBusy(true);
    const answer = await ask(next);
    if (mineTurn !== turn.current) return;
    flying.current = false;
    setBusy(false);
    if (!answer.ok) return refused(answer.reason);
    setState((now) => {
      const known = new Set(now.files.map((f) => f.id));
      return {
        ...now,
        files: [...now.files, ...answer.files.filter((f) => !known.has(f.id))],
        next: answer.next,
        photos: answer.photos,
        videos: answer.videos,
        failed: false,
      };
    });
  }, [ask, refused]);

  const retry = useCallback(() => {
    setState((now) => ({
      ...now,
      failed: false,
      phase: now.phase === "error" ? "loading" : now.phase,
    }));
    const { next, phase } = latest.current;
    void (phase === "ready" && next ? more() : read());
  }, [more, read]);

  const drop = useCallback((id: string) => {
    setState((now) => {
      const file = now.files.find((f) => f.id === id);
      if (!file) return now;
      return {
        ...now,
        files: now.files.filter((f) => f !== file),
        photos: now.photos - (file.kind === "photo" ? 1 : 0),
        videos: now.videos - (file.kind === "video" ? 1 : 0),
      };
    });
  }, []);

  useEffect(() => {
    // The state is written only after the answer.
    void Promise.resolve().then(read);
  }, [read, reloadKey]);

  useEffect(() => {
    const back = () => {
      if (document.visibilityState === "visible" && Date.now() - readAt.current >= STALE_MS) {
        void read();
      }
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [read]);

  return { ...list, busy, more, read, retry, drop };
}
