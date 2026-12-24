"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { InviteEvent } from "@/domain/invites";
import {
  handWrittenSaveTheDateTexts,
  type SaveTheDateCard,
  type SaveTheDateField,
  type SentSaveTheDate,
} from "@/domain/invites/save-the-date";
import { readDraft, removeDraft, writeDraft } from "@/lib/hooks/use-form-draft";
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

// ---------------------------------------------------------------- the texts kept on the phone (plan P3)

/** What the person typed: absent = the starting text, null = "Torna al testo predefinito". */
export type TextEdit = Partial<Record<SaveTheDateField, string | null>>;

export const draftName = (event: InviteEvent) => `save-the-date-${event}`;

export const parseEdit = (raw: unknown): TextEdit | null => {
  if (!raw || typeof raw !== "object") return null;
  const out: TextEdit = {};
  for (const field of ["phrase", "message"] as const) {
    const value = (raw as Record<string, unknown>)[field];
    if (typeof value === "string" || value === null) out[field] = value;
  }
  return out;
};

/** The hand-written texts of a send taken back are a draft again; what was typed since then stays. */
function keepTexts(scope: string, event: InviteEvent, texts: TextEdit) {
  if (Object.keys(texts).length === 0) return;
  const key = `${scope}:${draftName(event)}`;
  const typed = readDraft(window.localStorage, key, parseEdit);
  writeDraft(window.localStorage, key, { ...texts, ...typed });
}

// ---------------------------------------------------------------- the sends not recorded yet

type Pending = Readonly<{ id: string; card: SaveTheDateCard }>;
/** `final`: refused for good, trying again cannot help. */
export type Unsaved = Pending & Readonly<{ message: string; final?: boolean }>;

/**
 * Kept on the phone with the same mechanism as the drafts (a card has no guest data), from before the write until it
 * succeeds: another tab of the page, or a reload, still says it and retries with the same id.
 */
const listeners = new Set<() => void>();
/** Being written right now: not yet something to say. */
const flying = new Set<string>();
/** When the phone refuses to store. */
const unstored = new Map<string, readonly Unsaved[]>();

const parseUnsaved = (raw: unknown): Unsaved[] | null =>
  Array.isArray(raw) ? (raw as Unsaved[]).filter((p) => typeof p?.id === "string" && typeof p.card === "object") : null;

const kept = (key: string): readonly Unsaved[] =>
  unstored.get(key) ?? readDraft(window.localStorage, key, parseUnsaved) ?? [];

/** Puts an entry in the place of the one with the same id, or removes it. */
function keep(key: string, id: string, entry: Unsaved | null) {
  const list = [...kept(key).filter((p) => p.id !== id), ...(entry ? [entry] : [])];
  unstored.delete(key);
  if (list.length === 0) removeDraft(window.localStorage, key);
  else if (!writeDraft(window.localStorage, key, list)) unstored.set(key, list);
  for (const tell of listeners) tell();
}

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};

/**
 * The mark of a send, written after the share (plan, Solution 4): there is no link that must work first. Every send has
 * one id, made on the phone, so "Riprova" never writes twice.
 */
export function useSaveTheDateSend(
  setCards: ReturnType<typeof useSaveTheDateData>["setCards"],
  /** `userId:weddingId`; null until the data are read. */
  scope: string | null,
  cards: readonly SentSaveTheDate[],
) {
  const [writing, setWriting] = useState(0);
  const [undoing, setUndoing] = useState(false);
  const [undoFailed, setUndoFailed] = useState<{ id: string; message: string } | null>(null);
  /** The last send taken back: the open sheet shows its texts again. */
  const [removed, setRemoved] = useState<{ event: InviteEvent; texts: TextEdit } | null>(null);
  const key = scope === null ? null : `${scope}:save-the-date-unsaved`;
  const stored = useSyncExternalStore(
    subscribe,
    () => (key === null ? "[]" : JSON.stringify(kept(key).filter((p) => !flying.has(p.id)))),
    () => "[]",
  );
  const pendings = useMemo(() => JSON.parse(stored) as Unsaved[], [stored]);
  const unsaved = useMemo(() => pendings.filter((p) => !cards.some((c) => c.id === p.id)), [pendings, cards]);
  // one that is in the list was written after all (the answer was lost): off the phone, or it would come back later
  useEffect(() => {
    if (key === null) return;
    for (const { id } of pendings) if (cards.some((c) => c.id === id)) keep(key, id, null);
  }, [key, pendings, cards]);
  const dismiss = useCallback((id: string) => key !== null && keep(key, id, null), [key]);

  const write = useCallback(
    async (pending: Pending): Promise<boolean> => {
      const { id, card } = pending;
      flying.add(id);
      if (key) keep(key, id, { id, card, message: MARK_ERROR });
      setWriting((n) => n + 1);
      const result = await markSaveTheDateAction({ id, card }).catch(() => ({ ok: false as const, message: MARK_ERROR }));
      setWriting((n) => n - 1);
      flying.delete(id);
      if (key) {
        keep(key, id, result.ok ? null : { id, card, message: result.message, ...("final" in result ? { final: true } : {}) });
      }
      if (!result.ok) return false;
      const row = { ...card, id, sentAt: result.sentAt, sentBy: result.sentBy ?? "" };
      setCards((list) => [row, ...list.filter((c) => c.id !== row.id)]);
      return true;
    },
    [setCards, key],
  );

  /** `restore`: it is the last send of its version, so its texts would be lost with it (AC4). */
  const remove = useCallback(
    async (card: Pick<SentSaveTheDate, "id" | "event" | "phrase" | "message">, restore: boolean): Promise<boolean> => {
      setUndoFailed(null);
      setUndoing(true);
      const { id } = card;
      const result = await unmarkSaveTheDateAction({ id }).catch(() => ({ ok: false as const, message: UNMARK_ERROR }));
      setUndoing(false);
      if (!result.ok) {
        setUndoFailed({ id, message: result.message });
        return false;
      }
      if (key) keep(key, id, null);
      if (restore && scope !== null) {
        const texts = handWrittenSaveTheDateTexts(card.event, card);
        keepTexts(scope, card.event, texts);
        setRemoved({ event: card.event, texts });
      }
      setCards((list) => list.filter((c) => c.id !== id));
      return true;
    },
    [setCards, scope, key],
  );

  /** The handle `shareVideo` and `shareText` want: one row if something left, none if nothing did. */
  const mark = useCallback(
    (card: SaveTheDateCard, onSent: () => void, id: string): SendMark => {
      let written: Promise<boolean> | null = null;
      return {
        done: async () => {
          written = write({ id, card });
          if (await written) onSent();
        },
        cancel: async () => {},
        cancelLate: async () => {
          await written;
          if (key) keep(key, id, null);
          await remove({ ...card, id }, true);
        },
      };
    },
    [write, remove, key],
  );

  return { mark, write, remove, dismiss, removed, writing: writing > 0, unsaved, undoing, undoFailed };
}

export type SaveTheDateSend = ReturnType<typeof useSaveTheDateSend>;
