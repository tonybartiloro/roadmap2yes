import { budgetTotals, moneyEstimate, type MoneyEstimate } from "@/domain/budget";
import { guestsBesidesSpouses } from "@/domain/guests";
import { giftsSummary } from "@/domain/gifts";
import { buildInviteContent, SAMPLE_FAMILY, type InviteContent } from "@/domain/invites";
import { otherCostsTotal } from "@/domain/other-costs";
import { loadGifts } from "@/features/gifts/data";
import { loadGuests } from "@/features/guests/data";
import { buildRsvpModel } from "@/features/guests/rsvp-model";
import { inviteCounts, previewOptions } from "@/features/invites/couple/summary";
import { loadInvites, type InvitesData } from "@/features/invites/data";
import { loadCostsPage, sourcesOf, totalOf } from "@/features/other-costs/reads";
import { loadRsvp } from "@/features/rsvp/data";
import { buildRsvpIndex, presenceCounts } from "@/features/rsvp/summary";
import { responsesById, type Recipient, type RsvpSnapshot } from "@/features/rsvp/view";
import { guestYesIds, weddingKeyOf } from "@/components/motion/new-yes";
import { todayInRome, diffDays, type PlainDate } from "@/lib/dates/plain-date";
import type { Db } from "./data";

/**
 * Reads of the boxes under the header (rings on the phone, tiles on a computer, the wedding day).
 * Each one is loaded and fails on its own. Everything runs with the user's client (RLS) and only
 * reads; the rules are those of the section it summarises.
 */

// ---------------------------------------------------------------------------------------------
// Risposte e inviti
// ---------------------------------------------------------------------------------------------

export interface Answer {
  readonly name: string;
  readonly yes: number;
  readonly no: number;
  readonly people: number;
  readonly fromGuest: boolean;
  /** Days ago, in Europe/Rome. */
  readonly daysAgo: number;
}

export interface AnswersData {
  /** Guests, the couple not counted: 0 = the list is still to make. */
  readonly total: number;
  readonly yes: number;
  readonly no: number;
  readonly pending: number;
  /** The last three invitations that answered. */
  readonly latest: readonly Answer[];
  /** Guests who said yes by themselves: a new one is celebrated once. */
  readonly guestYes?: readonly string[];
  /** Whose "sì": what this device has seen is kept for each wedding. */
  readonly wedding?: string;
}

/** One read of the list and of the answers, shared by the ring, the tile and "I vostri inviti". */
export async function loadPeople(db: Db, now: Date) {
  const [list, rsvp] = await Promise.all([loadGuests(db), loadRsvp(db, now)]);
  const live = list.guests.filter((g) => g.deletedAt === null);
  const recipients = rsvp ? buildRsvpModel(live, list.groups, rsvp, now).recipients : [];
  return { live, recipients, rsvp, tables: list.tables, now };
}

export type People = Awaited<ReturnType<typeof loadPeople>>;

function latestAnswers(recipients: readonly Recipient[], rsvp: RsvpSnapshot, now: Date): Answer[] {
  const responses = responsesById(rsvp.responses);
  const today = todayInRome(now);
  return recipients
    .flatMap((recipient) => {
      const own = recipient.memberIds.flatMap((id) => responses.get(id) ?? []);
      if (own.length === 0) return [];
      const last = own.reduce((a, b) => (a.answeredAt >= b.answeredAt ? a : b));
      return [
        {
          at: last.answeredAt,
          answer: {
            name: recipient.name,
            yes: own.filter((r) => r.status === "yes").length,
            no: own.filter((r) => r.status === "no").length,
            people: recipient.memberIds.length,
            fromGuest: last.source === "guest",
            daysAgo: Math.max(0, diffDays(todayInRome(new Date(last.answeredAt)), today)),
          },
        },
      ];
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 3)
    .map((entry) => entry.answer);
}

/** The Home counts the guests: the couple are not among those who answer (Invitati counts them). */
export function answersOf({ live, recipients, rsvp, now }: People): AnswersData {
  const index = rsvp ? buildRsvpIndex(rsvp, { recipients }, now, live) : new Map();
  const guests = guestsBesidesSpouses(live);
  const counts = presenceCounts(guests, index);
  const guestYes = rsvp ? guestYesIds(rsvp.responses, guests) : [];
  const wedding = weddingKeyOf(live);
  return {
    total: guests.length,
    yes: counts.yes,
    no: counts.no,
    pending: counts.pending,
    latest: rsvp ? latestAnswers(recipients, rsvp, now) : [],
    ...(guestYes.length > 0 ? { guestYes } : {}),
    ...(wedding ? { wedding } : {}),
  };
}

export interface InvitesTileData {
  readonly content: InviteContent;
  readonly sent: number;
  readonly toSend: number;
}

const WEDDING = "wedding" as const;

/** What the invitation says today, for the first of the list; `null` without the invitation tables. */
export async function loadInvitesTile(
  db: Db,
  people: People,
  couple: { readonly first: string | null; readonly second: string | null },
): Promise<InvitesTileData | null> {
  const data: InvitesData | null = await loadInvites(db);
  if (!data) return null;
  const { settings } = data;
  const counts = inviteCounts(
    people.recipients,
    people.rsvp ?? { links: [] },
    new Set(data.openLinkIds),
  );
  const content = buildInviteContent({
    event: WEDDING,
    people: previewOptions(people.recipients, people.live, WEDDING)[0]?.people ?? SAMPLE_FAMILY,
    partner1: couple.first,
    partner2: couple.second,
    first: settings.firstPartner,
    date: data.date,
    time: settings.ceremonyTime,
    place: data.place,
    style: settings.weddingStyle,
    palette: settings.weddingPalette,
    texts: { phrase: data.texts.wedding.phrase.value },
  });
  return content ? { content, sent: counts.sent, toSend: counts.toSend + counts.resend } : null;
}

// ---------------------------------------------------------------------------------------------
// Soldi
// ---------------------------------------------------------------------------------------------

export interface MoneyCategory {
  readonly name: string;
  readonly cents: number;
}

export interface MoneyData {
  /** The budget the couple set, `null` if none. */
  readonly budgetCents: number | null;
  /** The estimate of "Totale stimato"; a percentage only for `ready`. */
  readonly estimate: MoneyEstimate;
  /** Where the estimate goes, biggest first; empty unless `ready`. */
  readonly categories: readonly MoneyCategory[];
}

/** The chosen location has no category of its own among the costs. */
const LOCATION_LABEL = "Location";

export async function loadMoney(db: Db): Promise<MoneyData> {
  const [versions, page] = await Promise.all([
    db.from("budget_versions").select("id, total_cents, created_at"),
    loadCostsPage(db),
  ]);
  if (versions.error) throw new Error("Home: budget", { cause: versions.error });
  const budgetCents = budgetTotals({
    versions: versions.data.map((v) => ({
      id: v.id,
      totalCents: v.total_cents,
      createdAt: v.created_at,
    })),
    categories: [],
    items: [],
    payments: [],
  }).total;
  const nothing = { budgetCents, categories: [] };
  if (!page.ready) return { ...nothing, estimate: { state: "none" } };
  const grand = totalOf(page);
  const estimate = moneyEstimate({
    state: grand.state,
    totalCents: grand.total === null ? null : Number(grand.total),
    sources: sourcesOf(page, grand),
  });
  if (estimate.state !== "ready") return { ...nothing, estimate };

  const names = new Map(page.categories.map((c) => [c.id, c.name]));
  const byName = new Map<string, number>();
  const add = (name: string, cents: bigint | null) => {
    if (cents && cents > 0n) byName.set(name, (byName.get(name) ?? 0) + Number(cents));
  };
  add(LOCATION_LABEL, grand.locationCents);
  const others = otherCostsTotal(
    page.costs,
    page.categories.map((c) => c.id),
    page.headcount,
  );
  for (const group of others.groups) {
    add((group.categoryId && names.get(group.categoryId)) || "Senza categoria", group.subtotal);
  }
  return {
    budgetCents,
    estimate,
    categories: [...byName]
      .map(([name, cents]) => ({ name, cents }))
      .sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name, "it")),
  };
}

// ---------------------------------------------------------------------------------------------
// Il giorno e dopo
// ---------------------------------------------------------------------------------------------

export interface DayData {
  /** "16:30", `null` if not said. */
  readonly time: string | null;
  readonly place: { readonly name: string; readonly town: string | null } | null;
  /** People who said yes and tables; `null` without `guests/read` or with an empty list. */
  readonly guests: { readonly coming: number; readonly tables: number } | null;
}

export async function loadDay(
  db: Db,
  date: PlainDate,
  people: Promise<People> | null,
): Promise<DayData> {
  const [settings, location, loaded] = await Promise.all([
    db.from("invite_settings").select("ceremony_time").maybeSingle(),
    db.from("decisions").select("chosen_option_id").eq("key", "location").maybeSingle(),
    people,
  ]);
  if (location.error) throw new Error("Home: location", { cause: location.error });
  const chosen = location.data?.chosen_option_id ?? null;
  const option = chosen
    ? await db.from("decision_options").select("title, comune").eq("id", chosen).maybeSingle()
    : null;
  if (option?.error) throw new Error("Home: location", { cause: option.error });
  // A place without an option yet: the candidate linked to the date itself, if any.
  const linked = option?.data ?? (await linkedPlace(db, date));
  const coming = loaded ? answersOf(loaded).yes : 0;
  return {
    time: settings.data?.ceremony_time?.slice(0, 5) ?? null,
    place: linked ? { name: linked.title, town: linked.comune } : null,
    guests:
      loaded && coming > 0
        ? { coming, tables: loaded.tables.filter((t) => t.deletedAt === null).length }
        : null,
  };
}

/** A candidate linked to the date: neither it nor its date may be discarded or removed. */
async function linkedPlace(db: Db, date: PlainDate) {
  const scenarios = await db
    .from("date_scenarios")
    .select("option_id, location_option_id")
    .eq("date_from", date)
    .not("location_option_id", "is", null);
  const rows = scenarios.data ?? [];
  if (rows.length === 0) return null;
  const options = await db
    .from("decision_options")
    .select("id, title, comune, status, deleted_at")
    .in(
      "id",
      rows.flatMap((row) => [row.option_id, row.location_option_id!]),
    );
  const live = new Map(
    (options.data ?? [])
      .filter((o) => o.deleted_at === null && o.status !== "discarded")
      .map((o) => [o.id, o]),
  );
  const found = rows.find((row) => live.has(row.option_id) && live.has(row.location_option_id!));
  return found ? live.get(found.location_option_id!)! : null;
}

/** Gifts still to thank for. */
export async function loadToThank(db: Db): Promise<number> {
  const gifts = await loadGifts(db);
  return giftsSummary(gifts.items, gifts.received).toThank;
}
