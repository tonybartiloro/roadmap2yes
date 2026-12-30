import type { SupabaseClient } from "@supabase/supabase-js";
import { nameBook } from "@/features/budget/model";
import type { VersionedResult } from "@/features/budget/types";
import type { Database, Json, Tables } from "@/lib/supabase/database.types";
import { classifyDbError } from "@/lib/supabase/errors";
import { formatEuro } from "@/lib/money";
import { versionedUpdate, VersionedUpdateError } from "@/lib/supabase/versioned-update";
import { SUPPLIER_MESSAGES } from "./model";
import { loadOffer, type SupplierOffer } from "./offers";
import type {
  DeletedSupplier,
  DeleteSupplierInput,
  SaveSupplierInput,
  SupplierContacts,
  SupplierErrorCode,
  SupplierItemInput,
  SupplierResult,
  UpdateSupplierInput,
} from "./types";

/**
 * Writes of the suppliers, with the USER'S client (RLS and the RPCs decide). Logs carry codes only: the values are
 * third parties' contacts.
 */
export type Db = SupabaseClient<Database>;

type DbError = { code?: string; message?: string } | null;
type Failure = { readonly ok: false; readonly code: SupplierErrorCode; readonly message: string };

const fail = (code: SupplierErrorCode, message = SUPPLIER_MESSAGES[code]): Failure => ({
  ok: false,
  code,
  message,
});

/** Business codes the database raises as the message of the error. */
const RAISED: ReadonlySet<string> = new Set([
  "supplier_gone",
  "supplier_changed",
  "too_many_suppliers",
  "item_changed",
  "item_has_payments",
  "invalid_item",
  "invalid_payments",
  "cost_not_countable",
  "location_not_chosen",
  "category_deleted",
]);

function failure(what: string, error: DbError, fallback?: string): Failure {
  if (classifyDbError(error)) return fail("unreachable");
  const message = (error?.message ?? "").trim();
  if (error?.code === "42501") return fail("forbidden");
  // One live item per source (`budget_items_one_per_location` / `_cost`).
  if (error?.code === "23505" && message.includes("budget_items_one_per_"))
    return fail("already_linked");
  if (error?.code === "P0001" && RAISED.has(message)) return fail(message as SupplierErrorCode);
  console.error(`suppliers: ${what} failed: ${error?.code ?? "unknown"}`);
  if (error?.code === "23514") return fail("invalid", fallback);
  return fail("unknown", fallback);
}

async function weddingId(db: Db): Promise<string | Failure> {
  const row = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (row.error) return failure("wedding", row.error);
  return row.data ? row.data.id : fail("forbidden");
}

const contactColumns = (c: SupplierContacts) => ({
  name: c.name,
  contact_name: c.contactName,
  phone: c.phone,
  email: c.email,
  site: c.site,
  notes: c.notes,
});

const contactsOf = (row: Tables<"suppliers">): SupplierContacts => ({
  name: row.name,
  contactName: row.contact_name,
  phone: row.phone,
  email: row.email,
  site: row.site,
  notes: row.notes,
});

type NewItem = Extract<SupplierItemInput, { mode: "new" }>;

/** The item as the database gets it: description and previsto are decided here, from fresh reads. */
async function newItem(
  db: Db,
  wedding: string,
  item: NewItem,
): Promise<Failure | Record<string, Json>> {
  const category = await db
    .from("budget_categories")
    .select("name")
    .eq("id", item.categoryId)
    .eq("wedding_id", wedding)
    .is("deleted_at", null)
    .maybeSingle();
  if (category.error) return failure("category", category.error);
  if (!category.data) return fail("category_deleted");
  let offer: SupplierOffer | null = null;
  if (item.source) {
    const found = await loadOffer(db, item.source);
    if (!found.ok) return fail(found.code);
    offer = found.offer;
  }
  const planned =
    item.agreedCents === null
      ? (offer?.plannedCents ?? null)
      : (offer?.estimateCents ?? item.agreedCents);
  if (item.agreedCents === null && (planned === null || planned !== item.expectedCents)) {
    const now = planned === null ? "non è completa" : `è ${formatEuro(planned)}`;
    return fail(
      "amount_changed",
      `La stima è cambiata: ora ${now}. Controllate e salvate di nuovo.`,
    );
  }
  return {
    mode: "new",
    category_id: item.categoryId,
    description: offer?.description ?? category.data.name,
    agreed_cents: item.agreedCents,
    planned_cents: planned,
    location_option_id: item.source?.kind === "location" ? item.source.locationOptionId : null,
    other_cost_id: item.source?.kind === "cost" ? item.source.otherCostId : null,
  };
}

/**
 * The previsto of an agreed item is the estimate it was agreed on, partial or not ("La stima è cambiata dopo
 * l'accordo" compares with it), while a "Previsto" one follows the estimate without being written.
 * The price is saved by then: a failure here only costs a notice too many.
 */
async function keepAgreedEstimate(db: Db, itemId: string): Promise<void> {
  try {
    const row = await db
      .from("budget_items")
      .select("version, planned_cents, location_option_id, other_cost_id")
      .eq("id", itemId)
      .maybeSingle();
    if (row.error) throw row.error;
    const { location_option_id: location, other_cost_id: cost } = row.data ?? {};
    if (!row.data || (!location && !cost)) return;
    const found = await loadOffer(
      db,
      location
        ? { kind: "location", locationOptionId: location }
        : { kind: "cost", otherCostId: cost! },
    );
    const estimate = found.ok ? found.offer.followedCents : null;
    if (estimate === null || estimate === row.data.planned_cents) return;
    const written = await db
      .from("budget_items")
      .update({ planned_cents: estimate })
      .eq("id", itemId)
      .eq("version", row.data.version);
    if (written.error) throw written.error;
  } catch (error) {
    console.error(`suppliers: agreed estimate failed: ${(error as DbError)?.code ?? "unknown"}`);
  }
}

export async function saveSupplier(
  db: Db,
  input: SaveSupplierInput,
): Promise<SupplierResult<{ supplierId: string; itemId: string | null; repeated: boolean }>> {
  try {
    const wedding = await weddingId(db);
    if (typeof wedding !== "string") return wedding;

    const { supplier, item, deposit, balance } = input;
    let wanted: Record<string, Json> | null = null;
    if (item?.mode === "new") {
      const built = await newItem(db, wedding, item);
      if ("ok" in built) return built as Failure;
      wanted = built;
    } else if (item) {
      wanted = {
        mode: item.mode,
        id: item.itemId,
        version: item.itemVersion,
        agreed_cents: item.mode === "agree" ? item.agreedCents : null,
        from_supplier_id: item.fromSupplierId ?? null,
      };
    }
    const payments = [
      ...(deposit
        ? [
            {
              kind: "deposit",
              amount_cents: deposit.amountCents,
              due_date: deposit.dueDate,
              paid: deposit.paid,
              paid_on: deposit.paidOn,
            },
          ]
        : []),
      ...(balance
        ? [{ kind: "balance", amount_cents: balance.amountCents, due_date: balance.dueDate }]
        : []),
    ];

    const saved = await db.rpc("save_supplier", {
      p_supplier:
        supplier.kind === "new"
          ? {
              wedding_id: wedding,
              request_key: supplier.requestKey,
              ...contactColumns(supplier.contacts),
            }
          : { wedding_id: wedding, id: supplier.id, version: supplier.version },
      p_item: wanted as Json,
      p_payments: payments,
    });
    if (saved.error) return failure("save", saved.error);
    const data = saved.data as { supplier_id: string; item_id: string | null; repeated: boolean };
    if (item?.mode === "agree" && data.item_id && !data.repeated) {
      await keepAgreedEstimate(db, data.item_id);
    }
    return {
      ok: true,
      data: { supplierId: data.supplier_id, itemId: data.item_id, repeated: data.repeated },
    };
  } catch (error) {
    // The reads of the source throw: the same words as any other read.
    return failure("save", error as DbError);
  }
}

/** Changing the contacts: one optimistic-concurrency write (AC12), a conflict never overwrites. */
export async function updateSupplier(
  db: Db,
  userId: string,
  input: UpdateSupplierInput,
): Promise<VersionedResult> {
  try {
    const result = await versionedUpdate(
      db,
      "suppliers",
      input.supplierId,
      input.version,
      contactColumns(input.contacts),
    );
    if (!result.conflict) return { ok: true, data: { version: result.row.version } };
    if (!result.current) return fail("supplier_gone");
    const partners = await db
      .from("wedding_partners")
      .select("user_id, first_name, last_name, label");
    const names = nameBook(partners.data ?? [], userId);
    return {
      ok: false,
      code: "conflict",
      message: "Qualcuno ha modificato questo fornitore mentre lo guardavi.",
      conflict: {
        current: { ...contactsOf(result.current), version: result.current.version },
        changedByName: result.changedBy ? names.nameOf(result.changedBy) : null,
        changedAt: result.changedAt,
      },
    };
  } catch (error) {
    const known = error instanceof VersionedUpdateError && error.code;
    return failure(
      "update",
      known ? { code: error.code!, message: error.message } : (error as DbError),
    );
  }
}

export async function deleteSupplier(
  db: Db,
  input: DeleteSupplierInput,
): Promise<SupplierResult<DeletedSupplier>> {
  const deleted = await db.rpc("delete_supplier", {
    p_id: input.supplierId,
    p_version: input.version,
  });
  if (deleted.error) return failure("delete", deleted.error);
  const data = deleted.data as unknown as { supplier: Tables<"suppliers">; item_ids: string[] };
  return {
    ok: true,
    data: {
      requestKey: data.supplier.request_key,
      contacts: contactsOf(data.supplier),
      itemIds: data.item_ids,
    },
  };
}

const NOT_RESTORED = "Non è stato possibile rimetterlo.";

export async function restoreSupplier(
  db: Db,
  input: DeletedSupplier,
): Promise<SupplierResult<{ supplierId: string; relinked: number }>> {
  const wedding = await weddingId(db);
  if (typeof wedding !== "string") return wedding;
  const restored = await db.rpc("restore_supplier", {
    p_supplier: {
      wedding_id: wedding,
      request_key: input.requestKey,
      ...contactColumns(input.contacts),
    },
    p_item_ids: [...input.itemIds],
  });
  if (restored.error) return failure("restore", restored.error, NOT_RESTORED);
  const data = restored.data as { supplier_id: string; relinked: number };
  return { ok: true, data: { supplierId: data.supplier_id, relinked: data.relinked } };
}
