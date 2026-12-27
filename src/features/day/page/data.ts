import { loadCoupleNames } from "@/components/couple-names";
import type { DayPerson, DaySupplier, DayTable, DayMoment, DateState } from "@/domain/day";
import { loadBudget } from "@/features/budget/data";
import { loadDay } from "@/features/home/box-data";
import { loadReference } from "@/features/home/data";
import { heroState } from "@/features/home/model";
import { loadGuests, type Db } from "@/features/guests/data";
import { buildRsvpModel } from "@/features/guests/rsvp-model";
import { loadProgramme } from "@/features/programme/data";
import { loadRsvp } from "@/features/rsvp/data";
import { buildRsvpIndex } from "@/features/rsvp/summary";
import { loadSuppliers } from "@/features/suppliers/reads";
import { supplierRows } from "@/features/suppliers/list-model";
import { todayInRome, type PlainDate } from "@/lib/dates/plain-date";

/**
 * What the page of the wedding day reads, with the USER'S client (RLS decides). Each part is read on its own: one
 * that fails says so, and the page is then not complete, so it never replaces a copy kept on the phone. Nothing
 * private leaves this file: no diet, money, email, note of a guest or supplier, or personal link.
 */

/** `hidden`: not for this person. `failed`: could not be read now. */
export type Part<T> = { status: "ok"; data: T } | { status: "hidden" } | { status: "failed" };

export interface DayData {
  readonly userId: string;
  readonly couple: string | null;
  readonly date: PlainDate | null;
  readonly dateState: DateState;
  readonly place: { name: string; town: string | null } | null;
  readonly address: string | null;
  readonly moments: Part<DayMoment[]>;
  readonly suppliers: Part<DaySupplier[]>;
  readonly guests: Part<{ tables: DayTable[]; people: DayPerson[] }>;
  /** Every part this person may read was read. */
  readonly complete: boolean;
}

const hidden = { status: "hidden" } as const;

async function part<T>(allowed: boolean, read: () => Promise<T>): Promise<Part<T>> {
  if (!allowed) return hidden;
  try {
    return { status: "ok", data: await read() };
  } catch (error) {
    // only the kind of the failure: a message of the database can quote what was written
    console.error(`[giorno] part not read: ${error instanceof Error ? error.name : "unknown"}`);
    return { status: "failed" };
  }
}

async function moments(db: Db): Promise<DayMoment[]> {
  const load = await loadProgramme(db);
  if (load.status === "off") return [];
  if (load.status !== "ready") throw new Error("programme");
  return load.moments.map(({ starts, title, audience, place, note }) => ({
    starts,
    title,
    audience,
    place,
    note,
  }));
}

async function suppliers(db: Db, userId: string, today: PlainDate): Promise<DaySupplier[]> {
  const list = await loadSuppliers(db);
  if (list.status === "off") return [];
  if (list.status !== "ready") throw new Error("suppliers");
  if (list.data.length === 0) return [];
  // the category is the one the page of the suppliers shows
  const snapshot = await loadBudget(db, { userId });
  return supplierRows(list.data, snapshot, today).map(({ supplier, category }) => ({
    id: supplier.id,
    category,
    name: supplier.name,
    contactName: supplier.contactName,
    phone: supplier.phone,
  }));
}

async function guests(db: Db, now: Date): Promise<{ tables: DayTable[]; people: DayPerson[] }> {
  const [list, rsvp] = await Promise.all([loadGuests(db), loadRsvp(db, now)]);
  const live = list.guests.filter((g) => g.deletedAt === null);
  const recipients = rsvp ? buildRsvpModel(live, list.groups, rsvp, now).recipients : [];
  const answers = rsvp ? buildRsvpIndex(rsvp, { recipients }, now, live) : null;
  return {
    tables: list.tables
      .filter((t) => t.deletedAt === null)
      .map((t) => ({ id: t.id, name: t.name, spouses: t.spouses ?? false })),
    people: live.map((g) => ({
      name: [g.firstName, g.lastName].filter(Boolean).join(" "),
      tableId: g.tableId,
      seat: g.seat ?? null,
      spouse: Boolean(g.spouse),
      partyOnly: g.partyOnly ?? false,
      answer: answers?.get(g.id)?.presence ?? "pending",
    })),
  };
}

async function address(db: Db): Promise<string | null> {
  const row = await db
    .from("wedding_page_parts")
    .select("body, place_confirmed")
    .eq("part", "place")
    .maybeSingle();
  // no such table yet: no address, nothing wrong
  if (row.error && !["42P01", "PGRST205"].includes(row.error.code)) throw new Error("address");
  // an address written for another location is not said
  return row.data && row.data.place_confirmed !== false ? row.data.body || null : null;
}

/** `null`: this person may not read any of it, and a copy on the phone must go. Throws if even that is unknown. */
export async function loadDayData(db: Db, now: Date): Promise<DayData | null> {
  const [claims, wedding] = await Promise.all([
    db.auth.getClaims(),
    db.from("weddings").select("id").limit(1).maybeSingle(),
  ]);
  const userId = claims.data?.claims.sub;
  // "could not know" is not "may not": it must not wipe the copy on the phone
  if (claims.error) throw new Error("giorno: session check failed");
  if (wedding.error) throw new Error("giorno: wedding read failed");
  if (!userId || !wedding.data) return null;
  const may = async (area: string) => {
    const { data, error } = await db.rpc("has_permission", {
      p_wedding_id: wedding.data!.id,
      p_area: area,
      p_action: "read",
    });
    if (error) throw new Error("giorno: permission read failed");
    return data === true;
  };
  const [readGuests, readBudget] = await Promise.all([may("guests"), may("budget")]);
  if (!readGuests && !readBudget) return null;

  const today = todayInRome(now);
  const [reference, names] = await Promise.all([
    part(true, () => loadReference(db, today)),
    part(true, () => loadCoupleNames(db, 8_000)),
  ]);
  const value = reference.status === "ok" ? reference.data.value : null;
  const hero = value
    ? heroState(value, reference.status === "ok" ? reference.data.period : null)
    : "none";
  // a period, or a provisional date gone by, is no day to count to
  const dated = value && value.kind !== "none" && !["period", "expired"].includes(hero);
  const date = dated && reference.status === "ok" && !reference.data.period ? value.date : null;
  const dateState: DateState = !date
    ? "none"
    : value?.kind === "definitive"
      ? "chosen"
      : "provisional";

  const [programme, list, tables, place, street] = await Promise.all([
    part(readGuests, () => moments(db)),
    part(readBudget, () => suppliers(db, userId, today)),
    part(readGuests, () => guests(db, now)),
    part(true, async () => (await loadDay(db, date ?? "1900-01-01", null)).place),
    part(readGuests, () => address(db)),
  ]);
  return {
    userId,
    couple: names.status === "ok" ? names.data : null,
    date,
    dateState,
    place: place.status === "ok" ? place.data : null,
    address: street.status === "ok" ? street.data : null,
    moments: programme,
    suppliers: list,
    guests: tables,
    complete: [reference, names, programme, list, tables, place, street].every(
      (p) => p.status !== "failed",
    ),
  };
}
