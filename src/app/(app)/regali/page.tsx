import type { Metadata } from "next";
import {
  canWriteGifts,
  GiftsLoadError,
  loadGifts,
  loadGiverSuggestions,
} from "@/features/gifts/data";
import { GiftsLoadFailure, GiftsScreen } from "@/features/gifts/GiftsScreen";
import { loadReservations } from "@/features/gifts/reservations";
import type { Db, ReservationsSnapshot } from "@/features/gifts/types";
import { pageContext } from "@/features/guests/server";
import { getNow } from "@/lib/clock";

export const metadata: Metadata = { title: "Lista nozze" };

/** The caller's `gifts/read` permission (drives the "Questo spazio è su invito" panel). */
async function canReadGifts(db: Db): Promise<boolean> {
  const wedding = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (wedding.error || !wedding.data) return false;
  const allowed = await db.rpc("has_permission", {
    p_wedding_id: wedding.data.id,
    p_area: "gifts",
    p_action: "read",
  });
  return allowed.data === true;
}

/**
 * The guests' choices are optional (R-15): a non-infra failure must not take the gift list down, so it
 * degrades to "not ready" (no switch, no choices). Infra errors are rethrown, like `loadGifts`.
 */
async function loadReservationsOrDegrade(db: Db): Promise<ReservationsSnapshot> {
  try {
    return await loadReservations(db);
  } catch (error) {
    if (error instanceof GiftsLoadError && !error.infra) {
      return { ready: false, visible: false, rows: [] };
    }
    throw error;
  }
}

/**
 * Lista nozze. The data is read first: on a schema without the tables that is the `not_migrated`
 * message (there `has_permission('gifts')` is false too). Then, without `gifts/read` the page itself
 * shows "Questo spazio è su invito" (no redirect, like Invitati). A service outage goes to the root boundary.
 */
export default async function GiftsRoute() {
  const { db } = await pageContext();
  let snapshot;
  try {
    snapshot = await loadGifts(db);
  } catch (error) {
    if (error instanceof GiftsLoadError && !error.infra) {
      return <GiftsLoadFailure notMigrated={error.code === "not_migrated"} />;
    }
    throw error;
  }
  if (!(await canReadGifts(db))) {
    return (
      <div className="flex flex-col gap-2" data-testid="gifts-invite-only">
        <h1 className="text-2xl leading-8 font-semibold">Questo spazio è su invito</h1>
        <p className="text-muted-foreground text-lg">
          Non hai ancora accesso alla lista nozze. Chiedi a chi te l&apos;ha condiviso di aggiornare
          i tuoi permessi.
        </p>
      </div>
    );
  }
  const canWrite = await canWriteGifts(db);
  const [suggestions, now, reservations] = await Promise.all([
    canWrite ? loadGiverSuggestions(db) : Promise.resolve<string[]>([]),
    getNow(),
    loadReservationsOrDegrade(db),
  ]);
  return (
    <GiftsScreen
      items={snapshot.items}
      received={snapshot.received}
      canWrite={canWrite}
      suggestions={suggestions}
      now={now.toISOString()}
      reservations={reservations}
    />
  );
}
