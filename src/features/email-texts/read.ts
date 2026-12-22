import type { SupabaseClient } from "@supabase/supabase-js";
import {
  EMAIL_FIELDS,
  cleanText,
  type EmailField,
  type EmailKind,
  type StoredTexts,
} from "@/domain/email-texts";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Reads the couple's saved texts for the senders (invite, reminders, digest, recovery).
 * Never throws and never logs the text: a missing table, an error or an invalid field gives `null` and a log
 * with a code only (AC11). The caller then uses the defaults, field by field, through `resolveTexts`.
 */
export type TextsClient = SupabaseClient<Database>;

/** One entry per requested kind: the saved row (invalid fields set to null) or null. */
export type StoredByKind = Partial<Record<EmailKind, StoredTexts | null>>;

function safeCode(value: unknown): string {
  return typeof value === "string" && /^[A-Za-z0-9_]{1,16}$/.test(value) ? value : "unknown";
}

export async function readStoredTexts(
  client: TextsClient,
  weddingId: string | null,
  kinds: readonly EmailKind[],
): Promise<StoredByKind> {
  const out: StoredByKind = {};
  for (const kind of kinds) out[kind] = null;
  if (!weddingId || kinds.length === 0) return out;

  try {
    const { data, error } = await client
      .from("email_texts")
      .select("kind, subject, greeting, body")
      .eq("wedding_id", weddingId)
      .in("kind", [...kinds]);
    if (error) {
      console.error(`[email-texts] read:${safeCode(error.code)}`);
      return out;
    }
    for (const row of data ?? []) {
      const kind = row.kind as EmailKind;
      if (!kinds.includes(kind)) continue;
      const fields: Record<EmailField, string | null> = { subject: null, greeting: null, body: null };
      for (const field of EMAIL_FIELDS) {
        const raw = row[field];
        if (typeof raw !== "string") continue;
        const cleaned = cleanText(kind, field, raw);
        if (cleaned.ok) fields[field] = cleaned.value;
        else console.error(`[email-texts] invalid:${kind}.${field}:${cleaned.reason}`);
      }
      out[kind] = fields;
    }
  } catch {
    console.error("[email-texts] read:exception");
  }
  return out;
}
