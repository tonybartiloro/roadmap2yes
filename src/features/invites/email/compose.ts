import "server-only";
import { z } from "zod";
import {
  buildInviteContent,
  deadlineLine,
  defaultText,
  resolveText,
  type InviteContent,
  type InviteEvent,
} from "@/domain/invites";
import type { Db } from "@/features/guests/data";
import { getLinkUrl } from "@/features/rsvp/data";
import { quotedDeadline } from "@/features/rsvp/view";
import { readRsvpLinkSecret, readSiteUrl } from "@/lib/app-config";
import { todayInRome } from "@/lib/dates/plain-date";
import { renderGuestInvite } from "@/lib/email/templates";
import type { RenderedEmail } from "@/lib/email/types";
import type { EmailBlocked, EmailCard } from "./answer";
import type { SeenWords } from "./seen";

/**
 * The email of ONE card, from the database alone (FEAT-2026-026, T28): the one place both the send and the preview go
 * through, so what is shown is what leaves. Reads only, with the USER'S client.
 */

const part = z.object({
  style: z.string(),
  palette: z.number(),
  couple: z.array(z.string()).min(1).max(2),
  date: z.string().nullable(),
  time: z.string().nullable(),
  place: z.string().nullable(),
  phrase: z.string().nullable(),
  people: z.array(z.object({ id: z.guid(), first_name: z.string() })).min(1),
  hash: z.string(),
});
type Part = z.infer<typeof part>;
const prepared = z.object({ wedding: part.nullable(), party: part.nullable() });

export type ComposedEmail = Readonly<{
  part: Part;
  content: InviteContent;
  /** What it says and is not in the hash of the card, and where it goes: `seenMark`. */
  words: SeenWords;
  /** The address of now; null = none. */
  to: string | null;
  /** Without names, as the reservation keeps them. */
  templates: Readonly<{ subject: string; message: string; phrase: string }>;
  /** `updated`: the last invitation she got said something else (BR11). */
  render(updated: boolean): RenderedEmail;
}>;

type DbError = { code?: string; message?: string; details?: string };
const NOT_MIGRATED = new Set(["42P01", "42883", "PGRST202", "PGRST205"]);

/** An error of the database functions as an answer: codes only, never its text. */
export function blockedBy(error: DbError, event: InviteEvent): EmailBlocked {
  if (error.code === "42501") return { kind: "stop", why: "forbidden" };
  if (error.code && NOT_MIGRATED.has(error.code)) return { kind: "stop", why: "not_migrated" };
  if (error.code === "P0001") {
    switch (error.message) {
      case "link_not_found":
      case "link_not_working":
        return { kind: "skip", why: "link" };
      case "too_many_people":
        return { kind: "skip", why: "too_many_people" };
      case "no_couple":
        return { kind: "stop", why: "no_couple" };
      case "too_many_sent":
        return { kind: "stop", why: "archive_full" };
      case "invalid_text": {
        const [field, invalid = "invalid"] = (error.details ?? "").split(":");
        if (field === "phrase" || field === "subject" || field === "email") {
          return { kind: "stop", why: "text", event, field, missing: [], invalid };
        }
      }
    }
  }
  return { kind: "stop", why: "unavailable" };
}

const blocked = (answer: EmailBlocked) => ({ ok: false, answer }) as const;
const unavailable = blocked({ kind: "stop", why: "unavailable" });

export async function composeEmail(
  db: Db,
  card: EmailCard,
  now: Date,
): Promise<{ ok: true; email: ComposedEmail } | { ok: false; answer: EmailBlocked }> {
  const { linkId, event, guestId, hash } = card;
  // first: it checks guests/write and that the link is of this wedding
  const cards = await db.rpc("invite_prepare", { p_link_id: linkId, p_now: now.toISOString() });
  if (cards.error) return blocked(blockedBy(cards.error, event));
  const both = prepared.safeParse(cards.data);
  if (!both.success) return unavailable;
  if (!both.data.wedding && !both.data.party) return blocked({ kind: "stop", why: "no_couple" });
  const drawn = both.data[event];
  // the data changed while the animation was being drawn: the old one does not leave (AC14)
  if (!drawn || drawn.hash !== hash || !drawn.people.some((p) => p.id === guestId)) {
    return blocked({ kind: "skip", why: "changed" });
  }
  if (drawn.date === null) return blocked({ kind: "stop", why: "no_date" }); // BR4

  let secret: string;
  let siteUrl: string;
  try {
    secret = readRsvpLinkSecret();
    siteUrl = readSiteUrl();
  } catch {
    return unavailable;
  }
  const [url, texts, settings, guest] = await Promise.all([
    getLinkUrl(db, { secret, siteUrl, linkId }),
    db.from("invite_texts").select("field, value").eq("event", event).in("field", ["subject", "email"]),
    db.from("rsvp_settings").select("responses_until").maybeSingle(),
    db.from("guests").select("email").eq("id", guestId).maybeSingle(),
  ]);
  if (texts.error || settings.error || guest.error) return unavailable;
  if (!url.ok) {
    return url.code === "stale" || url.code === "link_not_found" ? blocked({ kind: "skip", why: "link" }) : unavailable;
  }

  if (!guest.data) return blocked({ kind: "skip", why: "changed" });

  const content = buildInviteContent({
    event,
    // the order of the server is the order
    people: drawn.people.map((p, position) => ({ firstName: p.first_name, category: "adult", position })),
    partner1: drawn.couple[0] ?? null,
    partner2: drawn.couple[1] ?? null,
    date: drawn.date,
    time: drawn.time,
    place: drawn.place,
    style: drawn.style,
    palette: drawn.palette,
    texts: { phrase: drawn.phrase },
  });
  if (!content) return blocked({ kind: "stop", why: "no_couple" });

  const custom = {
    phrase: drawn.phrase,
    subject: texts.data.find((t) => t.field === "subject")?.value,
    email: texts.data.find((t) => t.field === "email")?.value,
  };
  // the email never names a day after the answers close; `words` below keeps the stored one (`seenMark`)
  const responsesUntil = quotedDeadline(settings.data?.responses_until, drawn.date);
  const made = emailOfCard({ content, custom, responsesUntil, url: url.data.url, now });
  if (!made.ok) return blocked(made.answer);
  return {
    ok: true,
    email: {
      part: drawn,
      content,
      words: { subject: custom.subject, email: custom.email, responsesUntil: settings.data?.responses_until },
      to: guest.data.email?.trim() || null,
      templates: made.templates,
      render: made.render,
    },
  };
}

/**
 * The pure part, shared with "Manda una prova" (FEAT-2026-030): from the card and the couple's texts to the email.
 * `subjectPrefix` is the "[Prova] " of a test.
 */
export function emailOfCard(input: {
  content: InviteContent;
  /** Empty = the default text. */
  custom: Readonly<{ phrase?: string | null | undefined; subject?: string | null | undefined; email?: string | null | undefined }>;
  responsesUntil: string | null | undefined;
  url: string;
  now: Date;
  subjectPrefix?: string;
}):
  | { ok: true; templates: ComposedEmail["templates"]; render: ComposedEmail["render"] }
  | { ok: false; answer: Extract<EmailBlocked, { why: "text" }> } {
  const { content, custom } = input;
  const { event } = content;
  const couple = content.couple.length;
  const filled = { phrase: "", subject: "", email: "" };
  for (const field of ["phrase", "subject", "email"] as const) {
    const text = resolveText(event, field, custom[field], content.values, couple);
    // BR5: the page falls back to the default text, an email does not leave
    if (!text.ok) return { ok: false, answer: { kind: "stop", why: "text", event, field, missing: text.missing, invalid: null } };
    filled[field] = text.text;
  }
  return {
    ok: true,
    templates: {
      subject: custom.subject || defaultText(event, "subject", couple),
      message: custom.email || defaultText(event, "email", couple),
      phrase: custom.phrase || defaultText(event, "phrase", couple),
    },
    render: (updated) =>
      renderGuestInvite({
        content,
        subject: (input.subjectPrefix ?? "") + filled.subject,
        body: filled.email,
        deadline: deadlineLine(input.responsesUntil, todayInRome(input.now)),
        url: input.url,
        updated,
      }),
  };
}
