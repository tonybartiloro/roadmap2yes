import type { EmailSender } from "@/lib/email";
import type { Database } from "@/lib/supabase/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { composeSample } from "./preview";
import type { Draft, PreviewKind, SendTestResult } from "./types";

type Db = SupabaseClient<Database>;

/**
 * "Mandami una prova": the same sample email as the preview (sample names, no link works), sent to the
 * signed-in person's own address and nobody else: the address comes from the session, never from the
 * request. Only who can write the texts. Never throws; nothing of the text or the address is logged.
 */
export async function sendTestEmail(
  db: Db,
  sender: EmailSender,
  kind: PreviewKind,
  draft: Draft | undefined,
  now: Date,
): Promise<SendTestResult> {
  try {
    const { data } = await db.auth.getClaims();
    const to = data?.claims?.email;
    if (!data?.claims?.sub || typeof to !== "string" || to === "") {
      return { ok: false, reason: "session" };
    }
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
      text: sample.text,
    });
    return sent.ok ? { ok: true, to, invalid: sample.invalid } : { ok: false, reason: "error" };
  } catch {
    return { ok: false, reason: "error" };
  }
}
