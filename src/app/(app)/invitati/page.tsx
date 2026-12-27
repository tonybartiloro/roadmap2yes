import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { LatestSent } from "@/domain/invites/sent";
import { nameBook, type PartnerRow } from "@/features/decisions/model";
import { displayName } from "@/lib/display-name";
import { canReadGuests, GuestsLoadError, loadGuests, type Db } from "@/features/guests/data";
import { GuestsScreen, type InvitesProps, type RsvpProps } from "@/features/guests/GuestsScreen";
import { loadInvites, withCopies } from "@/features/invites/data";
import { loadSaveTheDate } from "@/features/invites/save-the-date/data";
import type { EmailService } from "@/features/invites/couple/EmailOffer";
import { hasWeddingPage } from "@/features/page/preview/entry";
import { loadProgrammeEntry } from "@/features/programme/data";
import { loadLatestSent } from "@/features/invites/sent-data";
import { loadRsvp, RsvpLoadError } from "@/features/rsvp/data";
import { hasPhotos } from "@/features/photos/couple/data";
import { getNow } from "@/lib/clock";
import { loadEmailState } from "@/lib/email";
import { pageContext } from "@/features/guests/server";
import { LoadError } from "./LoadError";

export const metadata: Metadata = { title: "Invitati" };

/** Names of the two partners by slot, for the "lato" labels (fallbacks "Partner A"/"Partner B"). */
async function partnerNames(db: Db): Promise<{
  shown: { a: string; b: string };
  real: { a: string | null; b: string | null };
  /** First names by user id, for who sent an invitation. */
  byUser: Record<string, string>;
}> {
  const rows = await db
    .from("wedding_partners")
    .select("user_id, slot, first_name, last_name, label");
  const book = nameBook((rows.data ?? []) as PartnerRow[], "");
  const nameOf = (slot: string, fallback: string) => {
    const row = rows.data?.find((p) => p.slot === slot);
    return displayName(row ? { firstName: row.first_name, label: row.label } : null, fallback);
  };
  // The WhatsApp message uses a real name only: no fallback text such as "Partner A".
  const real = (slot: string) => nameOf(slot, "") || null;
  return {
    shown: { a: nameOf("A", "Partner A"), b: nameOf("B", "Partner B") },
    real: { a: real("A"), b: real("B") },
    byUser: Object.fromEntries(
      (rows.data ?? []).flatMap((p) => (p.user_id ? [[p.user_id, book.nameOf(p.user_id)]] : [])),
    ),
  };
}

/**
 * Invitati (Persone). Without `guests/read` the page itself shows "Questo spazio è su invito" (no
 * redirect: the guards send members away from /su-invito). A read failure is an `ErrorState` with
 * "Riprova"; a service outage goes to the root boundary.
 */
export default async function GuestsRoute({
  searchParams,
}: {
  searchParams: Promise<{ vista?: string | string[]; scheda?: string | string[] }>;
}) {
  const query = await searchParams;
  if (query.vista === "foto") redirect("/invitati/foto");
  const initialVista = query.vista === "sala" ? "sala" : "lista";
  // the tile of Home
  const openInvites = query.vista === "inviti";
  // the link of the step "Mandare il save the date"
  const openSaveTheDate = query.scheda === "save-the-date";
  const { db } = await pageContext();
  if (!(await canReadGuests(db))) {
    return (
      <div className="flex flex-col gap-2" data-testid="guests-invite-only">
        <h1 className="font-heading text-page">Questo spazio è su invito</h1>
        <p className="text-muted-foreground text-lg">
          Non hai ancora accesso agli invitati. Chiedi a chi te l&apos;ha condiviso di aggiornare i
          tuoi permessi.
        </p>
      </div>
    );
  }
  // The reads do not wait for each other: the list, the partners' names and the permission go together, then the
  // two that need them (RSVP states, Inviti tab). One permission read serves the room, the tables and the actions.
  const [loaded, names, canWrite] = await Promise.all([
    loadGuests(db).then(
      (snapshot) => ({ snapshot }),
      (error: unknown) => ({ error }),
    ),
    partnerNames(db),
    canWriteGuests(db),
  ]);
  if ("error" in loaded) {
    const { error } = loaded;
    if (error instanceof GuestsLoadError && !error.infra) {
      return <LoadError notMigrated={error.code === "not_migrated"} />;
    }
    throw error;
  }
  const { snapshot } = loaded;
  const [rsvp, invites, photos] = await Promise.all([
    rsvpProps(db, [names.real.a, names.real.b], canWrite),
    invitesProps(db, names.real, names.byUser),
    hasPhotos(db),
  ]);
  return (
    <GuestsScreen
      snapshot={snapshot}
      canWrite={canWrite}
      initialVista={initialVista}
      openInvites={openInvites}
      openTables={query.vista === "tavoli"}
      photos={photos}
      openSaveTheDate={openSaveTheDate}
      partners={names.shown}
      {...(rsvp ? { rsvp } : {})}
      {...(invites ? { invites } : {})}
    />
  );
}

/**
 * The Inviti tab. A database without the invitation tables leaves the tab out; a failed read keeps it, with the
 * error and "Riprova", so the guests list opens anyway (a fixed code is logged, nothing else).
 */
async function invitesProps(
  db: Db,
  real: { a: string | null; b: string | null },
  senders: Record<string, string>,
): Promise<InvitesProps | null> {
  try {
    const [state, latest, email, saveTheDate, programme, weddingPage] = await Promise.all([
      loadInvites(db),
      latestSent(db),
      emailService(db),
      saveTheDateData(db),
      // never throws: a failed read keeps the box, a database without the programme leaves it out
      loadProgrammeEntry(db),
      hasWeddingPage(db),
    ]);
    if (!state) return null;
    const { a: partnerA, b: partnerB } = real;
    const archive = latest !== null && latest !== "no_archive" ? latest : null;
    return {
      state: archive ? withCopies(state, archive.copies) : state,
      partnerA,
      partnerB,
      ...(latest === "no_archive"
        ? { archive: false }
        : latest
          ? { sent: { latest, senders } }
          : {}),
      ...(email ? { email } : {}),
      ...(saveTheDate ? { saveTheDate } : {}),
      ...(programme ? { programme } : {}),
      ...(weddingPage ? { weddingPage } : {}),
    };
  } catch {
    console.error("invitati: invites load failed");
    return { state: "error", partnerA: real.a, partnerB: real.b };
  }
}

/**
 * The save the date. Null = the database has no archive yet: no entry point. A failed read keeps the entry point, and
 * its sheet reads again.
 */
async function saveTheDateData(db: Db) {
  try {
    return await loadSaveTheDate(db);
  } catch {
    console.error("invitati: save the date load failed");
    return "error" as const;
  }
}

/**
 * The last send of every person, for the marks (AC12). Without it the page of before, without marks: `no_archive` = the
 * database has none yet (the new code may be live for a moment before the migration) and the sheets send as before;
 * null = the read failed.
 */
async function latestSent(db: Db): Promise<LatestSent | "no_archive" | null> {
  const sent = await loadLatestSent(db).catch(() => ({
    ok: false as const,
    code: "error" as const,
  }));
  if (sent.ok) {
    const { copies, byGuest, emails } = sent;
    return { copies, byGuest, ...(emails ? { emails } : {}) };
  }
  if (sent.code === "not_migrated") return "no_archive";
  console.error(`invitati: sent invites load failed (${sent.code})`);
  return null;
}

/**
 * Whether emails to guests can leave. Null = the database does not have them yet (the code may be ahead of its
 * migration): the page is then the one of release 3, and the chat is complete.
 */
const NO_EMAILS = new Set(["42703", "42P01", "PGRST204", "PGRST205"]);
async function emailService(db: Db): Promise<EmailService | null> {
  const [column, service] = await Promise.all([
    db.from("sent_invites").select("service").limit(1),
    loadEmailState(),
  ]);
  if (!column.error) return service.state;
  return NO_EMAILS.has(column.error.code ?? "") ? null : "unknown";
}

/** `guests/write` of the caller (the actions are hidden without it; the server decides anyway). */
async function canWriteGuests(db: Db): Promise<boolean> {
  const wedding = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (wedding.error || !wedding.data) return false;
  const allowed = await db.rpc("has_permission", {
    p_wedding_id: wedding.data.id,
    p_area: "guests",
    p_action: "write",
  });
  return allowed.data === true;
}

/**
 * The RSVP states. A missing schema (`loadRsvp` answers `null`) or a failed read leaves the list
 * as it was, without states and without an error: the guests list must open anyway.
 */
async function rsvpProps(
  db: Db,
  couple: (string | null)[],
  canWrite: boolean,
): Promise<RsvpProps | null> {
  try {
    const now = await getNow();
    const snapshot = await loadRsvp(db, now);
    if (!snapshot) return null; // schema not migrated: the old list, silently
    return {
      snapshot,
      now: now.toISOString(),
      couple: couple.filter((n): n is string => Boolean(n)),
      canWrite,
    };
  } catch (error) {
    // The list opens anyway, but the failure is not silent: a fixed code only (no error object,
    // no names, no token or hash).
    console.error(
      error instanceof RsvpLoadError
        ? `invitati: rsvp load failed (${error.infra ?? "read"})`
        : "invitati: rsvp load failed (unexpected)",
    );
    return null;
  }
}
