import "server-only";
import { displayName } from "@/lib/display-name";
import {
  renderEmailServiceNotice,
  type EmailServiceChange,
} from "@/lib/email/templates/security-notices";
import type { EmailSender } from "@/lib/email/types";
import type { Db } from "./data";
import { SERVICE_LABEL } from "./copy";
import type { ServiceName } from "./types";

/**
 * Security notice to both partners when the email service changes (ADR-0010, SEC-3). It says what changed and who
 * did it, never an address or a secret. It runs after the answer (best effort): a failure here changes nothing.
 */
export type Recipient = { email: string; name: string };
export type NoticeContext = {
  recipients: Recipient[];
  actorName: string;
  pageUrl: string;
  themeId?: string;
};

/** Both partners' addresses and the name of the one who acted, read with the user's client (RLS). */
export async function loadRecipients(
  db: Db,
  actorId: string,
): Promise<{ recipients: Recipient[]; actorName: string }> {
  const { data } = await db
    .from("wedding_partners")
    .select("user_id, email, first_name, last_name, label");
  const rows = data ?? [];
  const actor = rows.find((row) => row.user_id === actorId);
  return {
    actorName: displayName(
      actor ? { firstName: actor.first_name, label: actor.label } : null,
      "Il tuo partner",
    ),
    recipients: rows
      .filter((row) => row.user_id !== null && row.email)
      .map((row) => ({
        email: row.email,
        name: displayName({ firstName: row.first_name, label: row.label }, "a te"),
      })),
  };
}

/** Sends the notice through `sender` to every recipient; never throws and never reports a value. */
export async function sendServiceNotices(
  sender: EmailSender,
  context: NoticeContext,
  change: EmailServiceChange,
  service: ServiceName,
): Promise<void> {
  for (const recipient of context.recipients) {
    try {
      const rendered = renderEmailServiceNotice({
        recipientName: recipient.name,
        actorName: context.actorName,
        change,
        serviceLabel: SERVICE_LABEL[service],
        pageUrl: context.pageUrl,
        ...(context.themeId ? { themeId: context.themeId } : {}),
      });
      await sender.send({ to: recipient.email, ...rendered });
    } catch {
      // Best effort: the change itself is done.
    }
  }
}
