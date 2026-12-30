import { classifyDbError } from "@/lib/supabase/errors";
import { LocationCostsLoadError, probePartyReady, type Db } from "./reads";
import type { ActionResult, SetEstimateInput } from "./types";

/**
 * Writes of the location costs (FEAT-2026-006). Everything runs with the USER'S client (RLS is the
 * only authorization); nothing here imports Next.js, so the integration tests drive it directly.
 * The reads live in `./reads` (the Budget imports those, never this file: one import direction) and
 * are re-exported here for the callers and tests that already use this path.
 */
export {
  computeEstimate,
  loadBudgetLinks,
  loadEstimateContext,
  loadLinkedLocations,
  loadLiveCategories,
  LocationCostsLoadError,
  probeOperatorsReady,
  probePartyReady,
  type Db,
} from "./reads";

type DbError = { message: string; code?: string };

const GENERIC_SAVE = "Non sono riuscito a salvare. Riprova tra un attimo.";

function fail(code: string, message: string): ActionResult<never> {
  return { ok: false, code, message };
}

function infra(error: unknown): ActionResult<never> | null {
  const kind = classifyDbError(error);
  if (kind === "paused") return fail("unreachable", "L'app è in pausa: riprova più tardi.");
  if (kind === "unreachable") {
    return fail(
      "unreachable",
      "Non riesco a raggiungere il servizio. Controlla la connessione e riprova.",
    );
  }
  return null;
}

/** A thrown load error carries the database error as `cause`. */
const causeOf = (e: unknown): DbError => (e instanceof Error && e.cause ? e.cause : e) as DbError;

/** The wedding the caller sees (RLS shows only theirs); `null` when none is visible. */
export async function weddingIdOf(db: Db): Promise<string | null> {
  const row = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (row.error) throw new LocationCostsLoadError("Costi: nozze", row.error);
  return row.data?.id ?? null;
}

/** For the actions: an outage says so (`unreachable`); `forbidden` only when no wedding is visible. */
export async function resolveWedding(db: Db): Promise<ActionResult<string>> {
  try {
    const id = await weddingIdOf(db);
    return id ? { ok: true, data: id } : fail("forbidden", "Non puoi cambiare il numero.");
  } catch (e) {
    return infra(causeOf(e)) ?? fail("unknown", GENERIC_SAVE);
  }
}

function estimateFailure(error: DbError): ActionResult<never> {
  const net = infra(error);
  if (net) return net;
  if (error.code === "42501") return fail("forbidden", "Non puoi cambiare il numero.");
  if (error.code === "23514") return fail("invalid_number", "Scrivi un numero da 0 a 9999");
  return fail("unknown", GENERIC_SAVE);
}

/**
 * The number of people for the estimates: last write wins (D3), no version check. Only the columns
 * that change are sent, so "Scrivo io i numeri" keep their numbers while another source is chosen
 * (BR5). Update first, insert when the wedding has no row yet (a PostgREST upsert also sets the key
 * column, which has no UPDATE grant); a concurrent first insert (23505) retries the update.
 */
export async function setEstimate(
  db: Db,
  input: SetEstimateInput,
): Promise<ActionResult<{ updatedBy: string | null }>> {
  try {
    // The party numbers go out only when the party columns exist: below that nothing new is sent (BR8).
    const probe = input.manualParty ? await probePartyReady(db) : null;
    if (probe?.error) return estimateFailure(probe.error);
    const patch = {
      source: input.source,
      ...(input.manual
        ? {
            manual_adults: input.manual.adults,
            manual_children: input.manual.children,
            manual_infants: input.manual.infants,
          }
        : {}),
      ...(input.manualParty && probe?.ready
        ? {
            manual_party_adults: input.manualParty.adults,
            manual_party_children: input.manualParty.children,
            manual_party_infants: input.manualParty.infants,
          }
        : {}),
    };
    const update = () =>
      db
        .from("location_estimates")
        .update(patch)
        .eq("wedding_id", input.weddingId)
        .select("updated_by")
        .maybeSingle();
    let res = await update();
    if (!res.error && !res.data) {
      const ins = await db
        .from("location_estimates")
        .insert({ wedding_id: input.weddingId, ...patch })
        .select("updated_by")
        .maybeSingle();
      res = ins.error?.code === "23505" ? await update() : ins;
    }
    if (res.error) return estimateFailure(res.error);
    return { ok: true, data: { updatedBy: res.data?.updated_by ?? null } };
  } catch (e) {
    return infra(e) ?? fail("unknown", GENERIC_SAVE);
  }
}
