import type { EmailField, EmailKind, ResolvedTexts, TextReason } from "@/domain/email-texts";
import type { ActionFailure, ConflictInfo } from "@/features/decisions/types";

/**
 * Contracts of "Testi delle email" (FEAT-2026-020 T9), frozen for T10 (list, preview) and T11 (form).
 * Plain JSON only: these types cross the server/client boundary.
 */
export type { EmailField, EmailKind, ResolvedTexts, TextReason };

/** The 4 couple-editable emails plus the 2 security notices, which are preview only. */
export const PREVIEW_ONLY_KINDS = ["temp_code", "email_changed"] as const;
export type PreviewKind = EmailKind | (typeof PREVIEW_ONLY_KINDS)[number];

/** What the form holds (raw, not yet normalised). Same shape as the resolved texts: `subject` is null for the reminder. */
export type Draft = ResolvedTexts;

export type InvalidField = { field: EmailField; reason: TextReason; token?: string };

/** One email of the list: the texts in use (defaults filled in) and who saved them. */
export type EmailTextItem = {
  kind: EmailKind;
  /** `null` = no row saved yet (the first save is an INSERT). */
  version: number | null;
  texts: ResolvedTexts;
  /** At least one SAVED field differs from its default (also decides whether "ripristino" exists). */
  modified: boolean;
  updatedBy: "me" | "partner" | null;
  /** ISO instant of the last save, `null` without a row. */
  updatedAt: string | null;
};

export type EmailTextsSnapshot = {
  /** `false` = the table is not there yet (old schema): defaults only, saving is not available. */
  ready: boolean;
  /** `false` = no `email_texts/read` (a "su invito" panel). Only meaningful when `ready` is true. */
  allowed: boolean;
  /** Always the 4 editable kinds, in `EMAIL_KINDS` order. */
  items: EmailTextItem[];
  /** The other partner has signed in (B4: the invite is no longer sent). */
  partnerJoined: boolean;
  /** `null` = no name known: use the fallback of `copy.ts` (`partnerLabel`). */
  partnerName: string | null;
};

export type SaveInput = {
  kind: EmailKind;
  /** The version the user was looking at; `null` = no row yet. */
  version: number | null;
  subject: string | null;
  greeting: string;
  body: string;
};

/** `version` is `null` only when nothing was written because no row exists and every field is a default. */
export type SaveData = { version: number | null; written: boolean; texts: ResolvedTexts };

/**
 * `conflict.current` = `{ subject, greeting, body, version }` with the RESOLVED texts (the dialog shows the default,
 * never "—"). The failure and conflict arms are the ones of `VersionedResult`, so `useConflict`-style code can read them.
 */
export type SaveResult =
  | { ok: true; data: SaveData }
  | { ok: false; code: "invalid"; message: string; invalid: InvalidField[] }
  | { ok: false; code: "conflict"; message: string; conflict: ConflictInfo }
  | ActionFailure;

/** "Mandami una prova": `to` is the signed-in person's own address, the only possible recipient. */
export type SendTestResult =
  | { ok: true; to: string; invalid: InvalidField[] }
  | { ok: false; reason: "session" | "off" | "forbidden" | "error" };

export type PreviewResult =
  | { ok: true; subject: string; html: string; invalid: InvalidField[] }
  | { ok: false; reason: "session" | "error" };
