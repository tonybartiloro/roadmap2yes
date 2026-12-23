"use server";

import { z } from "zod";
import { sameCard } from "@/domain/invites/sent";
import type { Db } from "@/features/guests/data";
import { getNow } from "@/lib/clock";
import { createClient } from "@/lib/supabase/server";
import { loadLatestSent } from "../sent-data";
import type { EmailBlocked } from "./answer";
import { composeEmail } from "./compose";
import type { PreviewReply } from "./preview";
import { cardShape } from "./request";
import { seenMark } from "./seen";

/**
 * "Anteprima email" (FEAT-2026-026, T28, AC13): session from the cookies, shape check, then the same composition as the
 * send, with the USER'S client. It only reads, it works with the emails off, and nothing is logged.
 */

const input = z.object(cardShape).strict();
const blocked = (answer: EmailBlocked): PreviewReply => ({ ok: false, answer });

export async function previewInviteEmailAction(raw: unknown): Promise<PreviewReply> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return blocked({ kind: "stop", why: "bad_request" });
  const card = parsed.data;
  const db = (await createClient()) as unknown as Db;
  const { data } = await db.auth.getClaims();
  if (!data?.claims?.sub) return blocked({ kind: "stop", why: "session" });

  const composed = await composeEmail(db, card, await getNow());
  if (!composed.ok) return blocked(composed.answer);
  const latest = await loadLatestSent(db);
  if (!latest.ok) return blocked({ kind: "stop", why: "unavailable" });

  // as `invite_email_claim` does: after "Manda solo il messaggio" nothing is out of date
  const { part, content, words, to, render } = composed.email;
  const before = latest.copies.find((copy) => copy.id === latest.byGuest[card.guestId]);
  const updated =
    before !== undefined &&
    before.channel !== "message" &&
    !sameCard(before, { ...part, event: card.event, names: part.people.map((p) => p.first_name) });
  const { subject, html } = render(updated);
  return { ok: true, data: { to, seen: seenMark(words, to), fromName: content.coupleText, subject, html } };
}
