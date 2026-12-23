"use server";

import { z } from "zod";
import type { LatestSent } from "@/domain/invites/sent";
import type { ActionFailure, ActionResult } from "@/features/decisions/types";
import type { Db } from "@/features/guests/data";
import type { RsvpLink } from "@/features/rsvp/view";
import { loadEmailState } from "@/lib/email";
import { allPages } from "@/lib/supabase/all-pages";
import { createClient } from "@/lib/supabase/server";
import { loadInvites, type InvitesData } from "../data";
import { loadLatestSent } from "../sent-data";

/**
 * The emails to guests as they are NOW (FEAT-2026-026, T29): the ledger, the links and today's limit, read together.
 * Asked before a run, before resuming one and when an answer was lost: the page may be minutes old, and the partner may
 * be sending too. The USER'S client only reads; nothing is logged.
 */

const READ_ERROR = "Non sono riuscito a leggere che cosa è partito. Riprova.";

export type EmailBoard = Readonly<{
  latest: LatestSent;
  /** The links not revoked: a new one was perhaps created since the page was read. */
  links: readonly Pick<RsvpLink, "id" | "groupId" | "guestId" | "splitId">[];
  /** What the invitation says now, and its words: the page may show older ones. */
  facts: Pick<InvitesData, "date" | "place" | "settings" | "texts"> & Readonly<{ responsesUntil: string | null }>;
  service: "on" | "off" | "unknown";
  /** Emails to guests in the last 24 hours with the service in use, and how many can leave. */
  used: number;
  cap: number;
  /** With the limit reached: when the next one can leave. */
  resumeAt: string | null;
}>;

const failure = (code: string, message: string): ActionFailure => ({ ok: false, code, message });

const usage = z.object({ used: z.number(), cap: z.number(), resume_at: z.string().nullable() });

/** The count of the database, the one the next email would meet: the copies are fewer after a deletion for good. */
async function usedToday(db: Db, service: string, cap: number): Promise<z.infer<typeof usage> | "not_migrated" | null> {
  const { data, error } = await db.rpc("invite_email_usage", { p_service: service, p_cap: cap });
  if (error) return error.code === "PGRST202" || error.code === "42883" ? "not_migrated" : null;
  return usage.safeParse(data).data ?? null;
}

export async function emailBoardAction(): Promise<ActionResult<EmailBoard>> {
  const db = (await createClient()) as unknown as Db;
  const { data } = await db.auth.getClaims();
  if (!data?.claims?.sub) {
    return failure("session", "La sessione è scaduta. Entra di nuovo: quello che è partito resta segnato.");
  }
  const service = await loadEmailState();
  const cap = service.guestDailyCap;
  const [sent, today, links, invites, settings] = await Promise.all([
    loadLatestSent(db),
    service.service ? usedToday(db, service.service, cap) : { used: 0, cap, resume_at: null },
    allPages((from, to) =>
      db.from("rsvp_links").select("id, group_id, guest_id, split_id").is("revoked_at", null).order("id").range(from, to),
    ).catch(() => null),
    loadInvites(db).catch(() => null),
    db.from("rsvp_settings").select("responses_until").maybeSingle(),
  ]);
  if (today === "not_migrated") {
    return failure(today, "Le email agli invitati non sono ancora pronte. Riprova fra qualche minuto.");
  }
  if (!sent.ok || !today || !links || !invites || settings.error) return failure("error", READ_ERROR);
  const { copies, byGuest, emails } = sent;
  const { date, place, settings: look, texts } = invites;
  return {
    ok: true,
    data: {
      facts: { date, place, settings: look, texts, responsesUntil: settings.data?.responses_until ?? null },
      latest: { copies, byGuest, ...(emails ? { emails } : {}) },
      links: links.map((l) => ({ id: l.id, groupId: l.group_id, guestId: l.guest_id, splitId: l.split_id })),
      service: service.state,
      used: today.used,
      cap: today.cap,
      resumeAt: today.resume_at,
    },
  };
}
