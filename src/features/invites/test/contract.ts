import type { InviteContent, InviteEvent, MusicId, PaletteNumber, StyleId } from "@/domain/invites";
import type { EditableText } from "../data";

/**
 * "Manda una prova" (FEAT-2026-030): what the sheet, the server action and `POST /api/inviti/prova` say to each other.
 * Types and constants only, shared with the browser: no server code here.
 */

/** What is on screen: the server never takes a name from here, it reads them from `guestIds` of the wedding. */
export type TestScreen = Readonly<{
  event: InviteEvent;
  style: StyleId;
  palette: PaletteNumber;
  time: string | null;
  music: MusicId | null;
  first: 1 | 2;
  /** null = the default text. */
  texts: Readonly<Record<EditableText, string | null>>;
  /** null = sample names. */
  guestIds: readonly string[] | null;
}>;

export type TestBlocked = Readonly<{ why: "no_date" } | { why: "text"; field: EditableText; message: string }>;

type Ready<T> = ({ ok: true } & T) | { ok: false; blocked: TestBlocked };

export type PreparedTest = Readonly<{
  content: InviteContent;
  url: string;
  expiresAt: string;
  ownEmail: string | null;
  /** One line about the parts of the wedding page a guest does not get yet (FEAT-2026-039); null = none. */
  pageHint: string | null;
  /** `words` = the message without the link, for Telegram. */
  chat: Ready<{ text: string; words: string }>;
  email: Ready<{ ticket: string; from: string; subject: string; html: string }>;
}>;

export type PrepareTestResult =
  | { ok: true; test: PreparedTest }
  | { ok: false; why: "session" | "forbidden" | "no_couple" | "too_many_names" | "changed" | "unavailable" };

/** `POST /api/inviti/prova`, multipart `{ ticket, to, gif }`. */
export type TestEmailReply =
  | { kind: "sent" }
  | { kind: "uncertain" }
  | {
      kind: "refused";
      why:
        | "session"
        | "forbidden"
        | "address"
        | "limit"
        | "off"
        | "expired"
        | "bad_request"
        | "too_big"
        | "rejected"
        | "unavailable";
    };
