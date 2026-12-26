"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  TEXT_FIELDS,
  cleanInviteText,
  defaultText,
  type InviteEvent,
  type PaletteNumber,
  type StyleId,
} from "@/domain/invites";
import { useUnsavedWarning } from "@/lib/hooks/use-unsaved-warning";
import type { EditableText, InviteTexts, InvitesData } from "../data";
import type { Note } from "../test/copy";
import { useInvitesSave } from "./useInvitesSave";

export type DraftKey = `${InviteEvent}.${EditableText}`;

/** The last test email that left, or may have. `of`: exactly what was sent (the screen and what it said). */
export type SentTest = Readonly<{ of: string; note: Note; at: number }>;

/**
 * The state of the Inviti tab, held above it (FEAT-2026-030): it survives Persone and Tavoli. `drafts` are only the
 * differences: an absent key means the saved text, or the default one.
 */
export type InvitesDraft = Readonly<{
  event: InviteEvent;
  setEvent(e: InviteEvent): void;
  channel: "chat" | "email";
  setChannel(c: "chat" | "email"): void;
  chosen: string;
  setChosen(id: string): void;
  drafts: Readonly<Partial<Record<DraftKey, string>>>;
  setDraft(key: DraftKey, value: string | undefined): void;
  dirty: ReadonlySet<DraftKey>;
  remembered: Readonly<Partial<Record<StyleId, PaletteNumber>>>;
  save: ReturnType<typeof useInvitesSave>;
  sentTest: SentTest | null;
  setSentTest(sent: SentTest): void;
}>;

type Drafts = InvitesDraft["drafts"];

/** What a card needs to show and save one text. */
export type TextFieldState = Readonly<{
  value: string;
  onChange: (next: string) => void;
  error?: string;
  warning?: string;
  readOnly: boolean;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  onReset: () => void;
}>;

/** What goes in the text field of one text: the draft, else the saved text, else the default one. */
export function shownText(
  draft: Pick<InvitesDraft, "drafts" | "save">,
  event: InviteEvent,
  field: EditableText,
  coupleCount: number,
): string {
  return (
    draft.drafts[`${event}.${field}`] ??
    draft.save.saved.texts[event][field].value ??
    defaultText(event, field, coupleCount)
  );
}

/** The text to save for a draft: null (= the default) when empty or equal to it; `undefined` when it cannot be saved. */
export function toSave(
  event: InviteEvent,
  field: EditableText,
  text: string,
  coupleCount: number,
): string | null | undefined {
  const cleaned = cleanInviteText(field, text);
  if (!cleaned.ok) return undefined;
  return cleaned.value === null || cleaned.value === defaultText(event, field, coupleCount) ? null : cleaned.value;
}

function dirtyKeys(drafts: Drafts, texts: InviteTexts, coupleCount: number): Set<DraftKey> {
  const out = new Set<DraftKey>();
  for (const event of ["wedding", "party"] as const) {
    for (const field of TEXT_FIELDS) {
      const key: DraftKey = `${event}.${field}`;
      const text = drafts[key];
      if (text !== undefined && toSave(event, field, text, coupleCount) !== texts[event][field].value) out.add(key);
    }
  }
  return out;
}

function without(drafts: Drafts, key: DraftKey): Drafts {
  const next = { ...drafts };
  delete next[key];
  return next;
}

/** Null while there is nothing to work on: no invitation tables, or the read failed. */
export function useInvitesDraft(data: InvitesData | null, coupleCount: number): InvitesDraft | null {
  const [event, setEvent] = useState<InviteEvent>("wedding");
  const [channel, setChannel] = useState<"chat" | "email">("chat");
  const [chosen, setChosen] = useState("");
  const [drafts, setDrafts] = useState<Drafts>({});
  const [sentTest, setSentTest] = useState<SentTest | null>(null);

  function setDraft(key: DraftKey, value: string | undefined) {
    setDrafts((current) => (value === undefined ? without(current, key) : { ...current, [key]: value }));
  }

  const save = useInvitesSave(data, {
    dirty: (texts) => dirtyKeys(drafts, texts, coupleCount),
    // what is not a change any more must not hide what comes from the server
    onReread: (dirty) =>
      setDrafts(
        (current) => Object.fromEntries(Object.entries(current).filter(([key]) => dirty.has(key as DraftKey))) as Drafts,
      ),
    onDiscard: (key) => setDraft(key, undefined),
    // "Annulla" of a saved text: the field shows the previous one at once
    onUndoText: (at, field, previous) => setDraft(`${at}.${field}`, previous ?? defaultText(at, field, coupleCount)),
    onTextSaved: (at, field, value) =>
      setDrafts((current) => {
        const key: DraftKey = `${at}.${field}`;
        const text = current[key];
        // typed on while it was being saved: that stays
        return text !== undefined && toSave(at, field, text, coupleCount) === value ? without(current, key) : current;
      }),
  });
  const { settings, texts } = save.saved;

  // every colour chosen for a style, so going back to the style finds it again
  const [remembered, setRemembered] = useState<InvitesDraft["remembered"]>({});
  if (
    data &&
    (remembered[settings.weddingStyle as StyleId] !== settings.weddingPalette ||
      remembered[settings.partyStyle as StyleId] !== settings.partyPalette)
  ) {
    setRemembered({
      ...remembered,
      [settings.weddingStyle]: settings.weddingPalette,
      [settings.partyStyle]: settings.partyPalette,
    });
  }

  // "Da rimandare" compares the hours: once a new one is saved the page counts again, here and in Persone.
  // "Chi viene per primo" is also the order of the names in the menu, which only a refresh reads again.
  // A newer version than the page's: what the partner saved comes WITH the page and asks for nothing.
  const router = useRouter();
  const newOnPage =
    data !== null &&
    !save.saving &&
    settings.version > data.settings.version &&
    (settings.ceremonyTime !== data.settings.ceremonyTime ||
      settings.partyTime !== data.settings.partyTime ||
      settings.firstPartner !== data.settings.firstPartner);
  useEffect(() => {
    if (newOnPage) router.refresh();
  }, [newOnPage, settings.ceremonyTime, settings.partyTime, settings.firstPartner, router]);

  const dirty = dirtyKeys(drafts, texts, coupleCount);
  useUnsavedWarning(dirty.size > 0);

  if (!data) return null;
  return {
    event,
    setEvent,
    channel,
    setChannel,
    chosen,
    setChosen,
    drafts,
    setDraft,
    dirty,
    remembered,
    save,
    sentTest,
    setSentTest,
  };
}
