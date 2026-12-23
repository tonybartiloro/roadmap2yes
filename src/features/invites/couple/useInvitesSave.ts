"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import type { InviteEvent, TextField, TextReason } from "@/domain/invites";
import { reloadInvitesAction, saveSettingsAction, saveTextAction } from "../actions";
import {
  SAVE_ERROR,
  type EditableText,
  type InviteSettings,
  type InviteTexts,
  type InvitesData,
  type SaveFailure,
  type SettingsPatch,
} from "../data";
import { COPY, problemText } from "./copy";

/** What the tab shows as "saved": the choices and the texts with the versions the database gave. */
export type Saved = Readonly<{ settings: InviteSettings; texts: InviteTexts }>;

export type Conflict =
  | Readonly<{ kind: "settings"; patch: SettingsPatch; theirs: InvitesData }>
  | Readonly<{ kind: "text"; event: InviteEvent; field: EditableText; value: string | null; theirs: InvitesData }>;

export type Failed = Readonly<{ message: string; retry: () => void }>;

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
 * without the conflict dialog. `onAdopt` gets the data the screen must show again (after "Annulla" of a conflict
 * and after an undo), so the drafts follow.
 */
export function useInvitesSave(initial: InvitesData, onAdopt: (data: Pick<InvitesData, "texts">) => void) {
  const [saved, setSavedState] = useState<Saved>({ settings: initial.settings, texts: initial.texts });
  const ref = useRef(saved);
  const [failed, setFailed] = useState<Failed | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [busy, setBusy] = useState(0);
  const chain = useRef<Promise<void>>(Promise.resolve());
  /** Changes of the choices that are saved one after the other: each one knows the ones that follow it. */
  const pending = useRef<{ patch: SettingsPatch }[]>([]);

  function set(next: Saved) {
    ref.current = next;
    setSavedState(next);
  }

  function enqueue(job: () => Promise<void>) {
    setBusy((n) => n + 1);
    chain.current = chain.current.then(job).finally(() => setBusy((n) => n - 1));
  }

  /** Takes back ONLY the failed change, then either the conflict dialog or the error line with "Riprova". */
  async function fail(result: SaveFailure, rollback: () => void, conflictOf: (theirs: InvitesData) => Conflict, retry: () => void) {
    rollback();
    if (result.code !== "changed_elsewhere") {
      setFailed({ message: describe(result), retry });
      return;
    }
    let theirs: InvitesData | null = null;
    try {
      theirs = await reloadInvitesAction();
    } catch {
      theirs = null;
    }
    if (theirs) setConflict(conflictOf(theirs));
    else setFailed({ message: SAVE_ERROR, retry });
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
          () => changeSettings(patch),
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
        await fail(result, () => {}, (theirs) => ({ kind: "text", event, field, value, theirs }), () =>
          changeText(event, field, value),
        );
        return;
      }
      const done = result as { value: string | null; version: number };
      const texts = ref.current.texts;
      set({
        ...ref.current,
        texts: { ...texts, [event]: { ...texts[event], [field]: { value: done.value, version: done.version } } },
      });
      toast(COPY.saved, {
        ...(undoable
          ? {
              action: {
                label: COPY.undo,
                onClick: () => {
                  const previous = before.texts[event][field].value;
                  const now = ref.current.texts;
                  onAdopt({
                    texts: { ...now, [event]: { ...now[event], [field]: { value: previous, version: now[event][field].version } } },
                  });
                  changeText(event, field, previous, false);
                },
              },
            }
          : {}),
      });
    });
  }

  /** "Salva comunque": the same change on top of what the partner saved. "Annulla": theirs replaces the screen. */
  function resolve(force: boolean) {
    const current = conflict;
    setConflict(null);
    if (!current) return;
    set({ settings: current.theirs.settings, texts: current.theirs.texts });
    if (!force) {
      onAdopt(current.theirs);
      return;
    }
    if (current.kind === "settings") changeSettings(current.patch, false);
    else changeText(current.event, current.field, current.value, false);
  }

  return { saved, failed, clearFailed: () => setFailed(null), conflict, saving: busy > 0, changeSettings, changeText, resolve };
}
