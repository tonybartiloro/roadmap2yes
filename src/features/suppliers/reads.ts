import type { SupabaseClient } from "@supabase/supabase-js";
import { isPlainDate, type PlainDate } from "@/lib/dates/plain-date";
import type { Database } from "@/lib/supabase/database.types";
import type { SupplierLinks, SupplierNames, SupplierRead, SupplierView } from "./types";

/**
 * Reads of the suppliers (FEAT-2026-034), with the USER'S client (RLS decides). They never throw: the pages around
 * them work without suppliers. Only codes are logged, never a value.
 */
type Db = SupabaseClient<Database>;

/** Table, column or function missing: the migration is not applied. */
const NOT_MIGRATED: ReadonlySet<string> = new Set([
  "PGRST205",
  "42P01",
  "42703",
  "PGRST204",
  "PGRST202",
]);

function failed(what: string, code: string | undefined): { status: "off" } | { status: "error" } {
  if (code && NOT_MIGRATED.has(code)) return { status: "off" };
  console.error(`suppliers: ${what} failed: ${code ?? "unknown"}`);
  return { status: "error" };
}

/** Id and name only, for the pages that show who is paid: no contacts are sent to them. */
export async function loadSupplierNames(db: Db): Promise<SupplierRead<SupplierNames>> {
  const rows = await db.from("suppliers").select("id, name");
  if (rows.error) return failed("names", rows.error.code);
  return { status: "ready", data: Object.fromEntries(rows.data.map((r) => [r.id, r.name])) };
}

/** Every supplier with its contacts, oldest first (at most 100). */
export async function loadSuppliers(db: Db): Promise<SupplierRead<readonly SupplierView[]>> {
  const rows = await db
    .from("suppliers")
    .select("id, version, created_at, name, contact_name, phone, email, site, notes")
    .order("created_at")
    .order("id");
  if (rows.error) return failed("list", rows.error.code);
  return {
    status: "ready",
    data: rows.data.map((r) => ({
      id: r.id,
      version: r.version,
      createdAt: r.created_at,
      name: r.name,
      contactName: r.contact_name,
      phone: r.phone,
      email: r.email,
      site: r.site,
      notes: r.notes,
    })),
  };
}

/** Which live items have a supplier, and whether the viewer may change that. */
export async function loadSupplierLinks(db: Db): Promise<SupplierRead<SupplierLinks>> {
  const [wedding, rows] = await Promise.all([
    db.from("weddings").select("id").limit(1).maybeSingle(),
    db
      .from("budget_items")
      .select("id, supplier_id, location_option_id, other_cost_id")
      .is("deleted_at", null)
      .not("supplier_id", "is", null),
  ]);
  if (rows.error) return failed("links", rows.error.code);
  if (wedding.error || !wedding.data) return failed("wedding", wedding.error?.code);
  const allowed = await db.rpc("has_permission", {
    p_wedding_id: wedding.data.id,
    p_area: "budget",
    p_action: "write",
  });
  if (allowed.error) return failed("permission", allowed.error.code);
  return {
    status: "ready",
    data: {
      canWrite: allowed.data === true,
      links: rows.data.flatMap((r) =>
        r.supplier_id
          ? [
              {
                itemId: r.id,
                supplierId: r.supplier_id,
                locationOptionId: r.location_option_id,
                otherCostId: r.other_cost_id,
              },
            ]
          : [],
      ),
    },
  };
}

/**
 * The wedding day, for the shortcut "Il giorno del matrimonio" (D4): only a chosen date that is a single day.
 * `null` with a period, no choice, no permission or a failed read: the shortcut is then not offered.
 */
export async function loadWeddingDay(db: Db): Promise<PlainDate | null> {
  const decision = await db
    .from("decisions")
    .select("chosen_option_id")
    .eq("key", "date")
    .eq("status", "taken")
    .maybeSingle();
  const option = decision.data?.chosen_option_id;
  if (decision.error || !option) {
    if (decision.error) console.error(`suppliers: wedding day failed: ${decision.error.code}`);
    return null;
  }
  const scenario = await db
    .from("date_scenarios")
    .select("kind, date_from")
    .eq("option_id", option)
    .maybeSingle();
  if (scenario.error) {
    console.error(`suppliers: wedding day failed: ${scenario.error.code}`);
    return null;
  }
  const day = scenario.data?.kind === "fixed" ? scenario.data.date_from : null;
  return day && isPlainDate(day) ? day : null;
}
