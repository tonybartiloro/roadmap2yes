"use client";

import { useCallback, useRef, useState } from "react";
import type { SaveTheDateCard, SentSaveTheDate } from "@/domain/invites/save-the-date";
import type { SendMark } from "../files/share";
import { loadSaveTheDateAction, markSaveTheDateAction, unmarkSaveTheDateAction } from "./actions";
import { MARK_ERROR, UNMARK_ERROR, type SaveTheDateData } from "./data";

export type SaveTheDateState = SaveTheDateData | "error";

/** The data on screen: what the page gave, then what was read again or written from here. */
export function useSaveTheDateData(initial: SaveTheDateState) {
  const [seen, setSeen] = useState(initial);
  const [data, setData] = useState<SaveTheDateData | null>(initial === "error" ? null : initial);
  const [failed, setFailed] = useState(false);
  // the page read again (after a write, a refresh): its data win; a failed read keeps what was there
  if (initial !== seen) {
    setSeen(initial);
    if (initial !== "error") setData(initial);
  }
  /** Counts the writes: an answer asked for before one of them is old and is dropped. */
  const writes = useRef(0);
  const reload = useCallback(async () => {
    const before = writes.current;
    const next = await loadSaveTheDateAction().catch(() => null);
    if (before !== writes.current) return;
    setFailed(next === null);
    if (next) setData((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
  }, []);
  const setCards = useCallback((change: (cards: readonly SentSaveTheDate[]) => readonly SentSaveTheDate[]) => {
    writes.current++;
    setData((current) => (current ? { ...current, cards: change(current.cards) } : current));
  }, []);
  return { data, failed, reload, setCards };
}

type Pending = Readonly<{ id: string; card: SaveTheDateCard }>;

/**
 * The mark of a send, written after the share (plan, Solution 4): there is no link that must work first. Every send has
 * one id, made on the phone, so "Riprova" never writes twice. Kept outside the sheet: a failure stays said even if the
 * sheet was closed meanwhile.
 */
export function useSaveTheDateSend(setCards: ReturnType<typeof useSaveTheDateData>["setCards"]) {
  const [writing, setWriting] = useState(0);
  const [unsaved, setUnsaved] = useState<readonly (Pending & { message: string })[]>([]);
  const [undoing, setUndoing] = useState(false);
  const [undoFailed, setUndoFailed] = useState<{ id: string; message: string } | null>(null);

  const write = useCallback(
    async (pending: Pending): Promise<boolean> => {
      setUnsaved((list) => list.filter((p) => p.id !== pending.id));
      setWriting((n) => n + 1);
      const result = await markSaveTheDateAction({ id: pending.id, card: pending.card }).catch(() => ({
        ok: false as const,
        message: MARK_ERROR,
      }));
      setWriting((n) => n - 1);
      if (!result.ok) {
        setUnsaved((list) => [...list, { ...pending, message: result.message }]);
        return false;
      }
      const row = { ...pending.card, id: pending.id, sentAt: result.sentAt, sentBy: result.sentBy ?? "" };
      setCards((cards) => [row, ...cards.filter((c) => c.id !== row.id)]);
      return true;
    },
    [setCards],
  );

  const remove = useCallback(
    async (id: string): Promise<boolean> => {
      setUndoFailed(null);
      setUndoing(true);
      const result = await unmarkSaveTheDateAction({ id }).catch(() => ({ ok: false as const, message: UNMARK_ERROR }));
      setUndoing(false);
      if (!result.ok) {
        setUndoFailed({ id, message: result.message });
        return false;
      }
      setCards((cards) => cards.filter((c) => c.id !== id));
      return true;
    },
    [setCards],
  );

  /** The handle `shareVideo` and `shareText` want: one row if something left, none if nothing did. */
  const mark = useCallback(
    (card: SaveTheDateCard, onSent: () => void, id: string = crypto.randomUUID()): SendMark => {
      let kept: Promise<boolean> | null = null;
      return {
        done: async () => {
          kept = write({ id, card });
          if (await kept) onSent();
        },
        cancel: async () => {},
        cancelLate: async () => {
          await kept;
          setUnsaved((list) => list.filter((p) => p.id !== id));
          await remove(id);
        },
      };
    },
    [write, remove],
  );

  return { mark, write, remove, writing: writing > 0, unsaved, undoing, undoFailed };
}

export type SaveTheDateSend = ReturnType<typeof useSaveTheDateSend>;
