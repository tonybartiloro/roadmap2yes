"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { PALETTE_NUMBERS, isMusicId } from "@/domain/invites";
import type { ActionFailure, ActionResult } from "@/features/decisions/types";
import { mapDbError, type Db } from "@/features/guests/data";
import { getLinkUrlAction } from "@/features/rsvp/actions";
import { getNow } from "@/lib/clock";
import type { Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import type { LastSent, PreparedInvite } from "./couple/send-invite";

/**
 * Server actions of "Manda l'invito" (FEAT-2026-026, T19): session from the cookies, shape check, then the functions
 * of `20261224100000_invites_sent.sql` with the USER'S client. Those check guests/write and decide everything.
 *
 * PERSONAL DATA RULE: nothing here logs; a failure carries a code and a fixed text, never a name or the message.
 */

const PREPARE_ERROR = "Non sono riuscito a preparare l'invito. Riprova.";
const SEND_ERROR = "Non sono riuscito a segnare l'invito come mandato. Riprova.";
const UNDO_ERROR = "Non sono riuscito ad annullare. Riprova.";
const MESSAGES: Readonly<Record<string, string>> = {
  link_not_found: "Questo link non c'è più. Ho ricaricato la pagina.",
  link_not_working: "Questo link ora non copre nessuno: ricarica la pagina.",
  no_couple: SEND_ERROR,
  invalid_channel: SEND_ERROR,
  invalid_drawn: SEND_ERROR,
  invalid_message: SEND_ERROR,
  invite_changed: SEND_ERROR,
  too_many_sent: SEND_ERROR,
};

const expired: ActionFailure = {
  ok: false,
  code: "session",
  message: "La sessione è scaduta. Entra di nuovo: non hai perso nulla.",
};
const invalid = (message: string): ActionFailure => ({ ok: false, code: "invalid", message });

async function session(): Promise<{ db: Db; userId: string } | null> {
  const db = (await createClient()) as unknown as Db;
  const { data } = await db.auth.getClaims();
  const userId = data?.claims?.sub;
  return userId ? { db, userId } : null;
}

function failure(
  error: { code?: string; message?: string } | null,
  generic: string,
): ActionFailure {
  const code = (error?.message ?? "").trim();
  if (error?.code === "P0001" && Object.hasOwn(MESSAGES, code)) {
    return { ok: false, code, message: MESSAGES[code]! };
  }
  return { ok: false, ...mapDbError(error, generic) };
}

const id = z.guid();
/** Instants are opaque strings (microseconds): checked, never rewritten. */
const instant = z.iso.datetime({ offset: true });
const part = (event: "wedding" | "party") =>
  z.object({
    event: z.literal(event),
    style: z.string().min(1).max(40),
    palette: z.number().int().min(1).max(PALETTE_NUMBERS.length),
    couple: z.array(z.string().min(1).max(200)).min(1).max(2),
    date: z.iso.date().nullable(),
    time: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .nullable(),
    place: z.string().max(1000).nullable(),
    phrase: z.string().max(400).nullable(),
    people: z
      .array(z.object({ id, first_name: z.string().min(1).max(400) }))
      .min(1)
      .max(1000),
    hash: z.string().max(100).optional(),
  });
const drawn = z.object({ wedding: part("wedding").nullable(), party: part("party").nullable() });

const linkInput = z.object({ linkId: id }).strict();
const sentInput = z.object({ sentId: id }).strict();
const markInput = z
  .object({
    linkId: id,
    channel: z.enum(["video", "message"]),
    drawn,
    message: z.string().min(1).max(4000).optional(),
    messageText: z.string().min(1).max(4000).optional(),
    opened: instant.optional(),
  })
  .strict()
  .refine((v) => (v.message === undefined) !== (v.messageText === undefined));

/** `current`: "Condiviso il" of the link is the one this copy wrote (same transaction, same instant). */
async function readLast(
  db: Db,
  userId: string,
  linkId: string,
): Promise<{ last: LastSent | null; opens: boolean; oldLink: boolean } | null> {
  const [link, copy] = await Promise.all([
    db.from("rsvp_links").select("shared_at, invite_at").eq("id", linkId).maybeSingle(),
    db
      .from("sent_invites")
      .select("id, sent_at, sent_by")
      .eq("link_id", linkId)
      .order("mark", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (link.error || copy.error || !link.data) return null;
  const { shared_at: sharedAt, invite_at: inviteAt } = link.data;
  return {
    opens: inviteAt !== null,
    oldLink: sharedAt !== null && inviteAt === null,
    last: copy.data
      ? {
          id: copy.data.id,
          sentAt: copy.data.sent_at,
          mine: copy.data.sent_by === userId,
          current: sharedAt === copy.data.sent_at,
        }
      : null,
  };
}

/** Everything the sheet draws, read together: the cards, the chat text, the address and the last send. */
export async function prepareInviteAction(input: unknown): Promise<ActionResult<PreparedInvite>> {
  const parsed = linkInput.safeParse(input);
  if (!parsed.success) return invalid(PREPARE_ERROR);
  const ctx = await session();
  if (!ctx) return expired;
  const { linkId } = parsed.data;
  // first: it checks guests/write and that the link is of this wedding
  const prepared = await ctx.db.rpc("invite_prepare", {
    p_link_id: linkId,
    p_now: (await getNow()).toISOString(),
  });
  if (prepared.error) return failure(prepared.error, PREPARE_ERROR);
  const cards = drawn.safeParse(prepared.data);
  if (!cards.success) return { ok: false, code: "unknown", message: PREPARE_ERROR };
  const [url, texts, settings, state] = await Promise.all([
    getLinkUrlAction({ linkId }),
    ctx.db.from("invite_texts").select("event, value").eq("field", "chat"),
    // every column: a database without the music yet still answers
    ctx.db.from("invite_settings").select("*").maybeSingle(),
    readLast(ctx.db, ctx.userId, linkId),
  ]);
  if (!url.ok) return url;
  if (texts.error || settings.error || !state)
    return failure(texts.error ?? settings.error, PREPARE_ERROR);
  const musicOf = (id: unknown) => (isMusicId(id) ? id : null);
  const chatOf = (event: string) => texts.data.find((t) => t.event === event)?.value ?? null;
  return {
    ok: true,
    data: {
      drawn: cards.data,
      chat: { wedding: chatOf("wedding"), party: chatOf("party") },
      music: {
        wedding: musicOf(settings.data?.wedding_music),
        party: musicOf(settings.data?.party_music),
      },
      url: url.data.url,
      ...state,
    },
  };
}

/** The mark, "Condiviso" and the copy, together: asked BEFORE the message leaves (BR16). */
export async function markSentAction(
  input: unknown,
): Promise<ActionResult<{ sentId: string; sentAt: string }>> {
  const parsed = markInput.safeParse(input);
  if (!parsed.success) return invalid(SEND_ERROR);
  const ctx = await session();
  if (!ctx) return expired;
  const v = parsed.data;
  const result = await ctx.db.rpc("invite_mark_sent", {
    p_link_id: v.linkId,
    p_channel: v.channel,
    p_drawn: v.drawn as Json,
    p_now: (await getNow()).toISOString(),
    ...(v.message !== undefined ? { p_message: v.message } : {}),
    ...(v.messageText !== undefined ? { p_message_text: v.messageText } : {}),
    ...(v.opened !== undefined ? { p_opened: v.opened } : {}),
  });
  const body = result.data as { sent_id?: unknown; sent_at?: unknown } | null;
  if (result.error || typeof body?.sent_id !== "string" || typeof body.sent_at !== "string") {
    return failure(result.error, SEND_ERROR);
  }
  revalidatePath("/invitati");
  return { ok: true, data: { sentId: body.sent_id, sentAt: body.sent_at } };
}

/** Takes away one send, by its id. `opens`: the link still opens the invitation, for another send. */
export async function unmarkSentAction(
  input: unknown,
): Promise<ActionResult<{ restored: boolean; opens: boolean }>> {
  const parsed = sentInput.safeParse(input);
  if (!parsed.success) return invalid(UNDO_ERROR);
  const ctx = await session();
  if (!ctx) return expired;
  const result = await ctx.db.rpc("invite_unmark_sent", { p_sent_id: parsed.data.sentId });
  const body = result.data as { restored?: unknown; invite_at?: unknown } | null;
  if (result.error || typeof body?.restored !== "boolean") return failure(result.error, UNDO_ERROR);
  revalidatePath("/invitati");
  return { ok: true, data: { restored: body.restored, opens: typeof body.invite_at === "string" } };
}

/**
 * "Scarica il video": the link opens the invitation, "Condiviso" comes later with "L'ho mandato". `mark` goes back as
 * `opened`, so one undo closes the link again.
 */
export async function openInviteAction(input: unknown): Promise<ActionResult<{ mark: string }>> {
  const parsed = linkInput.safeParse(input);
  if (!parsed.success) return invalid(SEND_ERROR);
  const ctx = await session();
  if (!ctx) return expired;
  const result = await ctx.db.rpc("rsvp_open_invite", {
    p_link_id: parsed.data.linkId,
    p_now: (await getNow()).toISOString(),
  });
  if (result.error) return failure(result.error, SEND_ERROR);
  const body = result.data as { previous?: { invite_mark?: unknown } } | null;
  const mark = body?.previous?.invite_mark;
  // answered without a mark: no partner has a name any more (BR4)
  if (typeof mark !== "string") return { ok: false, code: "no_couple", message: SEND_ERROR };
  revalidatePath("/invitati");
  return { ok: true, data: { mark } };
}

/** The last send of a link: after an undo, and to find out what became of a lost answer. */
export async function lastSentAction(
  input: unknown,
): Promise<ActionResult<{ last: LastSent | null; opens: boolean }>> {
  const parsed = linkInput.safeParse(input);
  if (!parsed.success) return invalid(PREPARE_ERROR);
  const ctx = await session();
  if (!ctx) return expired;
  const state = await readLast(ctx.db, ctx.userId, parsed.data.linkId);
  if (!state) return failure(null, PREPARE_ERROR);
  return { ok: true, data: { last: state.last, opens: state.opens } };
}
