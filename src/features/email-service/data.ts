import type { SupabaseClient } from "@supabase/supabase-js";
import type { EmailServiceInfo } from "@/lib/email/service";
import type { Database } from "@/lib/supabase/database.types";
import {
  SERVICES,
  type LiveProblem,
  type ServiceName,
  type ServicePageSnapshot,
  type ServiceRow,
} from "./types";

export type Db = SupabaseClient<Database>;

/** Every column the browser may read: `secret_box` is not on the list and the database refuses it anyway. */
const COLUMNS =
  "service, version, address, sender_name, reply_to, guest_daily_cap, secret_saved_at, tested_at, failed_code, is_active";
const DAY_MS = 24 * 60 * 60 * 1000;

export class EmailServiceLoadError extends Error {
  constructor(what: string, cause: unknown) {
    super(`Servizio email: ${what}`, { cause });
    this.name = "EmailServiceLoadError";
  }
}

type StoredRow = {
  service: string;
  version: number;
  address: string | null;
  sender_name: string | null;
  reply_to: string | null;
  guest_daily_cap: number | null;
  secret_saved_at: string | null;
  tested_at: string | null;
  failed_code: string | null;
  is_active: boolean;
};

function toRow(row: StoredRow, now: Date): ServiceRow {
  const tested = row.tested_at ? now.getTime() - new Date(row.tested_at).getTime() < DAY_MS : false;
  return {
    service: row.service as ServiceName,
    version: row.version,
    address: row.address,
    senderName: row.sender_name,
    replyTo: row.reply_to,
    guestDailyCap: row.guest_daily_cap,
    secretSavedAt: row.secret_saved_at,
    readyToSwitchOn: tested && row.secret_saved_at !== null && row.failed_code === null,
    failedCode: row.failed_code,
    isActive: row.is_active,
  };
}

function problemOf(info: EmailServiceInfo, active: ServiceRow | null): LiveProblem {
  // The unreadable secret first: it is also marked on the row (failed_code "secret_unreadable") and must not read as refused.
  if (
    info.problem === "secret_unreadable" ||
    info.problem === "secret_key_missing" ||
    active?.failedCode === "secret_unreadable"
  ) {
    return "unreadable";
  }
  if (info.problem === "access_refused" || active?.failedCode) return "refused";
  return null;
}

async function can(db: Db, weddingId: string, action: "read" | "write"): Promise<boolean> {
  const { data, error } = await db.rpc("has_permission", {
    p_wedding_id: weddingId,
    p_area: "email_service",
    p_action: action,
  });
  if (error) throw new EmailServiceLoadError("permesso", error);
  return data === true;
}

/**
 * What the page shows. The environment (local, CI) wins and makes it read-only; a slow database says "unknown",
 * never "off". Reads only with the user's client: RLS and the column grants decide, the secret is not in reach.
 */
export async function loadServicePage(
  db: Db,
  input: { info: EmailServiceInfo; email: string | null; now: Date },
): Promise<ServicePageSnapshot> {
  const { info } = input;
  if (info.source === "env") return { kind: "managed" };
  if (info.state === "unknown") return { kind: "unknown" };

  const wedding = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (wedding.error) throw new EmailServiceLoadError("matrimonio", wedding.error);
  if (!wedding.data || !(await can(db, wedding.data.id, "read"))) return { kind: "no_access" };
  const canWrite = await can(db, wedding.data.id, "write");

  const stored = await db.from("email_services").select(COLUMNS);
  if (stored.error) throw new EmailServiceLoadError("servizi", stored.error);
  const rows: Record<ServiceName, ServiceRow | null> = { gmail: null, resend: null };
  for (const row of (stored.data ?? []) as unknown as StoredRow[]) {
    if ((SERVICES as readonly string[]).includes(row.service)) {
      rows[row.service as ServiceName] = toRow(row, input.now);
    }
  }
  const active = SERVICES.find((name) => rows[name]?.isActive) ?? null;
  return {
    kind: "app",
    canWrite,
    partnerEmail: input.email ?? "",
    rows,
    active,
    fromAddress: info.state === "on" ? info.fromAddress : null,
    problem: problemOf(info, active ? rows[active] : null),
  };
}
