import { randomBytes, randomUUID } from "node:crypto";
import { DEFAULT_BUDGET_CATEGORIES } from "@/content/budget-categories";
import { getMilestone, type Rite } from "@/content/milestones";
import { generateTasks } from "@/domain/timeline";
import { deriveRsvpToken, hashRsvpToken } from "@/features/rsvp/token";
import { FAKE_RSVP_LINK_SECRET } from "@/lib/app-config";
import {
  addPartnerB,
  createUser,
  createWedding,
  serviceClient,
  signInAs,
  type TestClient,
  type TestPartnerB,
  type TestUser,
  type TestWedding,
} from "../../tests/support/supabase";
import { sql } from "../../tests/acceptance/support/sql";

/**
 * Seeds a COMPLETED wedding through the same RPCs the app uses (complete_onboarding with the real
 * milestone catalogue, the 11 default budget categories, the first budget version), so the e2e
 * specs can test one screen without driving the 8-step onboarding each time (that one has its own
 * spec). Fake `@example.test` data only.
 */
export type SeedScenario = {
  kind: "fixed" | "period";
  date_from: string;
  date_to?: string;
  label?: string;
};

export type SeededWedding = {
  wedding: TestWedding;
  partnerB: TestPartnerB | null;
  weddingId: string;
};

/** A date `days` from today in Europe/Rome (YYYY-MM-DD), never time-zone dependent. */
export function romeDate(offsetDays = 0, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const base = new Date(`${parts}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + offsetDays);
  return base.toISOString().slice(0, 10);
}

/** The id of the standard decision of a wedding (`date` or `location`). */
export async function decisionId(w: SeededWedding, type: "date" | "location"): Promise<string> {
  const row = await w.wedding.founderClient
    .from("decisions")
    .select("id")
    .eq("wedding_id", w.weddingId)
    .eq("type", type)
    .single();
  if (row.error || !row.data) throw new Error(`seed: decision ${type}: ${row.error?.message}`);
  return row.data.id;
}

/** One "Altro costo" of a location, as `cost_items` keeps it (FEAT-2026-006). */
export type SeedCostItem = {
  name: string;
  kind: "per_person" | "one_off" | "per_unit";
  amountCents: number;
  /** per_person only; omitted / null = "come gli adulti" */
  childAmountCents?: number | null;
  /** default true ("Contalo nel totale") */
  included?: boolean;
  /** per_unit only (FEAT-2026-007): an integer 0..9999; the other kinds are stored with six keys */
  quantity?: number;
};

/** The JSON of `cost_items` for the seed items, each with a fresh uuid. Six keys, plus `quantity` for per_unit. */
export function costItemsJson(items: SeedCostItem[]) {
  return items.map((item) => ({
    id: randomUUID(),
    name: item.name,
    kind: item.kind,
    amountCents: item.amountCents,
    childAmountCents: item.kind === "per_person" ? (item.childAmountCents ?? null) : null,
    included: item.included ?? true,
    ...(item.kind === "per_unit" ? { quantity: item.quantity ?? 1 } : {}),
  }));
}

/** A candidate location (name, comune, pros/cons, prices and costs) as the Scelte UI would add it. */
export async function addLocation(
  w: SeededWedding,
  title: string,
  extra: {
    comune?: string;
    pros?: string[];
    cons?: string[];
    /** the legacy single cost: kept only so old-schema and old-code cases can be seeded */
    costCents?: number;
    /** per-person prices in cents (`null` / omitted = not set) */
    prices?: { adult?: number | null; child?: number | null; infant?: number | null };
    costItems?: SeedCostItem[];
  } = {},
): Promise<string> {
  const inserted = await w.wedding.founderClient
    .from("decision_options")
    .insert({
      wedding_id: w.weddingId,
      decision_id: await decisionId(w, "location"),
      title,
      comune: extra.comune ?? null,
      pros: extra.pros ?? [],
      cons: extra.cons ?? [],
      cost_cents: extra.costCents ?? null,
      ...(extra.prices
        ? {
            price_adult_cents: extra.prices.adult ?? null,
            price_child_cents: extra.prices.child ?? null,
            price_infant_cents: extra.prices.infant ?? null,
          }
        : {}),
      ...(extra.costItems ? { cost_items: costItemsJson(extra.costItems) } : {}),
    })
    .select("id")
    .single();
  if (inserted.error) throw new Error(`seed: location: ${inserted.error.message}`);
  return inserted.data.id;
}

/** The number for the estimates (D1), as "Per quante persone?" would save it. */
export async function setEstimateNumber(
  w: SeededWedding,
  setting:
    | { source: "guest_list" | "rsvp_yes" }
    | { source: "manual"; adults: number; children: number; infants: number },
): Promise<void> {
  const patch = {
    source: setting.source,
    ...(setting.source === "manual"
      ? {
          manual_adults: setting.adults,
          manual_children: setting.children,
          manual_infants: setting.infants,
        }
      : {}),
  };
  // update, then insert when there is no row yet (what the app does: the grants allow no ON CONFLICT)
  const db = w.wedding.founderClient;
  const updated = await db
    .from("location_estimates")
    .update(patch)
    .eq("wedding_id", w.weddingId)
    .select("wedding_id");
  if (updated.error) throw new Error(`seed: estimate number: ${updated.error.message}`);
  if (updated.data.length === 0) {
    const inserted = await db
      .from("location_estimates")
      .insert({ wedding_id: w.weddingId, ...patch });
    if (inserted.error) throw new Error(`seed: estimate number: ${inserted.error.message}`);
  }
}

/** The location taken as the chosen one (an existing option). */
export async function chooseLocationOption(w: SeededWedding, optionId: string): Promise<void> {
  const chosen = await w.wedding.founderClient.rpc("choose_option", {
    p_decision_id: await decisionId(w, "location"),
    p_option_id: optionId,
  });
  if (chosen.error) throw new Error(`seed: choose location: ${chosen.error.message}`);
}

/** The id of a default budget category (`location`, `catering`...). */
export async function budgetCategoryId(w: SeededWedding, key: string): Promise<string> {
  const row = await serviceClient()
    .from("budget_categories")
    .select("id")
    .eq("wedding_id", w.weddingId)
    .eq("default_key", key)
    .single();
  if (row.error) throw new Error(`seed: category ${key}: ${row.error.message}`);
  return row.data.id;
}

/** The live Budget items linked to a location (at most one), read with the secret key. */
export async function linkedBudgetItems(w: SeededWedding, optionId: string) {
  const rows = await serviceClient()
    .from("budget_items")
    .select("id,description,status,planned_cents,category_id,version,deleted_at")
    .eq("wedding_id", w.weddingId)
    .eq("location_option_id", optionId)
    .is("deleted_at", null);
  if (rows.error) throw new Error(`seed: linked items: ${rows.error.message}`);
  return rows.data;
}

/** The Budget item "Location: {title}" of a chosen location, as "Aggiungi come fornitore" writes it, without the supplier. */
export async function bringLocation(
  w: SeededWedding,
  optionId: string,
  title: string,
  plannedCents: number,
): Promise<string> {
  const inserted = await w.wedding.founderClient
    .from("budget_items")
    .insert({
      wedding_id: w.weddingId,
      category_id: await budgetCategoryId(w, "location"),
      description: `Location: ${title}`,
      planned_cents: plannedCents,
      status: "planned",
      location_option_id: optionId,
    })
    .select("id")
    .single();
  if (inserted.error) throw new Error(`seed: bring location: ${inserted.error.message}`);
  return inserted.data.id;
}

/** A user task (title, optional due date in YYYY-MM-DD, assignee `both` | `A` | `B`). */
export async function addTask(
  w: SeededWedding,
  task: {
    title: string;
    due?: string | null;
    assignee?: string;
    category?: string | null;
    done?: boolean;
  },
): Promise<string> {
  const inserted = await w.wedding.founderClient
    .from("tasks")
    .insert({
      wedding_id: w.weddingId,
      title: task.title,
      due_date: task.due ?? null,
      assignee: task.assignee ?? "both",
      category: task.category ?? null,
    })
    .select("id")
    .single();
  if (inserted.error) throw new Error(`seed: task: ${inserted.error.message}`);
  if (task.done) {
    const done = await w.wedding.founderClient
      .from("tasks")
      .update({ status: "done" })
      .eq("id", inserted.data.id);
    if (done.error) throw new Error(`seed: task done: ${done.error.message}`);
  }
  return inserted.data.id;
}

export type SeededGuests = {
  ids: string[];
  /** counts of the rows THIS call inserted (the deterministic pattern below) */
  total: number;
  adults: number;
  children: number;
  infants: number;
  /** the `first_name` of every inserted guest, in order */
  firstNames: string[];
};

const GUEST_SIDES = ["A", "B", "both", null] as const;
const GUEST_BATCH = 500;

/**
 * Guests of the wedding, inserted straight through the founder's JWT in batches of 500 (QA-9: never
 * through the UI; an insert is not capped by `max_rows`). Names are invented and
 * unique ("Prova<n> Esempio<n>", n = 1-based and continuing after the guests the wedding already
 * has, so `seedGuests(w, 500)` then `seedGuests(w, 700)` gives 1200 distinct people). Pattern:
 * every 10th is a child, every 25th an infant, the sides cycle A / B / both / not set. Fake data only
 * (`@example.test`, phones `+39 000 000123`, not assignable numbers).
 */
export async function seedGuests(
  w: SeededWedding,
  count: number,
  options: { groupId?: string } = {},
): Promise<SeededGuests> {
  const db = w.wedding.founderClient;
  // the numbering (names, type pattern) goes on after the invited people: the 2 spouses of a new
  // wedding (R-06) do not take a number, so "Prova1" is still the first person added
  const existing = await db
    .from("guests")
    .select("id", { count: "exact", head: true })
    .eq("wedding_id", w.weddingId)
    .is("spouse", null);
  if (existing.error) throw new Error(`seed: guests count: ${existing.error.message}`);
  const first = (existing.count ?? 0) + 1;
  const rows = Array.from({ length: count }, (_, i) => {
    const n = first + i;
    return {
      wedding_id: w.weddingId,
      first_name: `Prova${n}`,
      last_name: `Esempio${n}`,
      category: n % 25 === 0 ? "infant" : n % 10 === 0 ? "child" : "adult",
      side: GUEST_SIDES[n % GUEST_SIDES.length] ?? null,
      email: `prova${n}@example.test`,
      phone: `+39 000 ${String(n).padStart(6, "0")}`,
      group_id: options.groupId ?? null,
    };
  });
  const ids: string[] = [];
  for (let at = 0; at < rows.length; at += GUEST_BATCH) {
    const inserted = await db
      .from("guests")
      .insert(rows.slice(at, at + GUEST_BATCH))
      .select("id");
    if (inserted.error) throw new Error(`seed: guests: ${inserted.error.message}`);
    ids.push(...inserted.data.map((r) => r.id));
  }
  const of = (category: string) => rows.filter((r) => r.category === category).length;
  return {
    ids,
    total: rows.length,
    adults: of("adult"),
    children: of("child"),
    infants: of("infant"),
    firstNames: rows.map((r) => r.first_name),
  };
}

/** A guest group (family), inserted directly; returns its id. */
export async function addGuestGroup(w: SeededWedding, name: string): Promise<string> {
  const inserted = await w.wedding.founderClient
    .from("guest_groups")
    .insert({ wedding_id: w.weddingId, name })
    .select("id")
    .single();
  if (inserted.error) throw new Error(`seed: guest group: ${inserted.error.message}`);
  return inserted.data.id;
}

/** A guest with chosen fields (for named flows: duplicates, soft delete, search). Returns its id. */
export async function addGuest(
  w: SeededWedding,
  guest: {
    firstName: string;
    lastName?: string;
    category?: "adult" | "child" | "infant";
    side?: "A" | "B" | "both" | null;
    groupId?: string | null;
    tableId?: string | null;
    phone?: string | null;
    email?: string | null;
    notes?: string | null;
    deleted?: boolean;
  },
): Promise<string> {
  const inserted = await w.wedding.founderClient
    .from("guests")
    .insert({
      wedding_id: w.weddingId,
      first_name: guest.firstName,
      last_name: guest.lastName ?? null,
      category: guest.category ?? "adult",
      side: guest.side ?? null,
      group_id: guest.groupId ?? null,
      table_id: guest.tableId ?? null,
      phone: guest.phone ?? null,
      email: guest.email ?? null,
      notes: guest.notes ?? null,
    })
    .select("id")
    .single();
  if (inserted.error) throw new Error(`seed: guest: ${inserted.error.message}`);
  if (guest.deleted) {
    const gone = await w.wedding.founderClient
      .from("guests")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", inserted.data.id);
    if (gone.error) throw new Error(`seed: guest deleted: ${gone.error.message}`);
  }
  return inserted.data.id;
}

/** A guest table (name, optional capacity 1-50, `deleted` = already in "Eliminati di recente"). */
export async function addGuestTable(
  w: SeededWedding,
  name: string,
  options: { capacity?: number | null; deleted?: boolean } = {},
): Promise<string> {
  const inserted = await w.wedding.founderClient
    .from("guest_tables")
    .insert({ wedding_id: w.weddingId, name, capacity: options.capacity ?? null })
    .select("id")
    .single();
  if (inserted.error) throw new Error(`seed: guest table: ${inserted.error.message}`);
  if (options.deleted) {
    const gone = await w.wedding.founderClient
      .from("guest_tables")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", inserted.data.id);
    if (gone.error) throw new Error(`seed: guest table deleted: ${gone.error.message}`);
  }
  return inserted.data.id;
}

/** Seats guests at a table (or removes them with `null`), straight in the database. */
export async function seatGuests(
  w: SeededWedding,
  guestIds: string[],
  tableId: string | null,
): Promise<void> {
  const updated = await w.wedding.founderClient
    .from("guests")
    .update({ table_id: tableId })
    .in("id", guestIds);
  if (updated.error) throw new Error(`seed: seat guests: ${updated.error.message}`);
}

// ----------------------------------------------------------------------------------- Sala (R-06)

/** Every NEW wedding has 2 spouses ("Partner 1/2" until the names are written) and the party table. */
export { SPOUSES, existingWedding } from "../../tests/acceptance/support/sql";

/**
 * A table placed on the room grid (x 0-47, y 0-29), as the service role (setup, never the flow under
 * test). `shape` is `round`, `rect` or `rect_v`.
 */
export async function addPlacedTable(
  w: SeededWedding,
  name: string,
  options: {
    capacity?: number | null;
    x?: number | null;
    y?: number | null;
    shape?: "round" | "rect" | "rect_v";
  } = {},
): Promise<string> {
  const inserted = await serviceClient()
    .from("guest_tables")
    .insert({
      wedding_id: w.weddingId,
      name,
      capacity: options.capacity === undefined ? 8 : options.capacity,
      shape: options.shape ?? "round",
      pos_x: options.x ?? null,
      pos_y: options.y ?? null,
    })
    .select("id")
    .single();
  if (inserted.error) throw new Error(`seed: placed table: ${inserted.error.message}`);
  return inserted.data.id;
}

/** The id of the wedding-party table every wedding has (M2 creates it; it cannot be deleted). */
export async function partyTableId(w: SeededWedding): Promise<string> {
  const r = await serviceClient()
    .from("guest_tables")
    .select("id")
    .eq("wedding_id", w.weddingId)
    .eq("spouses", true)
    .single();
  if (r.error) throw new Error(`seed: party table: ${r.error.message}`);
  return r.data.id;
}

/**
 * A big room for the 80-table cases (BR8): 80 tables of 10 seats, the first `placed` on a 6 x 6 grid
 * (8 per row), the others left in "Da posizionare", and 10 invented people on each of the first
 * `seated` tables. One SQL statement each (`generate_series`), never 80 round trips.
 */
export async function seedBigRoom(
  w: SeededWedding,
  options: { tables?: number; placed?: number; seated?: number } = {},
): Promise<void> {
  const { tables = 80, placed = 40, seated = 40 } = options;
  const id = w.weddingId;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("not a wedding id");
  sql(
    `insert into public.guest_tables (wedding_id, name, capacity, shape, pos_x, pos_y)` +
      ` select '${id}', 'Tavolo ' || n, 10, 'round',` +
      ` case when n <= ${placed} then ((n - 1) % 8) * 6 end,` +
      ` case when n <= ${placed} then ((n - 1) / 8) * 6 end from generate_series(1, ${tables}) n;` +
      ` insert into public.guests (wedding_id, first_name, last_name, category, table_id)` +
      ` select '${id}', 'Ospite' || n, 'Finto' || ((n - 1) / 10 + 1), 'adult', t.id` +
      ` from generate_series(1, ${seated * 10}) n` +
      ` join public.guest_tables t on t.wedding_id = '${id}' and t.name = 'Tavolo ' || ((n - 1) / 10 + 1);`,
  );
}

export type TestFamilyMember = { user: TestUser; client: TestClient };

/**
 * A `family` member of the wedding (a role with no `guests` permission): the same pattern as
 * tests/acceptance/rls-api.test.ts. The membership is written with the secret key, as there is no
 * invitation flow for this role yet. Log in with `loginAs(page, member.user, ip)`.
 */
export async function addFamilyMember(w: SeededWedding): Promise<TestFamilyMember> {
  const user = await createUser();
  const { error } = await serviceClient()
    .from("memberships")
    .insert({ wedding_id: w.weddingId, user_id: user.id, role: "family" });
  if (error) throw new Error(`seed: family membership: ${error.message}`);
  return { user, client: await signInAs(user) };
}

// ------------------------------------------------------------------------------------------ RSVP

/**
 * Same secret as the e2e server (`playwright.config.ts`). The links are made ONLY through
 * `token.ts` and the RPC `rsvp_create_links`, never with the token of `supabase/seeds/05_rsvp.sql`
 * (QA-6: that one is a public constant). Fake data only.
 */
export const RSVP_SECRET = process.env["RSVP_LINK_SECRET"] ?? FAKE_RSVP_LINK_SECRET;

export type SeededLink = { linkId: string; token: string; path: string };
export type RsvpTarget = { groupId: string } | { guestId: string };
export type RsvpSeedAnswer = {
  id: string;
  status: "yes" | "no" | null;
  diet?: string[];
  diet_note?: string | null;
  seen_at?: string | null;
};

/** The link of a group or of a person, as "Crea link" makes it. `shared` = "Condiviso il" today. */
export async function addRsvpLink(
  w: SeededWedding,
  target: RsvpTarget,
  options: { shared?: boolean } = {},
): Promise<SeededLink> {
  const linkId = randomUUID();
  const token = deriveRsvpToken(RSVP_SECRET, linkId);
  const created = await w.wedding.founderClient.rpc("rsvp_create_links", {
    p_items: [
      {
        link_id: linkId,
        token_hash: hashRsvpToken(token),
        ...("groupId" in target ? { group_id: target.groupId } : { guest_id: target.guestId }),
      },
    ] as never,
  });
  const body = created.data as { created?: unknown } | null;
  if (created.error || !Array.isArray(body?.created) || !body.created.includes(linkId)) {
    throw new Error(`seed: rsvp link: ${created.error?.message ?? "not created"}`);
  }
  if (options.shared) {
    const marked = await w.wedding.founderClient.rpc("rsvp_mark_shared", { p_link_id: linkId });
    if (marked.error) throw new Error(`seed: rsvp shared: ${marked.error.message}`);
  }
  return { linkId, token, path: `/rsvp/${token}` };
}

/** The link as the UI would copy it, from its id (the token is derived, never stored). */
export function rsvpLinkOf(linkId: string): SeededLink {
  const token = deriveRsvpToken(RSVP_SECRET, linkId);
  return { linkId, token, path: `/rsvp/${token}` };
}

/** The non-revoked link of a group or person (it was made through the UI), or `null`. */
export async function currentRsvpLink(
  w: SeededWedding,
  target: RsvpTarget,
): Promise<SeededLink | null> {
  const query = serviceClient()
    .from("rsvp_links")
    .select("id")
    .eq("wedding_id", w.weddingId)
    .is("revoked_at", null);
  const rows = await ("groupId" in target
    ? query.eq("group_id", target.groupId)
    : query.eq("guest_id", target.guestId));
  if (rows.error) throw new Error(`seed: current link: ${rows.error.message}`);
  const id = rows.data[0]?.id;
  return id ? rsvpLinkOf(id) : null;
}

export async function revokeRsvpLink(w: SeededWedding, linkId: string): Promise<void> {
  const revoked = await w.wedding.founderClient.rpc("rsvp_revoke_link", { p_link_id: linkId });
  if (revoked.error) throw new Error(`seed: revoke link: ${revoked.error.message}`);
}

/** A guest answer as the public page would save it (the secret-key RPC, no IP key). */
export async function submitRsvp(link: SeededLink, answers: RsvpSeedAnswer[]): Promise<void> {
  const result = await serviceClient().rpc("rsvp_submit", {
    p_token_hash: hashRsvpToken(link.token),
    p_ip_key: null as never,
    p_answers: answers as never,
  });
  const body = result.data as { ok?: unknown } | null;
  if (result.error || body?.ok !== true) {
    throw new Error(`seed: rsvp submit: ${result.error?.message ?? "not saved"}`);
  }
}

/**
 * Locks an IP out of the public RSVP page (BR9: 10 dead links in 15 minutes): the server reads the
 * address from `x-forwarded-for`, so a distinct fake `ip` per test never touches another test.
 */
export async function blockRsvpIp(baseURL: string, ip: string): Promise<void> {
  for (let n = 0; n < 11; n += 1) {
    const token = randomBytes(32).toString("base64url");
    const response = await fetch(new URL(`/rsvp/${token}`, baseURL), {
      headers: { "x-forwarded-for": ip },
      redirect: "manual",
    });
    await response.arrayBuffer();
    if (response.status === 429) return;
  }
  throw new Error("seed: the IP was not locked after 11 dead links");
}

/** A marker inside one dietary note: it must never reach a request, a log or a toast (QA-32). */
export const RSVP_CANARY = "CANARY-nota-7f3a";

export type SeededRsvpTools = {
  groupId: string;
  link: SeededLink;
  /** the 40 people of the group, in order (`Prova1 Esempio1` ... `Prova40 Esempio40`) */
  groupIds: string[];
  /** two people with no link (adults) */
  looseIds: string[];
  /** the numbers the Presenze card must show: the 42 people below plus the 2 spouses (R-06), always "Sì" */
  counts: {
    total: 44;
    yes: 14;
    no: 5;
    pending: 25;
    yesAdults: 11;
    yesChildren: 2;
    yesInfants: 1;
    seats: 14; // infants take a seat now (R-06): 11 + 2 + 1
  };
  /** people with a preference among the "yes" (diet or note) */
  withPrefs: 4;
};

/**
 * The dataset of the R-07 tools: 42 live people added here, 12 "Sì" (9 adults, 2 children, 1 infant),
 * 5 "No", 25 "In attesa"; with the 2 spouses of a new wedding the list has 44 and the "Sì" are 14. 40 of them are the group "Famiglia Esempio" with ONE shared group link and the
 * answers; 2 loose adults have no link. Preferences among the "yes": Prova1 vegetarian, Prova2 vegan +
 * a note with the canary, Prova3 a note only, Prova25 (the infant) lactose-free; Prova4 has none.
 * Category pattern of `seedGuests`: n % 25 = 0 infant, n % 10 = 0 child, else adult.
 */
export async function seedRsvpTools(w: SeededWedding): Promise<SeededRsvpTools> {
  const groupId = await addGuestGroup(w, "Famiglia Esempio");
  const { ids: groupIds } = await seedGuests(w, 40, { groupId });
  const looseIds = [
    await addGuest(w, { firstName: "Libera", lastName: "Uno" }),
    await addGuest(w, { firstName: "Libero", lastName: "Due" }),
  ];
  const link = await addRsvpLink(w, { groupId }, { shared: true });
  const at = (n: number) => groupIds[n - 1]!;
  const yes = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 25];
  const prefs: Record<number, Pick<RsvpSeedAnswer, "diet" | "diet_note">> = {
    1: { diet: ["vegetarian"] },
    2: { diet: ["vegan"], diet_note: `Allergia alle noci ${RSVP_CANARY}` },
    3: { diet: [], diet_note: "Intollerante al nichel" },
    25: { diet: ["lactose_free"] },
  };
  await submitRsvp(link, [
    ...yes.map((n) => ({ id: at(n), status: "yes" as const, ...(prefs[n] ?? {}) })),
    ...[11, 12, 13, 14, 15].map((n) => ({ id: at(n), status: "no" as const })),
  ]);
  return {
    groupId,
    link,
    groupIds,
    looseIds,
    counts: {
      total: 44,
      yes: 14,
      no: 5,
      pending: 25,
      yesAdults: 11,
      yesChildren: 2,
      yesInfants: 1,
      seats: 14,
    },
    withPrefs: 4,
  };
}

/**
 * The couple's deadline, through their own RPC. `nowIso` is the `p_now` the RPC judges "past" by:
 * the default is three days ago, which lets a test set yesterday or today on the real clock (the API
 * refuses a past date at the real now), and the 3-year bound still covers the future. With the e2e
 * test clock pass the clock's instant. `version` = the `deadline_version` read (null = never set).
 */
export async function setDeadlineOf(
  w: SeededWedding,
  until: string | null,
  version: number | null = null,
  nowIso: string = new Date(Date.now() - 3 * 86_400_000).toISOString(),
): Promise<{ version: number; responses_until: string | null }> {
  const set = await w.wedding.founderClient.rpc("rsvp_set_deadline", {
    p_until: until as string,
    p_expected_version: version as number,
    p_now: nowIso,
  });
  if (set.error) throw new Error(`seed: set deadline: ${set.error.message}`);
  return set.data as { version: number; responses_until: string | null };
}

/** A person answered by the couple's own API (source `couple`), as "Segna presenza" would leave it. */
export async function coupleAnswer(
  w: SeededWedding,
  guestId: string,
  status: "yes" | "no",
  extra: { diet?: string[]; note?: string | null } = {},
): Promise<void> {
  const set = await w.wedding.founderClient.rpc("rsvp_set_response", {
    p_guest_id: guestId,
    p_status: status,
    p_diet: extra.diet ?? [],
    p_diet_note: (extra.note ?? null) as string,
    p_expected: null as unknown as string,
  });
  if (set.error) throw new Error(`seed: couple answer: ${set.error.message}`);
}

/**
 * The stored answers of the INVITED people of a wedding, as the DB keeps them (for before/after
 * comparisons). The 2 spouses every new wedding has (R-06) answer "yes" from the start, written by
 * the system and never changed by the flows under test: `storedSpouseAnswers` reads those.
 */
export async function storedAnswers(w: SeededWedding) {
  const spouses = await spouseIdsOf(w);
  const rows = await serviceClient()
    .from("rsvp_responses")
    .select("id,status,diet,diet_note,source,answered_at,updated_at")
    .eq("wedding_id", w.weddingId)
    .order("id");
  if (rows.error) throw new Error(`seed: answers: ${rows.error.message}`);
  return rows.data.filter((r) => !spouses.includes(r.id));
}

/** The answers of the spouses of a wedding (same shape as `storedAnswers`). */
export async function storedSpouseAnswers(w: SeededWedding) {
  const spouses = await spouseIdsOf(w);
  const rows = await serviceClient()
    .from("rsvp_responses")
    .select("id,status,diet,diet_note,source,answered_at,updated_at")
    .eq("wedding_id", w.weddingId)
    .order("id");
  if (rows.error) throw new Error(`seed: spouse answers: ${rows.error.message}`);
  return rows.data.filter((r) => spouses.includes(r.id));
}

async function spouseIdsOf(w: SeededWedding): Promise<string[]> {
  const spouses = await serviceClient()
    .from("guests")
    .select("id")
    .eq("wedding_id", w.weddingId)
    .not("spouse", "is", null);
  if (spouses.error) throw new Error(`seed: spouses: ${spouses.error.message}`);
  return spouses.data.map((g) => g.id);
}

/** The e2e clock at (about) midday in Rome of `day`: a test that reads "today" pins to it (REV-86). */
export const middayOf = (day: string): string => `${day}T10:00:00Z`;

/** The `deadline_version` the couple's RPC would have to be given now (0 = never set). */
export async function deadlineVersionOf(w: SeededWedding): Promise<number> {
  const row = await serviceClient()
    .from("rsvp_settings")
    .select("deadline_version")
    .eq("wedding_id", w.weddingId)
    .maybeSingle();
  if (row.error) throw new Error(`seed: deadline version: ${row.error.message}`);
  return row.data?.deadline_version ?? 0;
}

export type SeededCoupleTools = {
  /** The Rome day used as "today" for the deadline: pin the test clock to `middayOf(today)`. */
  today: string;
  group: string;
  link: SeededLink;
  anna: string;
  luca: string;
  marta: string;
};

/**
 * What the R-07 PR2 screens need to show everything at once (call it on a wedding made with
 * `scenarios: [{ kind: "fixed", date_from }]`): Famiglia Rossi (Anna Sì with a preference and a note,
 * Luca No, Marta no answer), a shared link, the answers given BEFORE the date is chosen (so the date
 * notice counts two people) and a deadline set to today.
 */
export async function seedCoupleTools(w: SeededWedding): Promise<SeededCoupleTools> {
  const group = await addGuestGroup(w, "Famiglia Rossi");
  const anna = await addGuest(w, { firstName: "Anna", lastName: "Rossi", groupId: group });
  const luca = await addGuest(w, { firstName: "Luca", lastName: "Rossi", groupId: group });
  const marta = await addGuest(w, { firstName: "Marta", lastName: "Rossi", groupId: group });
  const link = await addRsvpLink(w, { groupId: group }, { shared: true });
  await submitRsvp(link, [
    { id: anna, status: "yes", diet: ["vegan"], diet_note: "Senza noci" },
    { id: luca, status: "no" },
  ]);
  await chooseDate(w);
  const today = romeDate(0);
  await setDeadlineOf(w, today);
  return { today, group, link, anna, luca, marta };
}

export type QueueRecipient = { name: string; link: SeededLink };

/**
 * Three recipients "Da condividere" for the "Invia i link" queue: the group "Famiglia Bianchi" (four
 * people: its line reads "Anna, Marco e altre 2 persone") and the loose Mario Verdi and Sara Neri,
 * each with a link not yet shared. With `missing` also a loose Gino Esposito with no link (step 1).
 */
export async function seedQueueRecipients(
  w: SeededWedding,
  options: { missing?: boolean } = {},
): Promise<{ recipients: QueueRecipient[] }> {
  const group = await addGuestGroup(w, "Famiglia Bianchi");
  for (const name of ["Anna", "Marco", "Elisa", "Paolo"]) {
    await addGuest(w, { firstName: name, lastName: "Bianchi", groupId: group });
  }
  const mario = await addGuest(w, { firstName: "Mario", lastName: "Verdi" });
  const sara = await addGuest(w, { firstName: "Sara", lastName: "Neri" });
  if (options.missing) await addGuest(w, { firstName: "Gino", lastName: "Esposito" });
  return {
    recipients: [
      { name: "Famiglia Bianchi", link: await addRsvpLink(w, { groupId: group }) },
      { name: "Mario Verdi", link: await addRsvpLink(w, { guestId: mario }) },
      { name: "Sara Neri", link: await addRsvpLink(w, { guestId: sara }) },
    ],
  };
}

/**
 * Takes the date decision: on its only scenario, or on the one that starts on `dateFrom` when the
 * wedding has several (the page and the expiry then know the date).
 */
export async function chooseDate(w: SeededWedding, dateFrom?: string): Promise<void> {
  const decision = await decisionId(w, "date");
  const scenarios = w.wedding.founderClient
    .from("date_scenarios")
    .select("option_id")
    .eq("wedding_id", w.weddingId);
  const option = await (dateFrom ? scenarios.eq("date_from", dateFrom) : scenarios).single();
  if (option.error) throw new Error(`seed: date option: ${option.error.message}`);
  const chosen = await w.wedding.founderClient.rpc("choose_option", {
    p_decision_id: decision,
    p_option_id: option.data.option_id,
  });
  if (chosen.error) throw new Error(`seed: choose date: ${chosen.error.message}`);
}

/** "Se sposti la data": the decision is reopened and taken again on another scenario. */
export async function moveDate(w: SeededWedding, dateFrom: string): Promise<void> {
  const reopened = await w.wedding.founderClient.rpc("reopen_decision", {
    p_decision_id: await decisionId(w, "date"),
    p_reason: "Prova",
  });
  if (reopened.error) throw new Error(`seed: reopen date: ${reopened.error.message}`);
  await chooseDate(w, dateFrom);
}

/** A candidate location, taken as the chosen one. */
export async function chooseLocation(
  w: SeededWedding,
  title: string,
  comune?: string,
): Promise<void> {
  const option = await addLocation(w, title, comune ? { comune } : {});
  const chosen = await w.wedding.founderClient.rpc("choose_option", {
    p_decision_id: await decisionId(w, "location"),
    p_option_id: option,
  });
  if (chosen.error) throw new Error(`seed: choose location: ${chosen.error.message}`);
}

// ------------------------------------------------------------------------------------------ gifts

/**
 * Lista nozze (FEAT-2026-009). Every call writes through the founder's JWT (the RLS path of the app)
 * except `seedGiftItems`, which uses the secret key to reach 200 live items fast. BR9: names are
 * invented and say so ("... finto"); one wedding per test, so nothing is shared with another spec.
 */
export type SeedGiftItem = {
  name: string;
  kind?: "item" | "fund";
  /** price (item) or goal (fund), in cents; `null` / omitted = none */
  amountCents?: number | null;
  url?: string | null;
  notes?: string | null;
  /** a Regalo promised to someone (`promisedBy` null = promised, no name) */
  promised?: boolean;
  promisedBy?: string | null;
  /** soft-deleted AFTER the received gifts were added (BR4) */
  deleted?: boolean;
};

export async function addGiftItem(w: SeededWedding, item: SeedGiftItem): Promise<string> {
  const db = w.wedding.founderClient;
  const inserted = await db
    .from("gift_items")
    .insert({
      wedding_id: w.weddingId,
      kind: item.kind ?? "item",
      name: item.name,
      amount_cents: item.amountCents ?? null,
      url: item.url ?? null,
      notes: item.notes ?? null,
      promised: item.promised ?? item.promisedBy != null,
      promised_by: item.promisedBy ?? null,
    })
    .select("id")
    .single();
  if (inserted.error) throw new Error(`seed: gift item: ${inserted.error.message}`);
  return inserted.data.id;
}

/** Soft-deletes an item the way the app does (the row stays, marked). */
export async function deleteGiftItem(w: SeededWedding, id: string): Promise<void> {
  const gone = await w.wedding.founderClient
    .from("gift_items")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id);
  if (gone.error) throw new Error(`seed: gift item deleted: ${gone.error.message}`);
}

export type SeedGiftReceived = {
  /** the item it is for; `null` / omitted = off list (then `what` is required) */
  itemId?: string | null;
  giver: string;
  what?: string | null;
  amountCents?: number | null;
  /** YYYY-MM-DD (default: three days ago in Rome) */
  receivedOn?: string;
  thankedOn?: string | null;
  notes?: string | null;
  deleted?: boolean;
};

export async function addGiftReceived(w: SeededWedding, r: SeedGiftReceived): Promise<string> {
  const db = w.wedding.founderClient;
  const itemId = r.itemId ?? null;
  const inserted = await db
    .from("gifts_received")
    .insert({
      wedding_id: w.weddingId,
      item_id: itemId,
      giver: r.giver,
      what: itemId ? null : (r.what ?? "Busta finta"),
      amount_cents: r.amountCents ?? null,
      received_on: r.receivedOn ?? romeDate(-3),
      thanked_on: r.thankedOn ?? null,
      notes: r.notes ?? null,
    })
    .select("id")
    .single();
  if (inserted.error) throw new Error(`seed: gift received: ${inserted.error.message}`);
  if (r.deleted) {
    const gone = await db
      .from("gifts_received")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", inserted.data.id);
    if (gone.error) throw new Error(`seed: gift received deleted: ${gone.error.message}`);
  }
  return inserted.data.id;
}

/** `count` live items "Voce finta N" in one go, with the secret key (limit tests: 200). */
export async function seedGiftItems(w: SeededWedding, count: number): Promise<void> {
  const rows = Array.from({ length: count }, (_, i) => ({
    wedding_id: w.weddingId,
    kind: "item" as const,
    name: `Voce finta ${i + 1}`,
  }));
  const inserted = await serviceClient().from("gift_items").insert(rows);
  if (inserted.error) throw new Error(`seed: gift items: ${inserted.error.message}`);
}

/** The couple's switch "Mostra la lista agli invitati", through their own RPC (FEAT-2026-016). */
export async function setGiftsVisible(w: SeededWedding, visible: boolean): Promise<void> {
  const set = await w.wedding.founderClient.rpc("gifts_set_visible", { p_visible: visible });
  if (set.error) throw new Error(`seed: gifts visible: ${set.error.message}`);
}

/** A guest's choice as the public page would save it (the secret-key RPC, no IP key). Returns the outcome. */
export async function giftChoose(
  link: SeededLink,
  itemId: string,
  op: "reserve" | "cancel" = "reserve",
  /** The kind the page showed (`p_kind`): "fund" for a Quota. */
  kind: "item" | "fund" = "item",
): Promise<string> {
  const result = await serviceClient().rpc("rsvp_gift_choose", {
    p_token_hash: hashRsvpToken(link.token),
    p_ip_key: null as never,
    p_item_id: itemId,
    p_op: op,
    p_kind: kind,
  });
  const body = result.data as { ok?: unknown; outcome?: unknown } | null;
  if (result.error || body?.ok !== true || typeof body.outcome !== "string") {
    throw new Error(`seed: gift choose: ${result.error?.message ?? JSON.stringify(body)}`);
  }
  return body.outcome;
}

/** The reservations of a wedding as stored (for assertions). */
export async function giftReservationsOf(w: SeededWedding) {
  const rows = await serviceClient()
    .from("gift_reservations")
    .select("id,item_id,kind,group_id,guest_id")
    .eq("wedding_id", w.weddingId);
  if (rows.error) throw new Error(`seed: gift reservations: ${rows.error.message}`);
  return rows.data;
}

/** An `other_costs` row as the seed writes it (FEAT-2026-013): fake names only, amounts in cents. */
export type SeedOtherCost = {
  name: string;
  /** Budget category id (see `budgetCategoryId`). */
  categoryId: string;
  kind: "per_person" | "one_off" | "per_unit";
  amountCents: number;
  /** `per_person` only: null/absent = same as adults. */
  childAmountCents?: number | null;
  /** `per_unit` only. */
  quantity?: number | null;
  /** "Contalo nel totale" (default true). */
  included?: boolean;
};

// The generated types may not list `other_costs` yet (T1): a minimal structural view is enough here.
type CostsTable = {
  from(table: "other_costs"): {
    insert(rows: unknown): {
      select(columns: string): PromiseLike<{
        data: { id: string }[] | null;
        error: { message: string } | null;
      }>;
    };
    update(values: unknown): {
      eq(column: string, value: string): PromiseLike<{ error: { message: string } | null }>;
    };
  };
};
const costsOf = (): CostsTable => serviceClient() as unknown as CostsTable;

const costRow = (w: SeededWedding, c: SeedOtherCost) => ({
  wedding_id: w.weddingId,
  category_id: c.categoryId,
  name: c.name,
  kind: c.kind,
  amount_cents: c.amountCents,
  child_amount_cents: c.kind === "per_person" ? (c.childAmountCents ?? null) : null,
  quantity: c.kind === "per_unit" ? (c.quantity ?? 1) : null,
  included: c.included ?? true,
});

/** One cost with the secret key (the guards still run: limit, category). Returns its id. */
export async function addOtherCost(w: SeededWedding, c: SeedOtherCost): Promise<string> {
  const inserted = await costsOf().from("other_costs").insert(costRow(w, c)).select("id");
  if (inserted.error || !inserted.data?.[0]) {
    throw new Error(`seed: other cost: ${inserted.error?.message ?? "no row"}`);
  }
  return inserted.data[0].id;
}

/** Soft-deletes a cost, as the app's "Elimina" does (the guard needs no category check for this). */
export async function deleteOtherCost(w: SeededWedding, id: string): Promise<void> {
  const gone = await costsOf()
    .from("other_costs")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id);
  if (gone.error) throw new Error(`seed: delete other cost: ${gone.error.message}`);
}

/**
 * `count` live costs "Costo finto N" ("Una volta sola", € 10 each) in one category, with the secret
 * key, so the limit cases start from 99 (the 100th goes through the UI) or 100 (the add is disabled)
 * live costs without 100 sheet round trips. Rows are inserted in batches of 50: the guard counts the
 * live rows under an advisory lock for every row.
 */
export async function seedOtherCosts(
  w: SeededWedding,
  count: number,
  categoryId: string,
): Promise<void> {
  for (let start = 0; start < count; start += 50) {
    const rows = Array.from({ length: Math.min(50, count - start) }, (_, i) =>
      costRow(w, {
        name: `Costo finto ${start + i + 1}`,
        categoryId,
        kind: "one_off",
        amountCents: 1000,
      }),
    );
    const inserted = await costsOf().from("other_costs").insert(rows).select("id");
    if (inserted.error) throw new Error(`seed: other costs: ${inserted.error.message}`);
  }
}

/** The rows of a wedding as stored, deleted ones included (for assertions). */
export async function giftRowsOf(w: SeededWedding) {
  const items = await serviceClient().from("gift_items").select("*").eq("wedding_id", w.weddingId);
  const received = await serviceClient()
    .from("gifts_received")
    .select("*")
    .eq("wedding_id", w.weddingId);
  if (items.error || received.error) {
    throw new Error(`seed: gift rows: ${(items.error ?? received.error)!.message}`);
  }
  return { items: items.data, received: received.data };
}

export type SeededGifts = {
  /** ids by role, for the specs that act on one row */
  plate: string;
  vase: string;
  lamp: string;
  tripFund: string;
  noGoalFund: string;
  emptyFund: string;
  overFund: string;
  /** the received gifts that still wait for a thank-you, newest first */
  toThank: string[];
};

/**
 * The ONE rich state of the page (QA-13: axe on 12 themes only here): a Regalo promised, one received,
 * one still to give; the four states of a Quota (below the goal, no goal, nothing yet, past the goal);
 * received gifts to thank and thanked ones, one off list. Dates are relative to today (Rome).
 */
export async function seedGiftsRich(w: SeededWedding): Promise<SeededGifts> {
  const plate = await addGiftItem(w, {
    name: "Servizio di piatti finto",
    amountCents: 9_550,
    url: "https://esempio.invalid/piatti",
  });
  const vase = await addGiftItem(w, { name: "Vaso finto", promisedBy: "Zia Finta" });
  const lamp = await addGiftItem(w, { name: "Lampada finta", amountCents: 12_000 });
  const tripFund = await addGiftItem(w, {
    name: "Viaggio di nozze finto",
    kind: "fund",
    amountCents: 300_000,
  });
  const noGoalFund = await addGiftItem(w, { name: "Casa finta", kind: "fund" });
  const emptyFund = await addGiftItem(w, {
    name: "Cena finta",
    kind: "fund",
    amountCents: 50_000,
  });
  const overFund = await addGiftItem(w, {
    name: "Giardino finto",
    kind: "fund",
    amountCents: 100_000,
  });
  const toThankPlate = await addGiftReceived(w, {
    itemId: plate,
    giver: "Anna Esempio",
    receivedOn: romeDate(-1),
  });
  const trip1 = await addGiftReceived(w, {
    itemId: tripFund,
    giver: "Zii Finti",
    amountCents: 120_000,
    receivedOn: romeDate(-2),
  });
  await addGiftReceived(w, {
    itemId: noGoalFund,
    giver: "Cugini Finti",
    amountCents: 20_000,
    receivedOn: romeDate(-4),
    thankedOn: romeDate(-3),
  });
  await addGiftReceived(w, {
    itemId: overFund,
    giver: "Amici Finti",
    amountCents: 150_000,
    receivedOn: romeDate(-5),
    thankedOn: romeDate(-4),
  });
  const envelope = await addGiftReceived(w, {
    giver: "Colleghi Finti",
    what: "Busta finta",
    amountCents: 20_000,
    receivedOn: romeDate(-6),
  });
  return {
    plate,
    vase,
    lamp,
    tripFund,
    noGoalFund,
    emptyFund,
    overFund,
    toThank: [toThankPlate, trip1, envelope],
  };
}

export async function seedWedding(
  options: {
    rite?: Rite;
    scenarios?: SeedScenario[];
    budgetCents?: number | null;
    names?: { a: string; b: string };
    withPartnerB?: boolean;
    role?: "sposo" | "sposa";
    /** `false`: no milestone tasks (only what the test adds), to test phases deterministically. */
    templateTasks?: boolean;
  } = {},
): Promise<SeededWedding> {
  const wedding = await createWedding(options.role ?? "sposo");
  const a = wedding.founderClient;
  const names = options.names ?? { a: "Tito", b: "Jolanda" };
  const withB = options.withPartnerB ?? true;
  const partnerB = withB ? await addPartnerB(wedding) : null;

  const rite = options.rite ?? "civile";
  const rows = await a.from("weddings").update({ rite }).eq("id", wedding.weddingId);
  if (rows.error) throw new Error(`seed: rite: ${rows.error.message}`);
  await a.from("wedding_partners").update({ first_name: names.a }).eq("slot", "A");
  if (withB) await a.from("wedding_partners").update({ first_name: names.b }).eq("slot", "B");

  const tasks = (options.templateTasks === false ? [] : generateTasks(rite, null)).map((task) => {
    const offset = getMilestone(task.templateKey)?.offset ?? null;
    return {
      template_key: task.templateKey,
      template_version: task.templateVersion,
      title: task.title,
      advice: task.advice,
      category: task.category,
      offset: offset ? { ...offset } : null,
    };
  });
  const done = await a.rpc("complete_onboarding", {
    p_scenarios: (options.scenarios ?? []) as never,
    p_tasks: tasks as never,
  });
  if (done.error) throw new Error(`seed: complete_onboarding: ${done.error.message}`);

  const categories = await a.from("budget_categories").insert(
    DEFAULT_BUDGET_CATEGORIES.map((c) => ({
      wedding_id: wedding.weddingId,
      name: c.name,
      default_key: c.key,
      sort_order: c.sortOrder,
    })),
  );
  if (categories.error) throw new Error(`seed: categories: ${categories.error.message}`);
  if (options.budgetCents) {
    const total = await a.from("budget_versions").insert({
      wedding_id: wedding.weddingId,
      total_cents: options.budgetCents,
      reason: "Budget iniziale",
    });
    if (total.error) throw new Error(`seed: total: ${total.error.message}`);
  }
  return { wedding, partnerB, weddingId: wedding.weddingId };
}

/**
 * A supplier as "Salva il fornitore" makes it (FEAT-2026-034): the founder's client and the app's own RPC. `item`
 * is the Soldi block of `save_supplier` (`new`, `agree`, `link`) or `null` for contacts only. Invented data only.
 */
export async function saveSupplier(
  w: SeededWedding,
  contacts: {
    name: string;
    contact_name?: string;
    phone?: string;
    email?: string;
    site?: string;
    notes?: string;
  },
  item: Record<string, unknown> | null = null,
  payments: {
    kind: "deposit" | "balance";
    amount_cents: number;
    due_date: string | null;
    paid?: boolean;
    paid_on?: string;
  }[] = [],
): Promise<{ supplierId: string; itemId: string | null }> {
  const saved = await w.wedding.founderClient.rpc("save_supplier", {
    p_supplier: { wedding_id: w.weddingId, request_key: randomUUID(), ...contacts },
    p_item: item,
    p_payments: payments,
  } as never);
  if (saved.error) throw new Error(`seed: supplier: ${saved.error.message}`);
  const body = saved.data as unknown as { supplier_id: string; item_id: string | null };
  return { supplierId: body.supplier_id, itemId: body.item_id };
}

/** The `item` block of a new agreed Soldi item, for `saveSupplier`. */
export async function agreedItem(
  w: SeededWedding,
  categoryKey: string,
  description: string,
  cents: number,
): Promise<Record<string, unknown>> {
  return {
    mode: "new",
    category_id: await budgetCategoryId(w, categoryKey),
    description,
    planned_cents: cents,
    agreed_cents: cents,
  };
}
