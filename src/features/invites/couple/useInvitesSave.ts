"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { TEXT_FIELDS, type InviteEvent, type TextField, type TextReason } from "@/domain/invites";
import { reloadInvitesAction, saveSettingsAction, saveTextAction } from "../actions";
import {
  DEFAULT_SETTINGS,
  NO_TEXTS,
  SAVE_ERROR,
  type EditableText,
  type InviteSettings,
  type InviteTexts,
  type InvitesData,
  type SaveFailure,
  type SettingsPatch,
} from "../data";
import { COPY, problemText } from "./copy";
import type { DraftKey } from "./use-invites-draft";

/** What the tab shows as "saved": the choices and the texts with the versions the database gave. */
export type Saved = Readonly<{ settings: InviteSettings; texts: InviteTexts }>;

export type Conflict =
  | Readonly<{ kind: "settings"; patch: SettingsPatch; theirs: InvitesData }>
  | Readonly<{ kind: "text"; event: InviteEvent; field: EditableText; value: string | null; theirs: InvitesData }>;

/** `target`: what was being saved, so the error can be shown in its card. */
export type Failed = Readonly<{
  message: string;
  retry: () => void;
  target: "look" | "music" | "std-music" | "time" | "first" | DraftKey;
}>;

/** What the holder of the drafts is told. */
export type SaveListeners = Readonly<{
  /** The texts with an unsaved draft, against these saved ones. */
  dirty: (texts: InviteTexts) => ReadonlySet<DraftKey>;
  /** Data read again came in; `dirty` = the drafts that are still a change. Called during render. */
  onReread: (dirty: ReadonlySet<DraftKey>) => void;
  /** "Annulla" of a conflict on a text: its draft goes. */
  onDiscard: (key: DraftKey) => void;
  onUndoText: (event: InviteEvent, field: EditableText, previous: string | null) => void;
  onTextSaved: (event: InviteEvent, field: EditableText, value: string | null) => void;
}>;

function targetOf(patch: SettingsPatch): Failed["target"] {
  if ("ceremony_time" in patch || "party_time" in patch) return "time";
  if ("save_the_date_music" in patch) return "std-music";
  if ("wedding_music" in patch || "party_music" in patch) return "music";
  return "first_partner" in patch ? "first" : "look";
}

/**
 * Data read again, on top of what was saved: nothing enters if it holds an older version. A text with a draft keeps
 * the version the draft started from, so that a change of the partner still ends in the conflict dialog.
 */
function reread(current: Saved, data: InvitesData, dirty: ReadonlySet<DraftKey>): Saved {
  let older = data.settings.version < current.settings.version;
  const texts = { wedding: { ...data.texts.wedding }, party: { ...data.texts.party } };
  for (const event of ["wedding", "party"] as const) {
    for (const field of TEXT_FIELDS) {
      if (data.texts[event][field].version < current.texts[event][field].version) older = true;
      if (dirty.has(`${event}.${field}`)) texts[event][field] = current.texts[event][field];
    }
  }
  return older ? current : { settings: data.settings, texts };
}

/**
 * The partner's version of everything, the newest of the two, except the texts in `keep`: a draft the dialog did not
 * ask about stays on the version it started from, so that its own save asks too.
 */
function takeTheirs(current: Saved, theirs: InvitesData, keep: ReadonlySet<DraftKey>): Saved {
  const texts = { wedding: { ...current.texts.wedding }, party: { ...current.texts.party } };
  for (const event of ["wedding", "party"] as const) {
    for (const field of TEXT_FIELDS) {
      const read = theirs.texts[event][field];
      if (!keep.has(`${event}.${field}`) && read.version >= current.texts[event][field].version) texts[event][field] = read;
    }
  }
  return { settings: theirs.settings.version >= current.settings.version ? theirs.settings : current.settings, texts };
}

/** The patch that puts back what `patch` changed. A time that was not set goes back to `null` (no line). */
export function inversePatch(settings: InviteSettings, patch: SettingsPatch): SettingsPatch {
  const before = {
    wedding_style: settings.weddingStyle,
    wedding_palette: settings.weddingPalette,
    party_style: settings.partyStyle,
    party_palette: settings.partyPalette,
    ceremony_time: settings.ceremonyTime,
    party_time: settings.partyTime,
    first_partner: settings.firstPartner,
    wedding_music: settings.weddingMusic,
    party_music: settings.partyMusic,
    save_the_date_music: settings.saveTheDateMusic,
  };
  return Object.fromEntries(Object.keys(patch).map((key) => [key, before[key as keyof typeof before]])) as SettingsPatch;
}

export function applyPatch(settings: InviteSettings, patch: SettingsPatch): InviteSettings {
  return {
    ...settings,
    ...(patch.wedding_style !== undefined ? { weddingStyle: patch.wedding_style } : {}),
    ...(patch.wedding_palette !== undefined ? { weddingPalette: patch.wedding_palette } : {}),
    ...(patch.party_style !== undefined ? { partyStyle: patch.party_style } : {}),
    ...(patch.party_palette !== undefined ? { partyPalette: patch.party_palette } : {}),
    ...(patch.ceremony_time !== undefined ? { ceremonyTime: patch.ceremony_time } : {}),
    ...(patch.party_time !== undefined ? { partyTime: patch.party_time } : {}),
    ...(patch.first_partner !== undefined ? { firstPartner: patch.first_partner } : {}),
    ...(patch.wedding_music !== undefined ? { weddingMusic: patch.wedding_music } : {}),
    ...(patch.party_music !== undefined ? { partyMusic: patch.party_music } : {}),
    ...(patch.save_the_date_music !== undefined
      ? { saveTheDateMusic: patch.save_the_date_music }
      : {}),
  };
}

/** A failed call never throws to the screen: a lost session or a dead network is a plain failure. */
async function safely<T extends { ok: boolean }>(call: () => Promise<T>): Promise<T | SaveFailure> {
  try {
    return await call();
  } catch {
    return { ok: false, code: "error", message: SAVE_ERROR };
  }
}

function describe(result: SaveFailure): string {
  if (result.code === "invalid_text") {
    return problemText({ reason: result.reason as TextReason }, result.field as TextField);
  }
  return result.code === "changed_elsewhere" ? SAVE_ERROR : result.message;
}

/**
 * Saves of the Inviti tab: every one names the version it saw, saves go one after the other, the screen shows the
 * choice at once and goes back if the save fails. A newer version (the partner saved first) is never overwritten
 * without the conflict dialog. `data` is what the page read last (null = nothing yet): read again, it enters when
 * nothing is being saved. `on` keeps the drafts in step.
 */
export function useInvitesSave(data: InvitesData | null, on: SaveListeners) {
  const [state, setState] = useState(() => ({
    seen: data,
    saved: (data
      ? { settings: data.settings, texts: data.texts }
      : { settings: DEFAULT_SETTINGS, texts: NO_TEXTS }) as Saved,
  }));
  const { saved } = state;
  const ref = useRef(saved);
  const [failed, setFailed] = useState<Failed | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [busy, setBusy] = useState(0);
  const chain = useRef<Promise<void>>(Promise.resolve());
  /** Changes of the choices that are saved one after the other: each one knows the ones that follow it. */
  const pending = useRef<{ patch: SettingsPatch }[]>([]);

  // during render, so that no frame shows the old values beside the new page
  if (data && data !== state.seen && busy === 0) {
    const dirty = on.dirty(saved.texts);
    setState({ seen: data, saved: reread(saved, data, dirty) });
    on.onReread(dirty);
  }
  useLayoutEffect(() => {
    ref.current = saved;
  }, [saved]);

  function set(next: Saved) {
    ref.current = next;
    setState((current) => ({ ...current, saved: next }));
  }

  function enqueue(job: () => Promise<void>) {
    setBusy((n) => n + 1);
    chain.current = chain.current.then(job).finally(() => setBusy((n) => n - 1));
  }

  /** Takes back ONLY the failed change, then either the conflict dialog or the error line with "Riprova". */
  async function fail(
    result: SaveFailure,
    rollback: () => void,
    conflictOf: (theirs: InvitesData) => Conflict,
    again: Pick<Failed, "retry" | "target">,
  ) {
    rollback();
    if (result.code !== "changed_elsewhere") {
      setFailed({ message: describe(result), ...again });
      return;
    }
    let theirs: InvitesData | null = null;
    try {
      theirs = await reloadInvitesAction();
    } catch {
      theirs = null;
    }
    if (theirs) setConflict(conflictOf(theirs));
    else setFailed({ message: SAVE_ERROR, ...again });
  }

  function changeSettings(patch: SettingsPatch, undoable = true) {
    const before = ref.current;
    setFailed(null);
    set({ ...before, settings: applyPatch(before.settings, patch) });
    const entry = { patch };
    pending.current.push(entry);
    enqueue(async () => {
      const version = ref.current.settings.version;
      const result = await safely(() => saveSettingsAction({ version, patch }));
      const later = pending.current.slice(pending.current.indexOf(entry) + 1);
      pending.current = pending.current.filter((e) => e !== entry);
      if (!result.ok) {
        const back = inversePatch(before.settings, patch);
        await fail(
          result,
          () => set({ ...ref.current, settings: applyPatch(ref.current.settings, back) }),
          (theirs) => ({ kind: "settings", patch, theirs }),
          { retry: () => changeSettings(patch), target: targetOf(patch) },
        );
        return;
      }
      // the server's choices and version, with the changes still waiting in the queue put back on top
      const done = (result as { settings: InviteSettings }).settings;
      set({ ...ref.current, settings: later.reduce((now, e) => applyPatch(now, e.patch), done) });
      toast(COPY.saved, {
        ...(undoable
          ? { action: { label: COPY.undo, onClick: () => changeSettings(inversePatch(before.settings, patch), false) } }
          : {}),
      });
    });
  }

  function changeText(event: InviteEvent, field: EditableText, value: string | null, undoable = true) {
    const before = ref.current;
    setFailed(null);
    enqueue(async () => {
      const version = ref.current.texts[event][field].version;
      const result = await safely(() => saveTextAction({ event, field, version, value }));
      if (!result.ok) {
        // a text is shown as typed and is not "saved" until it is: nothing to take back
        await fail(result, () => {}, (theirs) => ({ kind: "text", event, field, value, theirs }), {
          retry: () => changeText(event, field, value),
          target: `${event}.${field}`,
        });
        return;
      }
      const done = result as { value: string | null; version: number };
      const texts = ref.current.texts;
      set({
        ...ref.current,
        texts: { ...texts, [event]: { ...texts[event], [field]: { value: done.value, version: done.version } } },
      });
      on.onTextSaved(event, field, done.value);
      toast(COPY.saved, {
        ...(undoable
          ? {
              action: {
                label: COPY.undo,
                onClick: () => {
                  const previous = before.texts[event][field].value;
                  on.onUndoText(event, field, previous);
                  changeText(event, field, previous, false);
                },
              },
            }
          : {}),
      });
    });
  }

  /**
   * "Salva comunque": the same change on top of what the partner saved. "Annulla": theirs replaces what was asked
   * about. Either way the other drafts stay as they are.
   */
  function resolve(force: boolean) {
    const current = conflict;
    setConflict(null);
    if (!current) return;
    const asked: DraftKey | null = current.kind === "text" ? `${current.event}.${current.field}` : null;
    const keep = new Set(on.dirty(ref.current.texts));
    if (asked) keep.delete(asked);
    set(takeTheirs(ref.current, current.theirs, keep));
    if (!force) {
      if (asked) on.onDiscard(asked);
      return;
    }
    if (current.kind === "settings") changeSettings(current.patch, false);
    else changeText(current.event, current.field, current.value, false);
  }

  return { saved, failed, clearFailed: () => setFailed(null), conflict, saving: busy > 0, changeSettings, changeText, resolve };
}
