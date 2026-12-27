import {
  READABLE_NAMES,
  buildInviteContent,
  defaultText,
  resolveText,
  type InviteContent,
  type InviteEvent,
  type MusicId,
  type Placeholder,
} from "@/domain/invites";
import type { ActionResult } from "@/features/decisions/types";
import { inviteMessage, MARK_WAIT_MS, partyLine, type SendPlan } from "@/features/rsvp/invite-send";
import type { PlainDate } from "@/lib/dates/plain-date";

/**
 * What "Manda l'invito" is made of (FEAT-2026-026, T19), pure: from the answer of `invite_prepare` to the card, the
 * message and what gets archived. The sheet draws ONLY from here, so what is marked is what was drawn (ADR-0013).
 */

/** One card as `invite_prepare` gives it, and as `invite_mark_sent` takes it back. */
export type DrawnPart = Readonly<{
  event: InviteEvent;
  style: string;
  palette: number;
  couple: string[];
  date: string | null;
  time: string | null;
  place: string | null;
  /** From the server null = the default one; going back it is always the one that was drawn. */
  phrase: string | null;
  people: { id: string; first_name: string }[];
  hash?: string;
}>;
export type Drawn = Readonly<{ wedding: DrawnPart | null; party: DrawnPart | null }>;

/** The last send of a link that left a copy. */
export type LastSent = Readonly<{
  id: string;
  sentAt: string;
  /** Sent by whoever is looking. */
  mine: boolean;
  /** The "Condiviso il" of the link is this one: "Annulla" makes sense. */
  current: boolean;
}>;

export type PreparedInvite = Readonly<{
  /** Both null = no partner has a name (BR4). */
  drawn: Drawn;
  /** The couple's chat text by event; null = the default. */
  chat: Readonly<Record<InviteEvent, string | null>>;
  /** Of the opening. Beside the cards and not in them: it is not part of what was sent. */
  music?: Readonly<Record<InviteEvent, MusicId | null>>;
  url: string;
  /** The link opens the invitation already. */
  opens: boolean;
  /** Shared before the invitation existed, and not sent as one since. */
  oldLink: boolean;
  last: LastSent | null;
}>;

export type SheetPlan = Readonly<{
  plan: SendPlan;
  /** What goes back to `invite_mark_sent`. */
  drawn: Drawn;
  /** The message as a template, without names; the link is not in it yet. */
  template: string;
  /** Values the couple's phrase needs and are missing now: no video (BR5). */
  phraseMissing: Placeholder[];
}>;

const NO_PLAN: SendPlan = { kind: "plain", why: "no_couple" };

function card(
  part: DrawnPart,
  music: MusicId | null | undefined,
): { content: InviteContent; part: DrawnPart; missing: Placeholder[] } | null {
  const content = buildInviteContent({
    event: part.event,
    // the server's order is the order
    people: part.people.map((p, position) => ({ firstName: p.first_name, category: "adult", position })),
    partner1: part.couple[0] ?? null,
    partner2: part.couple[1] ?? null,
    date: part.date,
    time: part.time,
    place: part.place,
    style: part.style,
    palette: part.palette,
    music,
    texts: { phrase: part.phrase },
  });
  if (!content) return null;
  const phrase = resolveText(part.event, "phrase", part.phrase, content.values, content.couple.length);
  // the same choice `buildInviteContent` makes: the couple's phrase, or the default when it cannot be filled
  const used = phrase.ok && part.phrase ? part.phrase : defaultText(part.event, "phrase", content.couple.length);
  return { content, part: { ...part, phrase: used }, missing: phrase.ok ? [] : phrase.missing };
}

export function planPrepared({
  drawn,
  chat,
  music,
}: Pick<PreparedInvite, "drawn" | "chat" | "music">): SheetPlan {
  const wedding = drawn.wedding && card(drawn.wedding, music?.wedding);
  const party = drawn.party && card(drawn.party, music?.party);
  const main = wedding ?? party;
  if (!main) return { plan: NO_PLAN, drawn, template: "", phraseMissing: [] };
  const { content } = main;
  const mixed = wedding && party ? party.content : null;
  const base = {
    drawn: { wedding: wedding?.part ?? null, party: party?.part ?? null },
    phraseMissing: main.missing,
  };
  const couple = content.couple.length;
  const text = resolveText(content.event, "chat", chat[content.event], content.values, couple);
  if (!text.ok) {
    return { ...base, plan: { kind: "blocked", event: content.event, content, missing: text.missing }, template: "" };
  }
  const template = chat[content.event] || defaultText(content.event, "chat", couple);
  return {
    ...base,
    plan: {
      kind: "invite",
      event: content.event,
      content,
      chat: mixed ? `${text.text}\n${partyLine(mixed.namesText)}` : text.text,
      party: mixed,
    },
    template: mixed ? `${template}\n${partyLine("{nomi_party}")}` : template,
  };
}

/** Names on the fullest card: over `READABLE_NAMES` they get small. */
export const namesCount = (plan: SendPlan): number =>
  plan.kind === "plain"
    ? 0
    : Math.max(plan.content.names.length, plan.kind === "invite" ? (plan.party?.names.length ?? 0) : 0);
export const hasLongNames = (count: number): boolean => count > READABLE_NAMES;

/** Longest text by hand: with the link's place and the deadline it stays under the 2000 of the archive. */
export const MAX_MESSAGE = 1800;
const CONTROL = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const LONE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
/** What the database would refuse is taken away here: a refusal would come after the message has left. */
export const cleanBody = (raw: string): string =>
  raw
    .replace(/\r\n|[\r\u2028\u2029\u0085]/g, "\n")
    .replace(/\t/g, " ")
    .replace(CONTROL, "")
    .replace(LONE, "");

/** An address of an answer page inside the text: the archive never keeps one (BR12). */
const hasGuestLink = (text: string): boolean => /(\/|%2f)rsvp(\/|%2f)[a-z0-9_-]{8,}/i.test(text);

/**
 * Why this cannot leave, or null: the same check as the database (`invite_message_clean` and the phrase in
 * `invite_mark_sent`), made before, because a refusal would come after the message has left (REV3-15).
 */
export function guestLinkText(body: string, drawn?: Drawn): string | null {
  if (hasGuestLink(body)) return GUEST_LINK;
  const phrase = (drawn?.wedding ?? drawn?.party)?.phrase;
  return phrase && hasGuestLink(phrase) ? PHRASE_LINK : null;
}

export type SentMessage = Readonly<{
  /** What leaves. */
  text: string;
  /** What is archived: `{link}` for the address, the template as long as nobody touched the text. */
  archived: { message: string } | { messageText: string };
}>;

/** "Copia link": the address alone is what leaves. */
export const LINK_ONLY: SentMessage["archived"] = { message: "{link}" };

export function messageOf(input: {
  chat: string;
  template: string;
  /** The text on screen; the same as `chat` = not touched. */
  body: string;
  url: string;
  deadline: PlainDate | null;
  now: Date;
}): SentMessage {
  const { deadline, now } = input;
  const body = cleanBody(input.body);
  const whole = (text: string, link: string) => inviteMessage(text, link, deadline, now).trimStart();
  return {
    text: whole(body, input.url),
    archived:
      body === cleanBody(input.chat)
        ? { message: whole(cleanBody(input.template), "{link}") }
        : { messageText: whole(body, "{link}") },
  };
}

// ---------------------------------------------------------------- answers

/** `lost`: nobody can tell whether it was written. It is NOT a refusal (SEC2-4). */
export type Reply<T> =
  | Readonly<{ kind: "ok"; data: T }>
  | Readonly<{ kind: "refused"; code: string }>
  | Readonly<{ kind: "lost" }>;

/** Like `askMark`, for any action. `onLate` hears of a success that comes after the wait. */
export function ask<T>(
  call: () => Promise<ActionResult<T>>,
  onLate?: (data: T) => void,
): Promise<Reply<T>> {
  return new Promise((resolve) => {
    let waiting = true;
    const settle = (reply: Reply<T>) => {
      waiting = false;
      clearTimeout(timer);
      resolve(reply);
    };
    const timer = setTimeout(() => settle({ kind: "lost" }), MARK_WAIT_MS);
    call().then(
      (result) => {
        if (!waiting) {
          if (result.ok) onLate?.(result.data);
        } else if (result.ok) settle({ kind: "ok", data: result.data });
        // the server lost the database: the write may have gone through
        else settle(result.code === "unreachable" ? { kind: "lost" } : { kind: "refused", code: result.code });
      },
      () => waiting && settle({ kind: "lost" }),
    );
  });
}

// ---------------------------------------------------------------- words

/** After "Annulla" on a link that was open before that send: a video downloaded earlier, perhaps never sent. */
export const STILL_OPEN = "Il link apre ancora l'invito: per chiuderlo usa Nuovo link.";
export const PHRASE_LINK =
  "Nella frase dell'invito c'è un link: toglilo nella scheda Inviti, sotto Cosa c'è scritto, poi manda l'invito.";
export const GUEST_LINK = "Nel testo c'è già un link: toglilo, lo aggiunge l'app alla fine.";

/** After these the card on screen is not the invitation any more: draw it again. */
const CHANGED: ReadonlySet<string> = new Set([
  "invite_changed",
  "invalid_drawn",
  "no_couple",
  "link_not_found",
  "link_not_working",
  "link_expired",
]);
export const isChanged = (code: string): boolean => CHANGED.has(code);
/** Asking again would get the same answer. */
export const isFinal = (code: string): boolean =>
  isChanged(code) || ["too_many_sent", "invalid_message", "forbidden", "session", "not_migrated"].includes(code);

/** What the couple reads when the mark was refused; `opens`: the link opened the invitation before this send. */
export function refusedText(code: string, opens: boolean): string {
  const link = opens ? "Il link apre comunque l'invito." : "Il link apre ancora la pagina di prima, non l'invito.";
  if (code === "too_many_sent") {
    return `Avete già 5000 inviti in archivio, il massimo: questo non l'ho segnato come mandato. ${link}`;
  }
  if (isChanged(code)) {
    return `Nel frattempo l'invito è cambiato: non l'ho segnato come mandato. ${link} Controllalo qui sopra e mandalo di nuovo.`;
  }
  if (code === "forbidden") return `Non hai il permesso di mandare gli inviti. ${link}`;
  if (code === "session") return "La sessione è scaduta. Entra di nuovo: l'invito non è segnato come mandato.";
  return `Non sono riuscito a segnare l'invito come mandato. ${link}`;
}
