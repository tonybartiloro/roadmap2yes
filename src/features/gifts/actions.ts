"use server";

import { revalidatePath } from "next/cache";
import { GENERIC_ERROR } from "@/features/guests/data";
import { todayInRome } from "@/lib/dates/plain-date";
import { getNow } from "@/lib/clock";
import { createClient } from "@/lib/supabase/server";
import * as data from "./data";
import * as reservations from "./reservations";
import { giftSchemas, invalidFailure } from "./schemas";
import type {
  Db,
  GiftsFailure,
  GiftsResult,
  GiftsVersionedResult,
  RemovedReservation,
} from "./types";

/**
 * Server actions of Lista nozze. Each one: session from the cookies (never a token argument), shape
 * check of the input with "today" from `getNow()` + `todayInRome` (BR2), then the data function that
 * runs with the USER'S client (RLS decides). A result never carries a database message or a value.
 */
const SESSION_EXPIRED = "La sessione è scaduta. Entra di nuovo: non hai perso nulla.";

async function session(): Promise<{ db: Db; userId: string } | null> {
  const db = (await createClient()) as unknown as Db;
  const { data: claims } = await db.auth.getClaims();
  const userId = claims?.claims?.sub;
  return userId ? { db, userId } : null;
}

const expired: GiftsFailure = { ok: false, code: "session", message: SESSION_EXPIRED };

async function schemas() {
  return giftSchemas(todayInRome(await getNow()));
}

/** Only on success: the page (list, summary) shows it. */
function refreshed<T extends { ok: boolean }>(result: T): T {
  if (result.ok) revalidatePath("/regali");
  return result;
}

type Parser<T> = {
  safeParse: (
    input: unknown,
  ) => { success: true; data: T } | { success: false; error: Parameters<typeof invalidFailure>[0] };
};

/** Parse, open the session, run: the three steps every action shares. */
async function run<I, R extends { ok: boolean }>(
  parser: (s: Awaited<ReturnType<typeof schemas>>) => Parser<I>,
  input: unknown,
  exec: (ctx: { db: Db; userId: string }, value: I) => Promise<R>,
): Promise<R | GiftsFailure> {
  const parsed = parser(await schemas()).safeParse(input);
  if (!parsed.success) return invalidFailure(parsed.error, GENERIC_ERROR);
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await exec(ctx, parsed.data));
}

export async function addItemAction(input: unknown): Promise<GiftsResult<{ itemId: string }>> {
  return run(
    (s) => s.addItem,
    input,
    (c, v) => data.addItem(c.db, v),
  );
}

export async function updateItemAction(input: unknown): Promise<GiftsVersionedResult> {
  return run(
    (s) => s.updateItem,
    input,
    async (c, v) =>
      reservations.explainFailure(c.db, v.id, await data.updateItem(c.db, c.userId, v)),
  );
}

export async function setPromisedAction(input: unknown): Promise<GiftsVersionedResult> {
  return run(
    (s) => s.setPromised,
    input,
    async (c, v) =>
      reservations.explainFailure(c.db, v.id, await data.setPromised(c.db, c.userId, v)),
  );
}

export async function setVisibleAction(input: unknown): Promise<GiftsResult<{ visible: boolean }>> {
  return run(
    (s) => s.setVisible,
    input,
    (c, v) => reservations.setVisible(c.db, v.visible),
  );
}

export async function removeReservationAction(
  input: unknown,
): Promise<GiftsResult<RemovedReservation | null>> {
  return run(
    (s) => s.removeReservation,
    input,
    (c, v) => reservations.removeReservation(c.db, v.id),
  );
}

export async function restoreReservationAction(
  input: unknown,
): Promise<GiftsResult<{ reservationId: string }>> {
  return run(
    (s) => s.restoreReservation,
    input,
    (c, v) => reservations.restoreReservation(c.db, v),
  );
}

export async function removeItemAction(input: unknown): Promise<GiftsVersionedResult> {
  return run(
    (s) => s.idVersion,
    input,
    (c, v) => data.removeItem(c.db, c.userId, v),
  );
}

export async function restoreItemAction(input: unknown): Promise<GiftsVersionedResult> {
  return run(
    (s) => s.idVersion,
    input,
    (c, v) => data.restoreItem(c.db, c.userId, v),
  );
}

export async function addReceivedAction(
  input: unknown,
): Promise<GiftsResult<{ receivedId: string }>> {
  return run(
    (s) => s.addReceived,
    input,
    (c, v) => data.addReceived(c.db, v),
  );
}

export async function updateReceivedAction(input: unknown): Promise<GiftsVersionedResult> {
  return run(
    (s) => s.updateReceived,
    input,
    (c, v) => data.updateReceived(c.db, c.userId, v),
  );
}

export async function setThankedAction(input: unknown): Promise<GiftsVersionedResult> {
  return run(
    (s) => s.setThanked,
    input,
    (c, v) => data.setThanked(c.db, c.userId, v),
  );
}

export async function removeReceivedAction(input: unknown): Promise<GiftsVersionedResult> {
  return run(
    (s) => s.idVersion,
    input,
    (c, v) => data.removeReceived(c.db, c.userId, v),
  );
}

export async function restoreReceivedAction(input: unknown): Promise<GiftsVersionedResult> {
  return run(
    (s) => s.idVersion,
    input,
    (c, v) => data.restoreReceived(c.db, c.userId, v),
  );
}
