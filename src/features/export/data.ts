import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildExport,
  lastExport,
  type LastExport,
  type ExportBundle,
  type ExportBudgetItem,
  type ExportDateScenario,
  type ExportInput,
  type ExportLocationEstimate,
  type ExportOption,
  type ExportTask,
} from "@/domain/export";
import type {
  BudgetCategory,
  BudgetVersion,
  ItemStatus,
  Payment,
  PaymentKind,
} from "@/domain/budget";
import { GuestsLoadError, loadGuests } from "@/features/guests/data";
import { isPlainDate, type PlainDate } from "@/lib/dates/plain-date";
import { displayName } from "@/lib/display-name";
import type { Database } from "@/lib/supabase/database.types";
import { classifyDbError } from "@/lib/supabase/errors";

/**
 * Reads everything the wedding has, as the signed-in user sees it (RLS is the only authorization),
 * and hands it to the pure `buildExport`. Columns are listed on purpose: nothing secret is ever
 * selected (no `invitations`, no user ids of accounts), and `buildExport` strips forbidden keys
 * again. Nothing here imports Next.js, so the integration tests drive it directly.
 *
 * The partners' emails ARE exported on purpose: AC42 asks for the settings and this is the couple's
 * own data. Ten tables are read in parallel, each paged, with no common snapshot: a write between
 * two pages could repeat or skip a row (negligible for two people).
 */
export type Db = SupabaseClient<Database>;

/** A failed read of the export. `infra` is set for a paused/unreachable service. */
export class ExportLoadError extends Error {
  readonly infra: "paused" | "unreachable" | null;
  constructor(what: string, cause: unknown, infra?: "paused" | "unreachable" | null) {
    super(`Esportazione: ${what}`, { cause });
    this.name = "ExportLoadError";
    this.infra = infra === undefined ? classifyDbError(cause) : infra;
  }
}

type Page<T> = { data: T[] | null; error: { message: string; code?: string } | null };

const PAGE_SIZE = 500; // below the API's `max_rows` (1000)

/** Reads a table page by page (ordered by a unique key in `page`), so no row is cut by the API cap. */
async function allRows<T>(
  what: string,
  page: (from: number, to: number) => PromiseLike<Page<T>>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const result = await page(from, from + PAGE_SIZE - 1);
    if (result.error) throw new ExportLoadError(what, result.error);
    const batch = result.data ?? [];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) return rows;
  }
}

const ITEM_STATUSES: readonly string[] = ["planned", "agreed", "cancelled"];
const PAYMENT_KINDS: readonly string[] = ["deposit", "balance", "other"];

const WEDDING_COLUMNS =
  "id, rite, guest_band, style_label, style_note, region, comune, theme_id, onboarding_answers, onboarding_unknown, onboarding_completed_at, manual_reference_option_id, applied_reference_date, created_at, updated_at";

/**
 * Guests, groups and tables, deleted ones included and marked (AC22), through the paged and
 * de-duplicated read of the guests module (no truncation at 1200+ people, AC12). A missing
 * table (code deployed before the migration) is an empty list, not an error. Any other failure
 * is an `ExportLoadError` with NO cause attached: the cause of a guests read could carry a
 * database message, and personal values must not reach logs or results (ADR-0002).
 */
export async function gatherGuests(
  db: Db,
): Promise<Pick<ExportInput, "guests" | "guestGroups" | "guestTables">> {
  let snapshot;
  try {
    snapshot = await loadGuests(db);
  } catch (error) {
    if (error instanceof GuestsLoadError) {
      if (error.code === "not_migrated") return { guests: [], guestGroups: [], guestTables: [] };
      throw new ExportLoadError("invitati", undefined, error.infra);
    }
    throw new ExportLoadError("invitati", undefined, null);
  }
  // The fields of M1/M2 are absent when `loadGuests` fell back to an older schema level: the keys
  // are still in the file, with their neutral values (AC14, AC28).
  return {
    guests: snapshot.guests.map((guest) => {
      const g = guest as typeof guest & NewGuestFields;
      return {
        id: g.id,
        firstName: g.firstName,
        lastName: g.lastName,
        category: g.category,
        side: g.side,
        phone: g.phone,
        email: g.email,
        notes: g.notes,
        groupId: g.groupId,
        tableId: g.tableId,
        seat: g.seat ?? null,
        witness: g.witness ?? false,
        spouse: g.spouse ?? null,
        // Absent below schema level m3 (`loadGuests` falls back): the key stays, as `false`.
        partyOnly: g.partyOnly ?? false,
        deleted: g.deletedAt !== null,
        deletedAt: g.deletedAt,
      };
    }),
    guestGroups: snapshot.groups.map((g) => ({
      id: g.id,
      name: g.name,
      deleted: g.deletedAt !== null,
      deletedAt: g.deletedAt,
    })),
    guestTables: snapshot.tables.map((table) => {
      const t = table as typeof table & NewTableFields;
      return {
        id: t.id,
        name: t.name,
        capacity: t.capacity,
        shape: t.shape ?? "round",
        posX: t.posX ?? null,
        posY: t.posY ?? null,
        spouses: t.spouses ?? false,
        seatWitnesses: t.seatWitnesses ?? false,
        deleted: t.deletedAt !== null,
        deletedAt: t.deletedAt,
      };
    }),
  };
}

/** Optional on purpose: absent below the M1/M2 schema levels (`loadGuests` falls back). */
type NewGuestFields = {
  seat?: number | null;
  witness?: boolean;
  spouse?: "A" | "B" | null;
  partyOnly?: boolean;
};
type NewTableFields = {
  shape?: "round" | "rect" | "rect_v";
  posX?: number | null;
  posY?: number | null;
  spouses?: boolean;
  seatWitnesses?: boolean;
};

const NOT_MIGRATED_CODES: ReadonlySet<string> = new Set(["42P01", "PGRST205", "PGRST202"]);

/**
 * The deadline of the answers, read on its OWN: new code on an old schema has the answers and the
 * links but not `rsvp_settings`, and that must not empty them (REV-63). A missing table or no row
 * means no deadline; any other failure is an `ExportLoadError` without cause.
 */
async function readSettings(db: Db): Promise<{ responsesUntil: PlainDate | null }> {
  const none = { responsesUntil: null };
  try {
    // One row per wedding at most (RLS scopes it).
    const r = await db.from("rsvp_settings").select("responses_until").limit(1).maybeSingle();
    if (r.error) {
      if (r.error.code && NOT_MIGRATED_CODES.has(r.error.code)) return none;
      throw r.error;
    }
    const until = r.data?.responses_until;
    return { responsesUntil: until && isPlainDate(until) ? until : null };
  } catch (error) {
    throw new ExportLoadError("scadenza delle risposte", undefined, classifyDbError(error));
  }
}

/**
 * RSVP answers and link STATES (AC13, QA-16). Columns are listed: `token_hash` has no column grant
 * and is never selected. A missing table (code deployed before the migration) is an empty list.
 * Any other failure is an `ExportLoadError` without cause (a diet note could sit in a message).
 */
export async function gatherRsvp(
  db: Db,
): Promise<Required<Pick<ExportInput, "rsvpResponses" | "rsvpLinks" | "rsvpSettings">>> {
  try {
    const [responses, links, settings] = await Promise.all([
      allRows("presenze", (from, to) =>
        db
          .from("rsvp_responses")
          .select("id, status, diet, diet_note, source, answered_at")
          .order("id")
          .range(from, to),
      ),
      allRows("link delle presenze", (from, to) =>
        db
          .from("rsvp_links")
          .select("id, group_id, guest_id, created_at, revoked_at, shared_at")
          .order("id")
          .range(from, to),
      ),
      readSettings(db),
    ]);
    return {
      rsvpSettings: settings,
      rsvpResponses: responses.map((r) => ({
        guestId: r.id,
        status: r.status,
        diet: r.diet,
        dietNote: r.diet_note,
        source: r.source,
        answeredAt: r.answered_at,
      })),
      rsvpLinks: links.map((l) => ({
        id: l.id,
        groupId: l.group_id,
        guestId: l.guest_id,
        createdAt: l.created_at,
        revokedAt: l.revoked_at,
        sharedAt: l.shared_at,
      })),
    };
  } catch (error) {
    const cause = error instanceof ExportLoadError ? error.cause : error;
    const code = (cause as { code?: string } | null)?.code;
    if (code && NOT_MIGRATED_CODES.has(code)) {
      return { rsvpResponses: [], rsvpLinks: [], rsvpSettings: { responsesUntil: null } };
    }
    throw new ExportLoadError(
      "presenze",
      undefined,
      error instanceof ExportLoadError ? error.infra : classifyDbError(error),
    );
  }
}

/** Gifts tables missing (old schema) or `select` denied: the keys stay, as empty arrays. */
const GIFTS_UNAVAILABLE: ReadonlySet<string> = new Set([...NOT_MIGRATED_CODES, "42501"]);

/**
 * The gift list and the received gifts, deleted ones included and marked (AC13), read page by page
 * (the export is the only backup: no row may be cut at 1000, PO-1). Ordered by a unique key. Each
 * table has its own fallback to `[]`; any other failure is an `ExportLoadError` without cause
 * (names and amounts of third parties must not reach logs).
 */
export async function gatherGifts(
  db: Db,
): Promise<Required<Pick<ExportInput, "giftItems" | "giftsReceived">>> {
  const missing = (e: { code?: string }): boolean => !!e.code && GIFTS_UNAVAILABLE.has(e.code);
  try {
    const [items, received] = await Promise.all([
      allRows("lista nozze", (from, to) =>
        db
          .from("gift_items")
          .select("id, kind, name, url, amount_cents, notes, promised, promised_by, deleted_at")
          .order("id")
          .range(from, to),
      ).catch(swallow(missing, [])),
      allRows("regali ricevuti", (from, to) =>
        db
          .from("gifts_received")
          .select(
            "id, item_id, giver, what, amount_cents, received_on, thanked_on, notes, deleted_at",
          )
          .order("received_on")
          .order("id")
          .range(from, to),
      ).catch(swallow(missing, [])),
    ]);
    return {
      giftItems: items.map((i) => ({
        id: i.id,
        kind: i.kind === "fund" ? ("fund" as const) : ("item" as const),
        name: i.name,
        url: i.url,
        amountCents: i.amount_cents,
        notes: i.notes,
        promised: i.promised,
        promisedBy: i.promised_by,
        deleted: i.deleted_at !== null,
        deletedAt: i.deleted_at,
      })),
      // Never dropped: a date that is not a plain date stays as the raw string (REV-6, backup).
      giftsReceived: received.map((r) => ({
        id: r.id,
        itemId: r.item_id,
        giver: r.giver,
        what: r.what,
        amountCents: r.amount_cents,
        receivedOn: r.received_on,
        thankedOn: r.thanked_on,
        notes: r.notes,
        deleted: r.deleted_at !== null,
        deletedAt: r.deleted_at,
      })),
    };
  } catch (error) {
    throw new ExportLoadError(
      "regali",
      undefined,
      error instanceof ExportLoadError ? error.infra : classifyDbError(error),
    );
  }
}

/**
 * The guests' choices on the gift list and the switch (R-15), read on their OWN so an old schema
 * without the tables gives `[]` / `false` and never breaks the rest. Paged, ordered by a unique
 * key. The recipient is only ids (no names). Any other failure is an `ExportLoadError` without cause.
 */
export async function gatherGiftReservations(
  db: Db,
): Promise<Required<Pick<ExportInput, "giftReservations" | "giftSettings">>> {
  const missing = (e: { code?: string }): boolean => !!e.code && NOT_MIGRATED_CODES.has(e.code);
  try {
    const [rows, settings] = await Promise.all([
      allRows("prenotazioni dei regali", (from, to) =>
        db
          .from("gift_reservations")
          .select("id, item_id, kind, group_id, guest_id, created_at")
          .order("id")
          .range(from, to),
      ).catch(swallow(missing, [])),
      // One row per wedding at most (RLS scopes it); no row = on (the list starts visible);
      // a missing table (old schema) has no list at all, so false.
      db.from("gift_settings").select("visible").limit(1).maybeSingle(),
    ]);
    if (settings.error && !missing(settings.error)) throw settings.error;
    return {
      giftReservations: rows.map((r) => ({
        id: r.id,
        itemId: r.item_id,
        type: r.kind === "fund" ? ("participation" as const) : ("reservation" as const),
        groupId: r.group_id,
        guestId: r.guest_id,
        createdAt: r.created_at,
      })),
      giftSettings: { visibleToGuests: settings.error ? false : (settings.data?.visible ?? true) },
    };
  } catch (error) {
    throw new ExportLoadError(
      "prenotazioni dei regali",
      undefined,
      error instanceof ExportLoadError ? error.infra : classifyDbError(error),
    );
  }
}

/**
 * The estimated vendor costs (`other_costs`), deleted ones included and marked, read on their OWN
 * (P5) so an old schema without the table gives `[]` and never breaks the rest (P6). Paged, ordered
 * by a unique key; any other failure is an `ExportLoadError` without cause.
 */
export async function gatherOtherCosts(
  db: Db,
): Promise<Required<Pick<ExportInput, "otherCosts">>> {
  // Only "table missing": RLS gives an empty set, never 42501, so a denial here is a real fault
  // that must not silently drop the costs from the only backup.
  const missing = (e: { code?: string }): boolean => !!e.code && NOT_MIGRATED_CODES.has(e.code);
  try {
    const rows = await allRows("costi", (from, to) =>
      db
        .from("other_costs")
        .select(
          "id, name, category_id, kind, amount_cents, child_amount_cents, quantity, included, deleted_at",
        )
        .order("id")
        .range(from, to),
    ).catch(swallow(missing, []));
    return {
      otherCosts: rows.map((r) => ({
        id: r.id,
        name: r.name,
        categoryId: r.category_id,
        kind: r.kind as NonNullable<ExportInput["otherCosts"]>[number]["kind"],
        amountCents: r.amount_cents,
        childAmountCents: r.child_amount_cents,
        quantity: r.quantity,
        included: r.included,
        deleted: r.deleted_at !== null,
        deletedAt: r.deleted_at,
      })),
    };
  } catch (error) {
    throw new ExportLoadError(
      "costi",
      undefined,
      error instanceof ExportLoadError ? error.infra : classifyDbError(error),
    );
  }
}

/**
 * The operators of the vendor costs (`other_cost_operators`), deleted ones included, read on their
 * OWN so an old schema without the table gives `[]`. Ordered by `seq` (typed order, stable output);
 * `seq` itself is never selected into the file. Any other failure is an `ExportLoadError` without cause.
 */
export async function gatherOperators(db: Db): Promise<Required<Pick<ExportInput, "operators">>> {
  const missing = (e: { code?: string }): boolean => !!e.code && NOT_MIGRATED_CODES.has(e.code);
  try {
    const rows = await allRows("operatori", (from, to) =>
      db
        .from("other_cost_operators")
        .select("id, role, other_cost_id, deleted_at")
        .order("seq")
        .order("id")
        .range(from, to),
    ).catch(swallow(missing, []));
    return {
      operators: rows.map((r) => ({
        id: r.id,
        role: r.role,
        otherCostId: r.other_cost_id,
        deletedAt: r.deleted_at,
      })),
    };
  } catch (error) {
    throw new ExportLoadError(
      "operatori",
      undefined,
      error instanceof ExportLoadError ? error.infra : classifyDbError(error),
    );
  }
}

/** Missing table or column: code deployed before the location-costs migration. */
const COSTS_NOT_MIGRATED: ReadonlySet<string> = new Set([
  ...NOT_MIGRATED_CODES,
  "42703",
  "PGRST204",
]);

type CostFields = Pick<
  ExportOption,
  "pricePerPerson" | "partyPricePerPerson" | "costItems" | "operatorPriceCents"
>;

type LocationCosts = {
  readonly options: ReadonlyMap<string, CostFields>;
  readonly budgetLinks: ReadonlyMap<string, string | null>;
  readonly otherCostLinks: ReadonlyMap<string, string | null>;
  readonly estimate: ExportLocationEstimate | null;
};

/**
 * Location costs, read on their OWN with a fallback (as REV-63 for `rsvp_settings`): new code on the
 * old schema has options and budget items but not the new columns/table, and that must not break
 * the export. A missing table/column leaves that part empty; any other failure is an
 * `ExportLoadError` without cause. Deleted options are read too (their costs stay in the file).
 */
export async function gatherLocationCosts(db: Db): Promise<LocationCosts> {
  const missing = (e: { code?: string }): boolean => !!e.code && COSTS_NOT_MIGRATED.has(e.code);
  const options = new Map<string, CostFields>();
  const budgetLinks = new Map<string, string | null>();
  const otherCostLinks = new Map<string, string | null>();
  let estimate: ExportLocationEstimate | null = null;
  try {
    // The party prices and headcount come from a migration of their own (FEAT-2026-012): each has
    // its own select and fallback, so the older reads above keep their data on an older schema.
    // The operator price (R-14) is the same: its own select and fallback.
    const [operatorOpts, partyOpts, partyEst] = await Promise.all([
      allRows("prezzo operatore delle location", (from, to) =>
        db.from("decision_options").select("id, operator_price_cents").order("id").range(from, to),
      ).catch(swallow(missing, [])),
      allRows("prezzi party delle location", (from, to) =>
        db
          .from("decision_options")
          .select("id, party_price_adult_cents, party_price_child_cents, party_price_infant_cents")
          .order("id")
          .range(from, to),
      ).catch(swallow(missing, [])),
      db
        .from("location_estimates")
        .select("manual_party_adults, manual_party_children, manual_party_infants")
        .limit(1)
        .maybeSingle(),
    ]);
    // The link to a cost comes from its own migration (R-11): own select and fallback, so
    // `locationOptionId` survives a schema that has only the location link.
    const costLinks = await allRows("voci collegate ai costi", (from, to) =>
      db.from("budget_items").select("id, other_cost_id").order("id").range(from, to),
    ).catch(swallow(missing, []));
    for (const i of costLinks) otherCostLinks.set(i.id, i.other_cost_id);
    const [opts, items, est] = await Promise.all([
      allRows("costi delle location", (from, to) =>
        db
          .from("decision_options")
          .select("id, price_adult_cents, price_child_cents, price_infant_cents, cost_items")
          .order("id")
          .range(from, to),
      ).catch(swallow(missing, [])),
      allRows("voci collegate alle location", (from, to) =>
        db.from("budget_items").select("id, location_option_id").order("id").range(from, to),
      ).catch(swallow(missing, [])),
      db
        .from("location_estimates")
        .select("source, manual_adults, manual_children, manual_infants")
        .limit(1)
        .maybeSingle(),
    ]);
    for (const o of opts) {
      options.set(o.id, {
        pricePerPerson: {
          adultCents: o.price_adult_cents,
          childCents: o.price_child_cents,
          infantCents: o.price_infant_cents,
        },
        // As stored (the DB check already validates it): a backup copies, it does not filter.
        costItems: Array.isArray(o.cost_items) ? o.cost_items : [],
      });
    }
    for (const p of partyOpts) {
      const o = options.get(p.id);
      if (!o) continue;
      options.set(p.id, {
        ...o,
        partyPricePerPerson: {
          adultCents: p.party_price_adult_cents,
          childCents: p.party_price_child_cents,
          infantCents: p.party_price_infant_cents,
        },
      });
    }
    for (const p of operatorOpts) {
      const o = options.get(p.id);
      if (o) options.set(p.id, { ...o, operatorPriceCents: p.operator_price_cents });
    }
    for (const i of items) budgetLinks.set(i.id, i.location_option_id);
    if (partyEst.error && !missing(partyEst.error)) throw partyEst.error;
    if (est.error) {
      if (!missing(est.error)) throw est.error;
    } else if (est.data) {
      estimate = {
        source: est.data.source,
        manualAdults: est.data.manual_adults,
        manualChildren: est.data.manual_children,
        manualInfants: est.data.manual_infants,
        manualPartyAdults: partyEst.data?.manual_party_adults ?? null,
        manualPartyChildren: partyEst.data?.manual_party_children ?? null,
        manualPartyInfants: partyEst.data?.manual_party_infants ?? null,
      };
    }
  } catch (error) {
    throw new ExportLoadError(
      "costi delle location",
      undefined,
      error instanceof ExportLoadError ? error.infra : classifyDbError(error),
    );
  }
  return { options, budgetLinks, otherCostLinks, estimate };
}

/** Turns a "not migrated" failure of a paged read into `fallback`; rethrows anything else. */
function swallow<T>(missing: (e: { code?: string }) => boolean, fallback: T) {
  return (error: unknown): T => {
    if (error instanceof ExportLoadError) {
      const cause = error.cause as { code?: string } | null;
      if (cause && missing(cause)) return fallback;
    }
    throw error;
  };
}

/** Everything of the wedding, mapped to the plain shapes of `domain/export`. */
export async function gatherExportInput(db: Db): Promise<ExportInput> {
  const weddingResult = await db.from("weddings").select(WEDDING_COLUMNS).limit(1).maybeSingle();
  if (weddingResult.error) throw new ExportLoadError("nozze", weddingResult.error);
  if (!weddingResult.data) throw new ExportLoadError("nozze", { message: "wedding not visible" });
  const wedding = weddingResult.data;

  const [
    partners,
    decisions,
    options,
    events,
    scenarios,
    tasks,
    versions,
    categories,
    items,
    payments,
  ] = await Promise.all([
    allRows("partner", (from, to) =>
      db
        .from("wedding_partners")
        .select("id, slot, label, first_name, last_name, email, created_at, user_id")
        .order("slot")
        .range(from, to),
    ),
    allRows("scelte", (from, to) =>
      db
        .from("decisions")
        .select("id, key, type, question, status, chosen_option_id, chosen_at, created_at")
        .order("key")
        .range(from, to),
    ),
    allRows("opzioni", (from, to) =>
      db
        .from("decision_options")
        .select(
          "id, decision_id, title, comune, link, notes, pros, cons, cost_cents, status, deleted_at, created_at, updated_at",
        )
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
    allRows("storico delle scelte", (from, to) =>
      db
        .from("decision_events")
        .select("id, decision_id, kind, option_id, reason, payload, actor_id, at")
        .order("id")
        .range(from, to),
    ),
    allRows("date", (from, to) =>
      db
        .from("date_scenarios")
        .select("id, option_id, kind, date_from, date_to, location_option_id")
        .order("id")
        .range(from, to),
    ),
    allRows("compiti", (from, to) =>
      db
        .from("tasks")
        .select(
          "id, title, notes, advice, category, due_date, status, assignee, reminders_enabled, source, template_key, completed_at, deleted_at, created_at, updated_at",
        )
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
    allRows("storico del budget", (from, to) =>
      db
        .from("budget_versions")
        .select("id, total_cents, reason, created_at")
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
    allRows("categorie", (from, to) =>
      db
        .from("budget_categories")
        .select("id, name, assigned_cents, sort_order, deleted_at")
        .order("sort_order")
        .order("id")
        .range(from, to),
    ),
    allRows("voci", (from, to) =>
      db
        .from("budget_items")
        .select("id, category_id, description, status, planned_cents, agreed_cents, deleted_at")
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
    allRows("pagamenti", (from, to) =>
      db
        .from("payments")
        .select("id, item_id, kind, amount_cents, due_date, paid, paid_on, deleted_at")
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
  ]);

  const costs = await gatherLocationCosts(db);

  const nameOfSlot = new Map(
    partners.map((p) => [
      p.slot,
      displayName({ firstName: p.first_name, label: p.label }, `Partner ${p.slot}`),
    ]),
  );
  // Account ids never leave: an event's author becomes the partner slot plus the display name.
  const partnerOfUser = new Map(
    partners.flatMap((p) => (p.user_id ? [[p.user_id, p] as const] : [])),
  );
  const exportPartners = partners.map((p) => ({
    id: p.id,
    slot: p.slot,
    label: p.label,
    first_name: p.first_name,
    last_name: p.last_name,
    email: p.email,
    created_at: p.created_at,
  }));
  const exportEvents = events.map(({ actor_id, ...rest }) => {
    const author = actor_id ? partnerOfUser.get(actor_id) : undefined;
    return {
      ...rest,
      actor: author
        ? { slot: author.slot, name: nameOfSlot.get(author.slot) ?? `Partner ${author.slot}` }
        : null,
    };
  });
  const assigneeLabel = (assignee: string): string =>
    assignee === "A" || assignee === "B" ? (nameOfSlot.get(assignee) ?? assignee) : "Entrambi";

  const exportTasks: ExportTask[] = tasks.map((t) => ({
    id: t.id,
    title: t.title,
    notes: t.notes,
    category: t.category,
    dueDate: t.due_date && isPlainDate(t.due_date) ? t.due_date : null,
    status: t.status === "done" ? "done" : "todo",
    assigneeLabel: assigneeLabel(t.assignee),
    source: t.source === "template" ? "template" : "user",
    deleted: t.deleted_at !== null,
    // Extra facts that only the JSON carries.
    ...{
      advice: t.advice,
      remindersEnabled: t.reminders_enabled,
      templateKey: t.template_key,
      completedAt: t.completed_at,
      deletedAt: t.deleted_at,
      createdAt: t.created_at,
      updatedAt: t.updated_at,
    },
  }));

  const exportOptions: ExportOption[] = options.map((o) => ({
    id: o.id,
    title: o.title,
    deleted: o.deleted_at !== null,
    status: o.status,
    ...costs.options.get(o.id),
    ...{
      decisionId: o.decision_id,
      comune: o.comune,
      link: o.link,
      notes: o.notes,
      pros: o.pros,
      cons: o.cons,
      costCents: o.cost_cents,
      createdAt: o.created_at,
      updatedAt: o.updated_at,
    },
  }));

  const dateScenarios: ExportDateScenario[] = scenarios.flatMap((s) =>
    isPlainDate(s.date_from)
      ? [
          {
            id: s.id,
            optionId: s.option_id,
            kind: s.kind === "period" ? ("period" as const) : ("fixed" as const),
            dateFrom: s.date_from,
            dateTo: s.date_to && isPlainDate(s.date_to) ? s.date_to : null,
            locationOptionId: s.location_option_id,
          },
        ]
      : [],
  );

  const budgetVersions: BudgetVersion[] = versions.map((v) => ({
    id: v.id,
    totalCents: v.total_cents,
    createdAt: v.created_at,
    reason: v.reason,
  }));
  const budgetCategories: BudgetCategory[] = categories.map((c) => ({
    id: c.id,
    name: c.name,
    assignedCents: c.assigned_cents,
    deleted: c.deleted_at !== null,
    sortOrder: c.sort_order,
  }));
  const budgetItems: ExportBudgetItem[] = items.map((i) => ({
    id: i.id,
    categoryId: i.category_id,
    description: i.description,
    status: (ITEM_STATUSES.includes(i.status) ? i.status : "planned") as ItemStatus,
    plannedCents: i.planned_cents,
    agreedCents: i.agreed_cents,
    deleted: i.deleted_at !== null,
    locationOptionId: costs.budgetLinks.get(i.id) ?? null,
    otherCostId: costs.otherCostLinks.get(i.id) ?? null,
  }));
  const budgetPayments: Payment[] = payments.map((p) => ({
    id: p.id,
    itemId: p.item_id,
    kind: (PAYMENT_KINDS.includes(p.kind) ? p.kind : "other") as PaymentKind,
    amountCents: p.amount_cents,
    dueDate: p.due_date && isPlainDate(p.due_date) ? p.due_date : null,
    paid: p.paid,
    paidOn: p.paid_on && isPlainDate(p.paid_on) ? p.paid_on : null,
    deleted: p.deleted_at !== null,
  }));

  const guestData = await gatherGuests(db);
  const rsvpData = await gatherRsvp(db);
  const giftsData = await gatherGifts(db);
  const reservationsData = await gatherGiftReservations(db);
  const otherCostsData = await gatherOtherCosts(db);
  const operatorsData = await gatherOperators(db);

  return {
    ...operatorsData,
    ...guestData,
    ...rsvpData,
    ...giftsData,
    ...reservationsData,
    ...otherCostsData,
    locationEstimate: costs.estimate,
    wedding,
    partners: exportPartners,
    decisions,
    decisionOptions: exportOptions,
    decisionEvents: exportEvents,
    dateScenarios,
    tasks: exportTasks,
    budgetVersions,
    budgetCategories,
    budgetItems,
    payments: budgetPayments,
  };
}

/** "ultimo export: N giorni fa" for the page, from the caller's own `user_wedding_state`. */
export async function loadLastExport(
  db: Db,
  userId: string,
  today: PlainDate,
): Promise<LastExport> {
  const row = await db
    .from("user_wedding_state")
    .select("last_export_at")
    .eq("user_id", userId)
    .limit(1)
    .maybeSingle();
  if (row.error) throw new ExportLoadError("ultimo export", row.error);
  return lastExport(row.data?.last_export_at ?? null, today);
}

export type PrepareExportResult =
  | { readonly ok: true; readonly bundle: ExportBundle }
  | { readonly ok: false; readonly code: "unreachable" | "unknown"; readonly message: string };

const UNREACHABLE = "Non riesco a raggiungere il servizio. Controlla la connessione e riprova.";
const PAUSED = "L'app è in pausa: riprova più tardi.";
const GENERIC = "Non riesco a preparare il file. Riprova.";

/**
 * Reads, builds the files and records the export (`record_export()`, the date behind "ultimo
 * export"). The date is recorded only once the files exist, so a failed read never counts. `now`
 * stamps `exportedAt` and the file names (Europe/Rome day). Only fixed messages leave here.
 */
export async function prepareExport(db: Db, now: Date): Promise<PrepareExportResult> {
  let bundle: ExportBundle;
  try {
    bundle = buildExport(await gatherExportInput(db), now);
  } catch (error) {
    return failure(error);
  }
  const recorded = await db.rpc("record_export");
  if (recorded.error) {
    // The files are fine and the person asked for them: not recording is only a missing date.
    console.error("export.prepare: record_export failed", { code: recorded.error.code });
  }
  return { ok: true, bundle };
}

function failure(error: unknown): PrepareExportResult {
  const infra = error instanceof ExportLoadError ? error.infra : classifyDbError(error);
  if (infra === "paused") return { ok: false, code: "unreachable", message: PAUSED };
  if (infra === "unreachable") return { ok: false, code: "unreachable", message: UNREACHABLE };
  return { ok: false, code: "unknown", message: GENERIC };
}
