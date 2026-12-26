import type { GuestCategory } from "@/domain/guests";
import {
  buildInviteContent,
  deadlineLine as replyDeadline,
  resolveText,
  type InviteContent,
  type InviteEvent,
  type Placeholder,
} from "@/domain/invites";
import type { InvitesData } from "@/features/invites/data";
import { todayInRome, type PlainDate } from "@/lib/dates/plain-date";
import type { SharedPrevious } from "./constants";

/**
 * What a send of the invitation is made of (FEAT-2026-026, T11b), pure: which invitation a recipient gets, the
 * message that goes with it and what is missing. The sheets only draw it (BR4, BR5, BR6, BR16).
 */

/** `previous` of `rsvp_mark_shared`, handed back whole to `rsvp_unmark_shared`: with the mark it also has these two. */
export type SharedWhole = SharedPrevious;

export type SendGuest = Readonly<{
  id: string;
  firstName: string;
  category: GuestCategory;
  partyOnly?: boolean;
}>;

/** What the page of the guests hands to the sheets (`invites` prop of the screen, plus the live people). */
export type InviteSendSource = Readonly<{
  data: InvitesData;
  partnerA: string | null;
  partnerB: string | null;
  guests: readonly SendGuest[];
  /** False = the database has no "Inviti mandati" yet: every send is the one of release 2, and there is no video. */
  archive?: boolean;
}>;

export type SendPlan =
  /** Today's send: link and message, no mark (BR4: no partner has a name; or nobody to name). */
  | Readonly<{ kind: "plain"; why: "no_couple" | "no_people" }>
  /** The couple's message uses a value that is missing now: nothing is sent until it is fixed (BR5). */
  | Readonly<{
      kind: "blocked";
      event: InviteEvent;
      content: InviteContent;
      missing: Placeholder[];
    }>
  | Readonly<{
      kind: "invite";
      event: InviteEvent;
      content: InviteContent;
      /**
       * The couple's chat text (or the default), placeholders filled, no link yet; in a mixed invitation with
       * the line about the party as last line. The couple may edit it for this send: the link is added after.
       */
      chat: string;
      /** Mixed invitation: the party's card too (the preview shows both). */
      party: InviteContent | null;
    }>;

/** Brief, BR5: the line a mixed invitation adds to the wedding's message. */
export const partyLine = (names: string): string => `C'è anche un invito al party per ${names}.`;

/**
 * The invitation of a recipient. A mixed invitation is the wedding's (the party opens from the link); one with
 * only party people is the party's. Names are those of THAT event, never the group's (BR1).
 */
export function planSend(source: InviteSendSource, memberIds: readonly string[]): SendPlan {
  const byId = new Map(source.guests.map((g) => [g.id, g]));
  // `memberIds` is in the one order of the names (REV2-4): the index in it is each person's position.
  const members = memberIds.flatMap((id, position) => {
    const guest = byId.get(id);
    return guest ? [{ ...guest, position }] : [];
  });
  const atWedding = members.filter((g) => g.partyOnly !== true);
  const event: InviteEvent = atWedding.length > 0 ? "wedding" : "party";
  const partyOnly = members.filter((g) => g.partyOnly === true);
  const { settings, texts } = source.data;
  const build = (e: InviteEvent, list: readonly (SendGuest & { position: number })[]) => {
    const wedding = e === "wedding";
    return buildInviteContent({
      event: e,
      people: list.map((g) => ({ firstName: g.firstName, category: g.category, position: g.position })),
      partner1: source.partnerA,
      partner2: source.partnerB,
      first: settings.firstPartner,
      date: source.data.date,
      time: wedding ? settings.ceremonyTime : settings.partyTime,
      place: source.data.place,
      style: wedding ? settings.weddingStyle : settings.partyStyle,
      palette: wedding ? settings.weddingPalette : settings.partyPalette,
      music: wedding ? settings.weddingMusic : settings.partyMusic,
      texts: { phrase: texts[e].phrase.value },
    });
  };
  const content = build(event, event === "wedding" ? atWedding : members);
  if (!content) return { kind: "plain", why: "no_couple" };
  if (content.names.length === 0) return { kind: "plain", why: "no_people" };
  const chat = resolveText(
    event,
    "chat",
    texts[event].chat.value,
    content.values,
    content.couple.length,
  );
  if (!chat.ok) return { kind: "blocked", event, content, missing: chat.missing };
  const mixed = event === "wedding" && partyOnly.length > 0;
  const party = mixed ? build("party", partyOnly) : null;
  return {
    kind: "invite",
    event,
    content,
    chat: party ? `${chat.text}\n${partyLine(party.namesText)}` : chat.text,
    party,
  };
}

/** BR6: the link always comes from the app, after the couple's text; "Risposte entro il 12 giugno." while it holds. */
export function inviteMessage(
  chat: string,
  url: string,
  deadline: PlainDate | null,
  now: Date,
): string {
  const reply = deadline ? replyDeadline(deadline, todayInRome(now)) : null;
  return [chat, url, ...(reply ? [reply] : [])].join("\n");
}

/** "{nomi}, {data}": the placeholders of a blocked text, as the couple wrote them. */
export const missingText = (missing: readonly Placeholder[]): string =>
  `Il messaggio usa ${missing.join(", ")}, che ora manca. Toglilo o aggiungi il dato in Messaggi: finché non lo fai, non parte nulla.`;

export const NO_COUPLE_NOTE =
  "Senza il nome di almeno uno sposo l'invito non c'è: il link apre la pagina di oggi.";
export const PLACE_NOT_CHOSEN =
  'Il luogo non è ancora scelto: chi apre il link vedrà "Luogo da confermare".';
/** The answer of the mark is lost: the link may or may not open the invitation now (SEC2-4). */
export const MARK_UNSURE =
  "Non riusciamo a dire se l'invito è aperto. Controlla la connessione e riprova.";

/** How long the answer of a mark is waited for before it counts as lost. */
export const MARK_WAIT_MS = 15_000;

/** What came back from a mark: written, refused (with the link gone or not), or no answer we can trust. */
export type MarkReply =
  { kind: "ok"; previous: SharedWhole } | { kind: "refused"; gone: boolean } | { kind: "lost" };

/**
 * One request of the mark. A network error or silence past `MARK_WAIT_MS` is `lost`, NOT a refusal: the mark may
 * be written. `onLate` hears of a success that arrives after the wait, so the screen can catch up.
 */
export function askMark(
  call: () => Promise<{ ok: true; data: { previous: SharedWhole } } | { ok: false; code: string }>,
  isGone: (code: string) => boolean,
  onLate: (previous: SharedWhole) => void,
): Promise<MarkReply> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      settled = true;
      resolve({ kind: "lost" });
    }, MARK_WAIT_MS);
    call().then(
      (result) => {
        if (settled) {
          if (result.ok) onLate(result.data.previous);
          return;
        }
        settled = true;
        clearTimeout(timer);
        resolve(
          result.ok
            ? { kind: "ok", previous: result.data.previous }
            : { kind: "refused", gone: isGone(result.code) },
        );
      },
      () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ kind: "lost" });
      },
    );
  });
}

export const COPY_COUNTS =
  "Anche Copia link conta come invio: da quel momento il link apre l'invito.";
export const OLD_LINK_NOTE = "Ha il link di prima: mandandogli l'invito vedrà l'invito animato.";
