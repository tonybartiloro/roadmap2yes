import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { displayName } from "@/lib/display-name";
import { readSiteUrl, readSupabaseSecretKey } from "@/lib/app-config";
import { loadEmailService, type EmailSender } from "@/lib/email";
import { renderRecoveryEmail } from "@/lib/email/templates";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";
import { readStoredTexts } from "@/features/email-texts/read";
import { recoveryEmailKey, recoveryIpKey } from "./limiter-keys";

/**
 * Sixth scope of the secret-key client (ADR-0009). It does only four things: `recovery_take`,
 * `auth.admin.generateLink({ type: 'recovery' })`, read the `wedding_partners` row of the user that
 * Auth returned, read the theme and the texts of THAT wedding. It writes no table and takes no id from
 * the caller. Runs after the response (`after()`): it never throws, never logs an address, a link, a
 * token or the `generateLink` object (it holds `action_link` and `email_otp`): only `[recovery] <code>`.
 */

export type RecoveryClient = SupabaseClient<Database>;

export type RecoveryDeps = {
  client: RecoveryClient;
  secret: string;
  sender: EmailSender;
  siteUrl: string;
  /** Overall limit of the whole job, in milliseconds. */
  timeoutMs: number;
};

export const RECOVERY_TIMEOUT_MS = 20_000;

/**
 * The service is read first, before the limiter is touched: if it is not `on` (off, or unknown because
 * the database is slow or down) nothing is taken from the limits and nothing is sent, only a code in
 * the log. No address and no secret.
 */
async function defaultDeps(gate: Gate, given?: EmailSender): Promise<RecoveryDeps | null> {
  // The action already read the service and passes its sender: no second read (a slow one would drop
  // the send in silence after the person saw "sent").
  let sender = given;
  if (!sender) {
    const service = await loadEmailService();
    if (service.state !== "on") {
      logCode(gate, `service:${service.state}`);
      return null;
    }
    sender = service.sender;
  }
  return {
    client: createAdminClient() as unknown as RecoveryClient,
    secret: readSupabaseSecretKey(),
    sender,
    siteUrl: readSiteUrl(),
    timeoutMs: RECOVERY_TIMEOUT_MS,
  };
}

/** A short identifier only (SQLSTATE, PostgREST or Auth code); anything else is "unknown". */
function safeCode(value: unknown): string {
  return typeof value === "string" && /^[A-Za-z0-9_]{1,24}$/.test(value) ? value : "unknown";
}

type Gate = { over: boolean };

function logCode(gate: Gate, code: string): void {
  if (!gate.over) console.error(`[recovery] ${code}`);
}

async function memberData(
  client: RecoveryClient,
  userId: string,
): Promise<{ recipientName: string | null; weddingId: string | null; themeId?: string }> {
  try {
    const { data } = await client
      .from("wedding_partners")
      .select("wedding_id, first_name, label")
      .eq("user_id", userId)
      .limit(1);
    const row = data?.[0];
    if (!row) return { recipientName: null, weddingId: null };
    const name = displayName({ firstName: row.first_name, label: row.label }, "");
    let themeId: string | undefined;
    try {
      const wedding = await client
        .from("weddings")
        .select("theme_id")
        .eq("id", row.wedding_id)
        .maybeSingle();
      themeId = wedding.error ? undefined : (wedding.data?.theme_id ?? undefined);
    } catch {
      // Theme unreadable: Giardino (B3).
    }
    return {
      recipientName: name || null,
      weddingId: row.wedding_id,
      ...(themeId ? { themeId } : {}),
    };
  } catch {
    return { recipientName: null, weddingId: null };
  }
}

async function run(input: { email: string; ip: string | null }, deps: RecoveryDeps, gate: Gate) {
  const { client } = deps;

  // 1. Limits. Fail closed: no answer, no error code we understand, nothing is sent.
  const taken = await client.rpc("recovery_take", {
    p_email_key: recoveryEmailKey(deps.secret, input.email),
    ...(input.ip !== null ? { p_ip_key: recoveryIpKey(deps.secret, input.ip) as string } : {}),
  });
  if (taken.error) return logCode(gate, `limiter:${safeCode(taken.error.code)}`);
  if ((taken.data as { allowed?: unknown } | null)?.allowed !== true) return; // limit reached

  // 2. The link. An unknown address is `user_not_found`: nothing is left in the logs.
  const generated = await client.auth.admin.generateLink({ type: "recovery", email: input.email });
  if (generated.error) {
    if (generated.error.code === "user_not_found") return;
    return logCode(gate, `link:${safeCode(generated.error.code)}`);
  }
  const tokenHash = generated.data?.properties?.hashed_token;
  const userId = generated.data?.user?.id;
  if (!tokenHash || !userId) return logCode(gate, "link:no_token");

  // 3. Names, theme and texts of the member (only the id Auth returned); defaults otherwise (B3).
  const member = await memberData(client, userId);
  const stored = await readStoredTexts(client, member.weddingId, ["recovery"]);
  const rendered = renderRecoveryEmail({
    recipientName: member.recipientName,
    url: `${deps.siteUrl}/auth/conferma?token_hash=${encodeURIComponent(tokenHash)}&type=recovery`,
    texts: stored.recovery ?? null,
    ...(member.themeId ? { themeId: member.themeId } : {}),
  });

  // 4. One send.
  if (gate.over) return;
  const sent = await deps.sender.send({ to: generated.data.user?.email ?? input.email, ...rendered });
  if (!sent.ok) logCode(gate, `send:${safeCode(sent.error)}`);
}

/** Never throws; gives up after `deps.timeoutMs`: no new step starts and nothing more is logged
 * (a send already started is not cancelled and may still finish; its failure is silent). */
export async function sendRecovery(
  input: { email: string; ip: string | null; sender?: EmailSender },
  deps?: RecoveryDeps,
): Promise<void> {
  const gate: Gate = { over: false };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const resolved = deps ?? (await defaultDeps(gate, input.sender));
    if (!resolved) return;
    const limit = new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        logCode(gate, "timeout");
        gate.over = true;
        resolve();
      }, resolved.timeoutMs);
    });
    await Promise.race([run(input, resolved, gate), limit]);
  } catch {
    logCode(gate, "unexpected");
  } finally {
    gate.over = true;
    clearTimeout(timer);
  }
}
