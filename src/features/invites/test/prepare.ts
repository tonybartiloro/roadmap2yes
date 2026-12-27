import "server-only";
import { SAMPLE_FAMILY, cleanInviteText, deadlineLine, resolveText, type InviteContent, type InvitePerson } from "@/domain/invites";
import type { Db } from "@/features/guests/data";
import { inviteMessage, missingText } from "@/features/rsvp/invite-send";
import { quotedDeadline } from "@/features/rsvp/view";
import { readSiteUrl } from "@/lib/app-config";
import { todayInRome, type PlainDate } from "@/lib/dates/plain-date";
import { problemText } from "../couple/copy";
import { textTrouble } from "../couple/email-words";
import { PHRASE_LINK, cleanBody, guestLinkText } from "../couple/send-invite";
import { chosenDateAndPlace, readDateAndPlace, type EditableText } from "../data";
import { emailOfCard } from "../email/compose";
import type { PrepareTestResult, PreparedTest, TestBlocked, TestScreen } from "./contract";
import { PAGE_TICKET_MS, sealMailTicket, sealPageTicket, ticketContent, type PageData } from "./ticket";

/**
 * What "Manda una prova" sends, from what is on screen (FEAT-2026-030). It only READS, with the USER'S client: nothing
 * is written, saved or counted. The names are the ones of `guestIds` in the database, never words of the browser.
 */

export const TEST_PATH = "/rsvp/prova/";
const SUBJECT_PREFIX = "[Prova] ";

const failed = (why: Extract<PrepareTestResult, { ok: false }>["why"]): PrepareTestResult => ({ ok: false, why });

type Texts = Readonly<Record<EditableText, { ok: true; value: string | null } | { ok: false; message: string }>>;

export async function prepareTest(
  db: Db,
  screen: TestScreen,
  viewer: Readonly<{ userId: string; email: string | null }>,
  now: Date,
): Promise<PrepareTestResult> {
  try {
    return await prepare(db, screen, viewer, now);
  } catch {
    // never the error: it could carry a name
    return failed("unavailable");
  }
}

async function prepare(
  db: Db,
  screen: TestScreen,
  viewer: Readonly<{ userId: string; email: string | null }>,
  now: Date,
): Promise<PrepareTestResult> {
  const wedding = await db.from("weddings").select("id, theme_id").limit(1).maybeSingle();
  if (wedding.error) return failed("unavailable");
  if (!wedding.data) return failed("forbidden");
  const allowed = await db.rpc("has_permission", { p_wedding_id: wedding.data.id, p_area: "guests", p_action: "write" });
  if (allowed.error) return failed("unavailable");
  if (allowed.data !== true) return failed("forbidden");

  const [partners, decisions, settings, guests] = await Promise.all([
    db.from("wedding_partners").select("slot, first_name"),
    chosenDateAndPlace(db),
    db.from("rsvp_settings").select("responses_until").maybeSingle(),
    screen.guestIds ? db.from("guests").select("*").in("id", [...screen.guestIds]) : null,
  ]);
  if (partners.error || decisions.error || settings.error || guests?.error) return failed("unavailable");

  let people: readonly Pick<InvitePerson, "firstName" | "category">[] = SAMPLE_FAMILY;
  if (screen.guestIds) {
    const byId = new Map((guests?.data ?? []).map((g) => [g.id, g]));
    const found = screen.guestIds.flatMap((id) => {
      const g = byId.get(id);
      // the people of THIS invitation, as `previewOptions` picks them
      const here = g && !g.deleted_at && !g.spouse && (g.party_only === true) === (screen.event === "party");
      return here ? [{ firstName: g.first_name, category: g.category as InvitePerson["category"] }] : [];
    });
    if (found.length === 0 || found.length !== screen.guestIds.length) return failed("changed");
    people = found;
  }

  // the couple as `invite_prepare` writes it on the real card
  const nameOf = (slot: string) => partners.data?.find((p) => p.slot === slot)?.first_name?.trim() ?? "";
  const couple = (screen.first === 2 ? [nameOf("B"), nameOf("A")] : [nameOf("A"), nameOf("B")]).filter((n) => n !== "");
  if (couple.length === 0) return failed("no_couple");

  const { date, location } = await readDateAndPlace(db, decisions.data ?? []);
  const texts = cleanTexts(screen);
  const phrase = texts.phrase.ok ? texts.phrase.value : null;
  const data: PageData = {
    event: screen.event,
    style: screen.style,
    palette: screen.palette,
    people,
    couple,
    date,
    time: screen.time,
    music: screen.music,
    location: location ? { name: location.title, comune: location.comune } : null,
    phrase,
    responsesUntil: quotedDeadline(settings.data?.responses_until, date),
    themeId: wedding.data.theme_id,
    // the user's own wedding (RLS): the test page reads what that one shows
    weddingId: wedding.data.id,
  };
  const content = ticketContent(data);
  if (!content) return failed("no_couple");
  const ticket = sealPageTicket(data, now);
  if (ticket === null) return failed("too_many_names");
  const url = `${readSiteUrl()}${TEST_PATH}${ticket}`;

  return {
    ok: true,
    test: {
      content,
      url,
      expiresAt: new Date(now.getTime() + PAGE_TICKET_MS).toISOString(),
      ownEmail: viewer.email,
      pageHint: await pageHintOf(db, screen.event),
      chat: chatOf(content, texts, url, data.responsesUntil, now),
      email: emailOf(content, texts, url, data.responsesUntil, viewer.userId, now),
    },
  };
}

const LIST = new Intl.ListFormat("it-IT", { style: "long", type: "conjunction" });

/**
 * "Nella prova non si vedono: mappa e programma." for what a guest of this event would miss, by the rules of the guest
 * page; null = nothing missing, or not readable (database of before).
 */
async function pageHintOf(db: Db, event: TestScreen["event"]): Promise<string | null> {
  try {
    const [parts, images, settings, moments] = await Promise.all([
      db.from("wedding_page_parts").select("part, visible, body, colours, place_confirmed, drawn:map->v"),
      db.from("wedding_page_images").select("slot"),
      db.from("programme_settings").select("visible").maybeSingle(),
      db.from("programme_moments").select("audience").is("deleted_at", null),
    ]);
    if (parts.error || images.error || settings.error || moments.error) return null;
    const on = (part: string) => parts.data.find((row) => row.part === part && row.visible);
    const place = on("place");
    const dress = on("dress");
    const missing = [
      // not there, or saved for another location: the address goes too
      !place?.body || place.place_confirmed === false ? "luogo" : null,
      place?.body && place.place_confirmed !== false && place.drawn == null ? "mappa" : null,
      settings.data?.visible && moments.data.some((m) => m.audience === "all" || m.audience === event)
        ? null
        : "programma",
      on("story")?.body ? null : "storia",
      dress && (dress.body || dress.colours) ? null : "vestiti",
      on("cover") && images.data.some((i) => i.slot === "cover") ? null : "foto in alto",
    ].filter((name) => name !== null);
    if (missing.length === 0) return null;
    const verb = missing.length > 1 || missing[0] === "vestiti" ? "vedono" : "vede";
    return `Nella prova non si ${verb}: ${LIST.format(missing)}.`;
  } catch {
    return null;
  }
}

/** The four texts as the save would take them, or why it would not. */
function cleanTexts(screen: TestScreen): Texts {
  const one = (field: EditableText): Texts[EditableText] => {
    const result = cleanInviteText(field, screen.texts[field] ?? "");
    if (result.ok) return result;
    const message =
      field === "chat"
        ? problemText(result, field)
        : textTrouble({ event: screen.event, field, missing: [], invalid: result.reason }).text;
    return { ok: false, message };
  };
  return { phrase: one("phrase"), chat: one("chat"), subject: one("subject"), email: one("email") };
}

const textBlocked = (field: EditableText, message: string): { ok: false; blocked: TestBlocked } => ({
  ok: false,
  blocked: { why: "text", field, message },
});

/** The message without the date: a link is enough in a chat. */
function chatOf(
  content: InviteContent,
  texts: Texts,
  url: string,
  responsesUntil: string | null,
  now: Date,
): PreparedTest["chat"] {
  // the phrase is on the page behind the link and in the video: the default one is not what was asked for
  if (!texts.phrase.ok) return textBlocked("phrase", texts.phrase.message);
  if (!texts.chat.ok) return textBlocked("chat", texts.chat.message);
  const text = resolveText(content.event, "chat", texts.chat.value, content.values, content.couple.length);
  if (!text.ok) return textBlocked("chat", missingText(text.missing));
  const body = cleanBody(text.text);
  const link = guestLinkText(body);
  if (link) return textBlocked("chat", link);
  if (texts.phrase.value && guestLinkText(texts.phrase.value)) return textBlocked("phrase", PHRASE_LINK);
  const reply = deadlineLine(responsesUntil, todayInRome(now));
  return {
    ok: true,
    text: inviteMessage(body, url, responsesUntil as PlainDate | null, now).trimStart(),
    words: [body, ...(reply ? [reply] : [])].join("\n").trimStart(),
  };
}

function emailOf(
  content: InviteContent,
  texts: Texts,
  url: string,
  responsesUntil: string | null,
  userId: string,
  now: Date,
): PreparedTest["email"] {
  if (!content.dateKnown) return { ok: false, blocked: { why: "no_date" } };
  const custom = { phrase: null as string | null, subject: null as string | null, email: null as string | null };
  for (const field of ["phrase", "subject", "email"] as const) {
    const text = texts[field];
    if (!text.ok) return textBlocked(field, text.message);
    // the private address of a guest: the send refuses it (BR12)
    if (text.value && guestLinkText(text.value)) {
      return textBlocked(field, textTrouble({ event: content.event, field, missing: [], invalid: "has_link" }).text);
    }
    custom[field] = text.value;
    if (field !== "phrase") continue;
    // before the other texts: "phrase" is what tells the sheet that there is no video either
    const filled = resolveText(content.event, field, text.value, content.values, content.couple.length);
    if (!filled.ok) {
      return textBlocked(field, textTrouble({ event: content.event, field, missing: filled.missing, invalid: null }).text);
    }
  }
  const card = emailOfCard({ content, custom, responsesUntil, url, now, subjectPrefix: SUBJECT_PREFIX });
  if (!card.ok) return textBlocked(card.answer.field, textTrouble(card.answer).text);
  const { subject, html, text } = card.render(false);
  const from = content.coupleText;
  return { ok: true, ticket: sealMailTicket({ subject, html, text, fromName: from }, userId, now), from, subject, html };
}
