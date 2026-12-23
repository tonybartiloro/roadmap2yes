import { EMAIL_ROUTE, type EmailCard, type EmailReply } from "./answer";

/**
 * The browser side of `POST /api/inviti/email` (FEAT-2026-026, T28). Two functions on purpose: the one "Manda a tutti"
 * uses has no way to say "send it again anyway". Never aborted from here: a request cut off is an email nobody knows of.
 */

/** `seen`: the mark of the words and the address that were on screen (`seenMark`), or nothing leaves. */
export type Send = EmailCard & Readonly<{ seen: string; gif: Blob }>;

/** `after`: the last email the partner sees for this address (`emailSeen`), null = none. */
export function sendInviteEmail(card: Send, after: string | null): Promise<EmailReply> {
  return post(card, { after: after ?? "" });
}

/**
 * "Manda di nuovo" on ONE person, after the yes to "Potrebbe riceverla due volte": `seen` is the email that question
 * was about. The route takes the yes only for that one.
 */
export function resendInviteEmail(card: Send, seen: string): Promise<EmailReply> {
  return post(card, { after: seen, confirmed: seen });
}

const KINDS = new Set(["sent", "failed", "uncertain", "skip", "stop"]);

async function post(card: Send, extra: Record<string, string>): Promise<EmailReply> {
  const body = new FormData();
  const { gif, ...ids } = card;
  for (const [name, value] of Object.entries({ ...ids, ...extra })) body.set(name, value);
  body.set("gif", gif, "invito.gif");
  try {
    const response = await fetch(EMAIL_ROUTE, { method: "POST", body, cache: "no-store" });
    // these two can also come from before the route, without a body
    if (response.status === 401) return { kind: "stop", why: "session" };
    if (response.status === 413) return { kind: "skip", why: "too_big" };
    const answer = (await response.json()) as { kind?: unknown } | null;
    return KINDS.has(String(answer?.kind)) ? (answer as EmailReply) : { kind: "lost" };
  } catch {
    return { kind: "lost" };
  }
}
