"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getNow } from "@/lib/clock";
import { loadEmailService } from "@/lib/email";
import { createClient } from "@/lib/supabase/server";
import { ERROR_COPY } from "./copy";
import { saveEmailText, type Db } from "./data";
import { previewEmailText } from "./preview";
import { sendTestEmail } from "./send-test";
import type { PreviewResult, SaveResult, SendTestResult } from "./types";

/**
 * Server actions of "Testi delle email": session from the cookies, shape check, then the data function with the
 * user's client. The couple's text is never logged. Without a session the answer is `code: "session"` (a lost
 * session usually never gets here: the proxy redirects the POST, see `callEmailTextAction`).
 */
const field = z.string().max(20_000);
const saveSchema = z.object({
  kind: z.enum(["invite", "reminder", "digest", "recovery"]),
  version: z.number().int().min(1).nullable(),
  subject: field.nullable(),
  greeting: field,
  body: field,
});
const previewSchema = z.object({
  kind: z.enum(["invite", "reminder", "digest", "recovery", "temp_code", "email_changed"]),
  draft: z.object({ subject: field.nullable(), greeting: field, body: field }).optional(),
});

export async function saveEmailTextAction(input: unknown): Promise<SaveResult> {
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "unknown", message: ERROR_COPY.generic };
  const db = (await createClient()) as unknown as Db;
  const { data } = await db.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return { ok: false, code: "session", message: ERROR_COPY.session };
  const result = await saveEmailText(db, userId, parsed.data);
  if (result.ok && result.data.written) {
    revalidatePath("/altro/testi-email");
    revalidatePath("/altro/testi-email/[email]", "page");
  }
  return result;
}

export async function previewEmailTextAction(input: unknown): Promise<PreviewResult> {
  const parsed = previewSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "error" };
  const db = (await createClient()) as unknown as Db;
  return previewEmailText(db, parsed.data.kind, parsed.data.draft, await getNow());
}

export async function sendTestEmailAction(input: unknown): Promise<SendTestResult> {
  const parsed = previewSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "error" };
  const service = await loadEmailService();
  // `unknown` (database slow) is a plain error, not "off": the person is not told the emails are off.
  if (service.state === "unknown") return { ok: false, reason: "error" };
  const db = (await createClient()) as unknown as Db;
  return sendTestEmail(db, service.sender, parsed.data.kind, parsed.data.draft, await getNow());
}
