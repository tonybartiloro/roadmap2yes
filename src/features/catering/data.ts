import { loadCoupleNames } from "@/components/couple-names";
import { formatLongDate } from "@/components/format";
import type { CateringAnswer, CateringGuest, CateringTable } from "@/domain/catering";
import { loadGuests, type Db } from "@/features/guests/data";
import { buildRsvpModel } from "@/features/guests/rsvp-model";
import { chosenDateAndPlace, readDateAndPlace } from "@/features/invites/data";
import { loadRsvp } from "@/features/rsvp/data";
import { buildRsvpIndex } from "@/features/rsvp/summary";

/** What the page of the sheet sends to the browser: no contacts and no private note of any guest. */
export interface CateringData {
  guests: CateringGuest[];
  tables: CateringTable[];
  answers: [string, CateringAnswer][];
  couple: string | null;
  date: string | null;
  place: string | null;
  /** "27 dicembre 2026, 14.32", Rome time: when this was read. */
  updated: string;
}

export function formatUpdated(now: Date): string {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", ...options }).format(now);
  const time = part({ hour: "2-digit", minute: "2-digit" }).replace(":", ".");
  return `${part({ day: "numeric", month: "long", year: "numeric" })}, ${time}`;
}

/**
 * The same reads and the same index as "Presenze", so the numbers are the same. A failed read throws: never half a
 * sheet. `null` while the database has no answers yet (release in progress).
 */
export async function loadCatering(db: Db, now: Date): Promise<CateringData | null> {
  const [list, rsvp, couple, decisions] = await Promise.all([
    loadGuests(db),
    loadRsvp(db, now),
    loadCoupleNames(db, 8_000),
    chosenDateAndPlace(db),
  ]);
  if (!rsvp) return null;
  if (decisions.error) throw new Error("catering: date and place read failed");
  const { date, location } = await readDateAndPlace(db, decisions.data ?? []);
  const live = list.guests.filter((g) => g.deletedAt === null);
  const { recipients } = buildRsvpModel(live, list.groups, rsvp, now);
  const index = buildRsvpIndex(rsvp, { recipients }, now, live);
  return {
    guests: live.map((g) => ({
      id: g.id,
      firstName: g.firstName,
      lastName: g.lastName,
      category: g.category,
      tableId: g.tableId,
      seat: g.seat ?? null,
      spouse: g.spouse ?? null,
      partyOnly: g.partyOnly ?? false,
      deletedAt: null,
    })),
    tables: list.tables.map((t) => ({
      id: t.id,
      name: t.name,
      capacity: t.capacity,
      spouses: t.spouses ?? false,
      deletedAt: t.deletedAt,
    })),
    answers: [...index].map(([id, { presence, diet, dietNote }]) => [
      id,
      { presence, diet, dietNote },
    ]),
    couple,
    date: date ? formatLongDate(date) : null,
    place: location ? [location.title, location.comune].filter(Boolean).join(", ") : null,
    updated: formatUpdated(now),
  };
}
