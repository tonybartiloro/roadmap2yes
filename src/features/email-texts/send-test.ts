import type { EmailSender } from "@/lib/email";
import type { Database } from "@/lib/supabase/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PREVIEW_SAMPLE, composeSample } from "./preview";
import type { Draft, PreviewKind, SendTestResult } from "./types";

type Db = SupabaseClient<Database>;

/**
 * "Mandami una prova": the same sample email as the preview (sample names, no link works), sent to the
 * signed-in person's own address and nobody else: the address comes from the account, never from the
 * request. Only who can write the texts. Never throws; a failure logs a fixed code, no text or address.
 */
export async function sendTestEmail(
  db: Db,
  sender: EmailSender,
  kind: PreviewKind,
  draft: Draft | undefined,
  now: Date,
): Promise<SendTestResult> {
  try {
    // `getUser`, not the token's claims: after a change of address those keep the old one for a while.
    const { data } = await db.auth.getUser();
    const to = data.user?.email;
    if (!to) return { ok: false, reason: "session" };
    if (sender.transport === "none") return { ok: false, reason: "off" };
    const wedding = await db.from("weddings").select("id, theme_id").limit(1).maybeSingle();
    if (wedding.error || !wedding.data) return { ok: false, reason: "error" };
    const allowed = await db.rpc("has_permission", {
      p_wedding_id: wedding.data.id,
      p_area: "email_texts",
      p_action: "write",
    });
    if (allowed.error) return { ok: false, reason: "error" };
    if (allowed.data !== true) return { ok: false, reason: "forbidden" };
    const themeId = wedding.data.theme_id ?? undefined;
    const sample = composeSample(kind, draft, { now, ...(themeId ? { themeId } : {}) });
    if (!sample) return { ok: false, reason: "error" };
    const sent = await sender.send({
      to,
      subject: `[Prova] ${sample.subject}`,
      html: sample.html,
      text: sample.text.replaceAll(PREVIEW_SAMPLE.url, "(link di prova)"),
    });
    if (sent.ok) return { ok: true, to, invalid: sample.invalid };
    console.error("[email-texts] test:not_sent");
    return { ok: false, reason: "error" };
  } catch {
    console.error("[email-texts] test:failed");
    return { ok: false, reason: "error" };
  }
}
