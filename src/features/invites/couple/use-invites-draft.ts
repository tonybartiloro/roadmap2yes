"use client";

import type { InviteEvent, PaletteNumber, StyleId } from "@/domain/invites";
import type { EditableText } from "../data";
import type { useInvitesSave } from "./useInvitesSave";

export type DraftKey = `${InviteEvent}.${EditableText}`;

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
}>;
