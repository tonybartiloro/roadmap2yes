import type { SupabaseClient } from "@supabase/supabase-js";
import {
  moneyLedger,
  upcomingPayments,
  type BudgetCategory,
  type BudgetItem,
  type ItemStatus,
  type Payment,
  type PaymentKind,
} from "@/domain/budget";
import { countdown, type OpenDecision, type PendingPayment } from "@/domain/home";
import { coupleTitle, loadFirstPartner } from "@/components/couple-names";
import {
  buildNews,
  type AccountEventEntry,
  type AccountEventKind,
  type AuditEntry,
  type DecisionEventEntry,
  type DecisionEventKind,
  type NewsItem,
  type NewsPerson,
  type PhotoEventEntry,
} from "@/domain/news";
import { resolveReference, type ScenarioInput } from "@/domain/timeline";
import { isPlainDate, type PlainDate } from "@/lib/dates/plain-date";
import { displayName } from "@/lib/display-name";
import type { Database } from "@/lib/supabase/database.types";
import { allPages } from "@/lib/supabase/all-pages";
import { classifyDbError } from "@/lib/supabase/errors";
import { loadHomePhotos } from "@/features/photos/home/data";
import { loadSupplierNames } from "@/features/suppliers/reads";
import { loadAutoDone } from "@/features/timeline/auto-done-read";
import { rowToTask } from "@/features/timeline/model";
import {
  buildSteps,
  heroState,
  needsRegister,
  taskProgress,
  reconcileVisit,
  visitFromRow,
  type HomeTask,
  type StateRow,
} from "./model";
import type {
  ActionResult,
  HomeAccess,
  HomeData,
  PaymentsData,
  Person,
  ReferenceData,
  Section,
  Slot,
  StepsData,
  VisitState,
} from "./types";

/**
 * Reads of the Home. Everything runs with the USER'S client (RLS is the only authorization); this
 * file imports nothing from Next.js, so the integration tests drive it directly. The only write is
 * `record_seen()` (once per session, see `SESSION_GAP_MS`) and `dismiss_welcome()`.
 */
export type Db = SupabaseClient<Database>;

/** A failed read. `infra` is set for a paused/unreachable service (the root boundary handles it). */
export class HomeLoadError extends Error {
  readonly infra: "paused" | "unreachable" | null;
  constructor(what: string, cause: unknown) {
    super(`Home: ${what}`, { cause });
    this.name = "HomeLoadError";
    this.infra = classifyDbError(cause);
  }
}

type Loaded<D> = { data: D; error: { message: string; code?: string } | null };

function must<D>(result: Loaded<D>, what: string): NonNullable<D> {
  if (result.error) throw new HomeLoadError(what, result.error);
  return (result.data ?? ([] as unknown)) as NonNullable<D>;
}

/** One block of the page: its failure is contained, except an outage that concerns everything. */
async function section<T>(load: () => Promise<T>): Promise<Section<T>> {
  try {
    return { ok: true, data: await load() };
  } catch (error) {
    if (classifyDbError(error)) throw error;
    return { ok: false };
  }
}

const NEWS_LIMIT = 5;
const PAYMENT_WINDOW_DAYS = 14;
const PAYMENT_LIMIT = 5;
const STATE_COLUMNS = "last_seen_at, previous_seen_at, welcome_dismissed_at";

// ---------------------------------------------------------------------------------------------
// Visit
// ---------------------------------------------------------------------------------------------

function strOrNull(value: unknown): string | null | undefined {
  if (value === null) return null;
  return typeof value === "string" ? value : undefined;
}

/** The `record_seen()` answer, validated (it is `jsonb`). */
function parseStateRow(value: unknown): StateRow | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  const last = strOrNull(v["last_seen_at"]);
  const previous = strOrNull(v["previous_seen_at"]);
  const welcome = strOrNull(v["welcome_dismissed_at"]);
  if (last === undefined || previous === undefined || welcome === undefined) return null;
  return {
    last_seen_at: last,
    previous_seen_at: previous,
    welcome_dismissed_at: welcome,
  };
}

/**
 * Registers this visit and returns the state to show. "Novità" are the changes after
 * `previous_seen_at`, so a reload (same session) must not call `record_seen()` again: that would
 * move the news out of reach before they were read. `nowMs` is the REAL time (the database stamps
 * real time, the injectable clock only drives calendar dates).
 */
export async function registerVisit(db: Db, userId: string, nowMs: number): Promise<VisitState> {
  const read = await db
    .from("user_wedding_state")
    .select(STATE_COLUMNS)
    .eq("user_id", userId)
    .maybeSingle();
  if (read.error) throw new HomeLoadError("stato", read.error);
  const before = read.data;
  if (!needsRegister(before, nowMs)) return visitFromRow(before);

  const seen = await db.rpc("record_seen");
  if (seen.error) {
    if (classifyDbError(seen.error)) throw new HomeLoadError("record_seen", seen.error);
    // Not being able to register must not take the Home down: show it with what is stored.
    console.error("home.registerVisit: record_seen failed", { code: seen.error.code });
    return visitFromRow(before);
  }
  const after = parseStateRow(seen.data);
  return after ? reconcileVisit(before, after) : visitFromRow(before);
}

const UNREACHABLE = "Non riesco a raggiungere il servizio. Controlla la connessione e riprova.";
const PAUSED = "L'app è in pausa: riprova più tardi.";
const GENERIC = "Non sono riuscito a salvare. Riprova tra un attimo.";

/** "Ho capito" on the welcome card. Only fixed messages leave this function (allowlist). */
export async function dismissWelcome(db: Db): Promise<ActionResult> {
  const { error } = await db.rpc("dismiss_welcome");
  if (!error) return { ok: true };
  const infra = classifyDbError(error);
  if (infra === "paused") return { ok: false, code: "unreachable", message: PAUSED };
  if (infra === "unreachable") return { ok: false, code: "unreachable", message: UNREACHABLE };
  return { ok: false, code: error.code === "42501" ? "forbidden" : "unknown", message: GENERIC };
}

// ---------------------------------------------------------------------------------------------
// Shared facts (read once, used by several sections)
// ---------------------------------------------------------------------------------------------

interface DecisionFacts {
  readonly decisions: readonly { id: string; key: string; status: string }[];
  readonly options: readonly { id: string; decision_id: string; title: string; status: string }[];
  readonly scenarios: readonly {
    option_id: string;
    kind: string;
    date_from: string;
    date_to: string | null;
    location_option_id: string | null;
  }[];
  readonly referenceEvents: readonly { option_id: string | null; actor_id: string | null }[];
}

async function loadDecisionFacts(db: Db): Promise<DecisionFacts> {
  const [decisions, options, scenarios] = await Promise.all([
    db.from("decisions").select("id, key, status"),
    db.from("decision_options").select("id, decision_id, title, status").is("deleted_at", null),
    db.from("date_scenarios").select("option_id, kind, date_from, date_to, location_option_id"),
  ]);
  const decisionRows = must(decisions, "decisioni");
  const dateDecision = decisionRows.find((d) => d.key === "date");
  const referenceEvents = dateDecision
    ? must(
        await db
          .from("decision_events")
          .select("option_id, actor_id")
          .eq("decision_id", dateDecision.id)
          .eq("kind", "reference_set")
          .order("at", { ascending: false })
          .order("id", { ascending: false })
          .limit(20),
        "storico del riferimento",
      )
    : [];
  return {
    decisions: decisionRows,
    options: must(options, "opzioni"),
    scenarios: must(scenarios, "date"),
    referenceEvents,
  };
}

interface BudgetFacts {
  readonly budgetDefined: boolean;
  readonly categories: BudgetCategory[];
  readonly items: BudgetItem[];
  readonly payments: Payment[];
  /** Empty when the suppliers cannot be read: the payments keep the items' words. */
  readonly supplierNames: Readonly<Record<string, string>>;
}

/** Who each item is paid to, apart from the reads above: it never fails them (nor the old schema). */
async function loadPayees(
  db: Db,
): Promise<{ names: Readonly<Record<string, string>>; byItem: ReadonlyMap<string, string> }> {
  const [names, links] = await Promise.all([
    loadSupplierNames(db),
    db.from("budget_items").select("id, supplier_id").not("supplier_id", "is", null),
  ]);
  if (names.status !== "ready") return { names: {}, byItem: new Map() };
  if (links.error) console.error("home: supplier links failed", { code: links.error.code });
  return {
    names: names.data,
    byItem: new Map(
      (links.data ?? []).flatMap((r) => (r.supplier_id ? [[r.id, r.supplier_id] as const] : [])),
    ),
  };
}

const ITEM_STATUSES: readonly string[] = ["planned", "agreed", "cancelled"];
const PAYMENT_KINDS: readonly string[] = ["deposit", "balance", "other"];

// Budget categories, items and payments are bounded by realistic counts (tens to a few hundred
// per wedding, far below `max_rows`), so they are read with a single query on purpose.
async function loadBudgetFacts(db: Db): Promise<BudgetFacts> {
  const [versions, categories, items, payments, payees] = await Promise.all([
    db
      .from("budget_versions")
      .select("id")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(1),
    db.from("budget_categories").select("id, name, assigned_cents, deleted_at"),
    db
      .from("budget_items")
      .select(
        "id, category_id, description, status, planned_cents, agreed_cents, deleted_at, location_option_id, other_cost_id",
      ),
    db
      .from("payments")
      .select("id, item_id, kind, amount_cents, due_date, paid, paid_on, deleted_at"),
    loadPayees(db),
  ]);
  return {
    budgetDefined: must(versions, "budget").length > 0,
    categories: must(categories, "categorie").map((c) => ({
      id: c.id,
      name: c.name,
      assignedCents: c.assigned_cents,
      deleted: c.deleted_at !== null,
    })),
    items: must(items, "voci").map((i) => ({
      id: i.id,
      categoryId: i.category_id,
      description: i.description,
      status: (ITEM_STATUSES.includes(i.status) ? i.status : "planned") as ItemStatus,
      plannedCents: i.planned_cents,
      agreedCents: i.agreed_cents,
      deleted: i.deleted_at !== null,
      supplierId: payees.byItem.get(i.id) ?? null,
      locationOptionId: i.location_option_id,
      otherCostId: i.other_cost_id,
    })),
    supplierNames: payees.names,
    payments: must(payments, "pagamenti").map((p) => ({
      id: p.id,
      itemId: p.item_id,
      kind: (PAYMENT_KINDS.includes(p.kind) ? p.kind : "other") as PaymentKind,
      amountCents: p.amount_cents,
      dueDate: p.due_date && isPlainDate(p.due_date) ? p.due_date : null,
      paid: p.paid,
      paidOn: p.paid_on && isPlainDate(p.paid_on) ? p.paid_on : null,
      deleted: p.deleted_at !== null,
    })),
  };
}

// ---------------------------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------------------------

const nameParts = (p: Person | undefined) =>
  p ? { firstName: p.firstName, lastName: p.lastName, label: p.label } : null;

/** The date the Home counts to, for the page of the wedding day (FEAT-2026-039). Throws on a failed read. */
export async function loadReference(db: Db, today: PlainDate): Promise<ReferenceData> {
  const wedding = await db.from("weddings").select("manual_reference_option_id").maybeSingle();
  if (wedding.error) throw new HomeLoadError("nozze", wedding.error);
  const facts = await loadDecisionFacts(db);
  return referenceSection(facts, wedding.data?.manual_reference_option_id ?? null, [], today);
}

function referenceSection(
  facts: DecisionFacts,
  manualReferenceId: string | null,
  people: readonly Person[],
  today: PlainDate,
): ReferenceData {
  const dateDecision = facts.decisions.find((d) => d.key === "date");
  const optionById = new Map(facts.options.map((o) => [o.id, o]));
  const rows = facts.scenarios.flatMap((s) => {
    const option = optionById.get(s.option_id);
    if (!option || !dateDecision || option.decision_id !== dateDecision.id) return [];
    if (!isPlainDate(s.date_from)) return [];
    return [{ scenario: s, option }];
  });
  const scenarios: ScenarioInput[] = rows.map(({ scenario, option }) => ({
    id: scenario.option_id,
    dateFrom: scenario.date_from,
    state: option.status === "chosen" || option.status === "discarded" ? option.status : "open",
  }));
  const resolved = resolveReference({ scenarios, manualReferenceId, today });

  let setBy: string | null = null;
  let locationName: string | null = null;
  let period: ReferenceData["period"] = null;
  if (resolved) {
    if (resolved.source === "manual") {
      const event = facts.referenceEvents.find((e) => e.option_id === resolved.scenarioId);
      const actor = people.find((p) => p.userId !== null && p.userId === event?.actor_id);
      setBy = actor ? displayName(nameParts(actor)) : null;
    }
    const scenario = rows.find((r) => r.scenario.option_id === resolved.scenarioId)?.scenario;
    const linked = scenario?.location_option_id;
    locationName = (linked && optionById.get(linked)?.title) || null;
    if (scenario?.kind === "period" && scenario.date_to && isPlainDate(scenario.date_to)) {
      period = { from: resolved.date, to: scenario.date_to };
    }
  }
  return { value: countdown(resolved, today), setBy, locationName, period };
}

async function stepsSection(
  db: Db,
  facts: DecisionFacts,
  budget: BudgetFacts,
  mySlot: Slot | null,
  today: PlainDate,
  noDate: boolean,
): Promise<StepsData> {
  const openDecisions: OpenDecision[] = facts.decisions.flatMap((d): OpenDecision[] => {
    if (d.status !== "open") return [];
    // With no date at all the header already asks for it: the card does not ask a second time.
    if (d.key === "date") {
      return noDate ? [] : [{ id: d.id, kind: "date", title: "Scegli la data" }];
    }
    if (d.key === "location") return [{ id: d.id, kind: "location", title: "Scegli la location" }];
    return [];
  });
  // Every live task, page by page (the DB allows up to 2000 per wedding; `max_rows` is lower).
  const [rows, autoDone] = await Promise.all([
    allPages((from, to) =>
      db
        .from("tasks")
        .select("*")
        .is("deleted_at", null)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    ),
    loadAutoDone(db).catch((error: unknown) => {
      throw new HomeLoadError("compiti chiusi", error);
    }),
  ]);
  const tasks: HomeTask[] = rows.map((row) => rowToTask(row, autoDone));
  const payments: PendingPayment[] = upcomingPayments(budget, today).map((p) => ({
    id: p.paymentId,
    title: p.supplierName ?? p.itemDescription,
    dueDate: p.dueDate,
    amountCents: p.amountCents,
  }));
  return {
    ...buildSteps({ openDecisions, tasks, payments, mySlot, today }),
    progress: taskProgress(tasks, today),
  };
}

const ACCOUNT_KINDS: readonly string[] = [
  "partner_account_created",
  "temp_code_set",
  "code_changed",
  "email_changed",
  "invite_revoked",
  "email_service_secret",
  "email_service_address",
  "email_service_on",
  "email_service_off",
  "email_service_removed",
];
const DECISION_KINDS: readonly string[] = [
  "option_added",
  "option_updated",
  "option_removed",
  "chosen",
  "reopened",
  "note",
  "reference_set",
  "reference_auto",
];
const AUDIT_TABLES = ["tasks", "budget_versions", "payments"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AUDIT_FETCH = 200;
const EVENT_FETCH = 100;

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

async function newsSection(
  db: Db,
  facts: DecisionFacts,
  people: readonly Person[],
  userId: string,
  since: string,
): Promise<NewsItem[]> {
  // The viewer's own rows (and system audit rows) are filtered IN the query, before the limit:
  // a burst of own edits must not push the partner's changes out of the window. `userId` comes
  // from the verified claims; the shape check keeps it out of the `.or()` filter syntax otherwise.
  if (!UUID.test(userId)) throw new HomeLoadError("utente", new Error("invalid user id"));
  const [audit, accounts, events, photoRows] = await Promise.all([
    db
      .from("audit_log")
      .select("id, at, actor_id, table_name, op, old_data, new_data")
      .in("table_name", AUDIT_TABLES)
      .gt("at", since)
      .neq("actor_id", userId) // also drops null (system) actors, which are never news
      .order("at", { ascending: false })
      .limit(AUDIT_FETCH),
    db
      .from("account_events")
      .select("id, at, kind, actor_id, target_user_id")
      .gt("at", since)
      .neq("actor_id", userId)
      .order("at", { ascending: false })
      .limit(EVENT_FETCH),
    db
      .from("decision_events")
      .select("id, at, kind, actor_id, decision_id, option_id, payload")
      .gt("at", since)
      .or(`actor_id.is.null,actor_id.neq.${userId}`)
      .order("at", { ascending: false })
      .limit(EVENT_FETCH),
    db
      .from("photo_events")
      .select("id, at, kind, n, service_kind, actor_id")
      .gt("at", since)
      .neq("actor_id", userId)
      .order("at", { ascending: false })
      .limit(EVENT_FETCH),
  ]);

  const keyOf = new Map(facts.decisions.map((d) => [d.id, d.key]));
  const titleOf = new Map(facts.options.map((o) => [o.id, o.title]));

  const auditEntries: AuditEntry[] = must(audit, "novità").flatMap((r) =>
    r.op === "INSERT" || r.op === "UPDATE" || r.op === "DELETE"
      ? [
          {
            id: r.id,
            at: r.at,
            actorId: r.actor_id,
            tableName: r.table_name,
            op: r.op,
            oldData: asRecord(r.old_data),
            newData: asRecord(r.new_data),
          },
        ]
      : [],
  );
  const accountEntries: AccountEventEntry[] = must(accounts, "novità account").flatMap((r) =>
    ACCOUNT_KINDS.includes(r.kind)
      ? [
          {
            id: r.id,
            at: r.at,
            kind: r.kind as AccountEventKind,
            actorId: r.actor_id,
            targetUserId: r.target_user_id,
          },
        ]
      : [],
  );
  const decisionEntries: DecisionEventEntry[] = must(events, "novità scelte").flatMap((r) => {
    if (!DECISION_KINDS.includes(r.kind)) return [];
    const payload = asRecord(r.payload) ?? {};
    const title = typeof payload["title"] === "string" ? payload["title"] : null;
    const reference = payload["reference_date"];
    return [
      {
        id: r.id,
        at: r.at,
        kind: r.kind as DecisionEventKind,
        actorId: r.actor_id,
        decisionKey: keyOf.get(r.decision_id) ?? "",
        optionTitle: title ?? (r.option_id ? (titleOf.get(r.option_id) ?? null) : null),
        referenceDate: typeof reference === "string" && isPlainDate(reference) ? reference : null,
      },
    ];
  });

  // a database without the photos (or a failed read) simply has no such news
  const photoEntries: PhotoEventEntry[] = (photoRows.data ?? []).map((r) => ({
    id: r.id,
    at: r.at,
    kind: r.kind as PhotoEventEntry["kind"],
    actorId: r.actor_id,
    serviceKind: r.service_kind as PhotoEventEntry["serviceKind"],
    n: r.n,
  }));

  const newsPeople: NewsPerson[] = people.flatMap((p) =>
    p.userId
      ? [{ userId: p.userId, firstName: p.firstName, lastName: p.lastName, label: p.label }]
      : [],
  );
  return buildNews({
    viewerId: userId,
    since,
    audit: auditEntries,
    accountEvents: accountEntries,
    decisionEvents: decisionEntries,
    photoEvents: photoEntries,
    people: newsPeople,
    limit: NEWS_LIMIT,
  });
}

async function paymentsSection(budget: BudgetFacts, today: PlainDate): Promise<PaymentsData> {
  return {
    ledger: moneyLedger(budget),
    upcoming: upcomingPayments(budget, today, {
      withinDays: PAYMENT_WINDOW_DAYS,
      limit: PAYMENT_LIMIT,
    }),
    open: upcomingPayments(budget, today),
    budgetDefined: budget.budgetDefined,
  };
}

// ---------------------------------------------------------------------------------------------
// Permissions
// ---------------------------------------------------------------------------------------------

/**
 * One `has_permission` per thing the Home shows or offers. An error reads as "may read" (the reads
 * themselves are filtered by RLS) and "may not write".
 */
export async function loadAccess(db: Db, weddingId: string): Promise<HomeAccess> {
  const can = async (area: string, action: "read" | "write", onError: boolean) => {
    const { data, error } = await db.rpc("has_permission", {
      p_wedding_id: weddingId,
      p_area: area,
      p_action: action,
    });
    return error ? onError : data === true;
  };
  const [readTasks, writeTasks, readBudget, readGuests, readGifts, invite] = await Promise.all([
    can("tasks", "read", true),
    can("tasks", "write", false),
    can("budget", "read", true),
    can("guests", "read", true),
    can("gifts", "read", true),
    can("invitations", "write", false),
  ]);
  return { readTasks, writeTasks, readBudget, readGuests, readGifts, invite };
}

// ---------------------------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------------------------

export interface LoadHomeOptions {
  /** Calendar date in Europe/Rome (from the injectable clock). */
  readonly today: PlainDate;
  /** Real time in ms, to tell a new session from a reload. Defaults to `Date.now()`. */
  readonly nowMs?: number;
}

/**
 * Everything the Home shows, as the signed-in user sees it. `null` = no wedding yet. A failing
 * block becomes `{ ok: false }` (the page keeps the rest); an outage or the basics failing throw.
 */
/** As the invitation names them (Invitati): a real name, never a stand-in. */
function nameInSlot(people: readonly Person[], slot: "A" | "B"): string | null {
  const person = people.find((p) => p.slot === slot);
  return displayName(nameParts(person), "") || null;
}

export async function loadHomeData(
  db: Db,
  userId: string,
  options: LoadHomeOptions,
): Promise<HomeData | null> {
  const { today } = options;
  const wedding = await db.from("weddings").select("id, manual_reference_option_id").maybeSingle();
  if (wedding.error) throw new HomeLoadError("nozze", wedding.error);
  if (!wedding.data) return null;

  const [partnerRows, visit, access, first] = await Promise.all([
    db.from("wedding_partners").select("user_id, first_name, last_name, label, slot"),
    registerVisit(db, userId, options.nowMs ?? Date.now()),
    loadAccess(db, wedding.data.id),
    loadFirstPartner(db),
  ]);
  const partners = must(partnerRows, "partner");
  const people: Person[] = partners.map((p) => ({
    userId: p.user_id,
    slot: p.slot === "B" ? "B" : "A",
    firstName: p.first_name,
    lastName: p.last_name,
    label: p.label,
  }));
  const me = people.find((p) => p.userId === userId);
  const partner = people.find((p) => p !== me);
  const mySlot = me?.slot ?? null;

  // Read once, awaited by every block that needs them; each block handles its own failure.
  const facts = loadDecisionFacts(db);
  const budget = loadBudgetFacts(db);
  facts.catch(() => undefined);
  budget.catch(() => undefined);

  const manualReferenceId = wedding.data.manual_reference_option_id;
  const referenceOf = async () => referenceSection(await facts, manualReferenceId, people, today);
  const [reference, steps, payments, news, photos] = await Promise.all([
    section(referenceOf),
    section(async () => {
      // while the header asks for the date, the card goes on to the next step (design §6)
      const reference = await referenceOf();
      const state = heroState(reference.value, reference.period);
      const noDate = state === "none" || state === "period" || state === "expired";
      return stepsSection(db, await facts, await budget, mySlot, today, noDate);
    }),
    section(async () => paymentsSection(await budget, today)),
    section(async () =>
      visit.previousSeenAt === null
        ? null
        : newsSection(db, await facts, people, userId, visit.previousSeenAt),
    ),
    access.readGuests ? loadHomePhotos(db, today) : null,
  ]);

  return {
    userId,
    mySlot,
    myName: displayName(nameParts(me), ""),
    partnerName: displayName(nameParts(partner)),
    coupleName: coupleTitle(partners, first),
    inviteNames: { first: nameInSlot(people, "A"), second: nameInSlot(people, "B") },
    partnerJoined: people.some((p) => p.userId !== null && p.userId !== userId),
    access,
    today,
    visit,
    reference,
    steps,
    payments,
    news,
    photos,
  };
}
