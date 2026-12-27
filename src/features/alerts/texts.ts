/**
 * What the lock screen says (FEAT-2026-039). Discreet unless the person switched the names on, and never a diet or
 * an allergy: the database gives only a count, yes and no, and the name of the latest invitation.
 */
export interface Summary {
  /** Invitations with answers not seen yet. */
  readonly invites: number;
  readonly yes: number;
  readonly no: number;
  /** Present only with the names on. */
  readonly who?: string | null;
}

const MAX_NAME = 60;

export function alertText({ invites, yes, no, who }: Summary): string {
  const name = who?.trim();
  if (!name) return invites <= 1 ? "È arrivata una risposta" : `${invites} risposte nuove`;
  const short = name.length > MAX_NAME ? `${name.slice(0, MAX_NAME - 1)}…` : name;
  const others = invites <= 1 ? "" : invites === 2 ? " e un altro" : ` e altri ${invites - 1}`;
  const counts = [yes > 0 ? `${yes} sì` : null, no > 0 ? `${no} no` : null].filter(Boolean);
  return `${short}${others}: ${counts.join(", ")}`;
}

export const TEST_TEXT = "Avviso di prova: gli avvisi funzionano";

/** Where a tap on each alert goes; the service worker knows the same two addresses. */
export const ANSWERS_PATH = "/invitati";
export const SETTINGS_PATH = "/altro/avvisi";

/**
 * The message, in the shape of "Declarative Web Push": from iOS 18.4 it shows even without a service worker, the
 * others read it in `public/sw.js`.
 */
export function alertPayload(title: string, path: string, site: string): string {
  return JSON.stringify({
    web_push: 8030,
    notification: {
      title,
      lang: "it",
      navigate: new URL(path, site).href,
      tag: path === SETTINGS_PATH ? "r2y-prova" : "r2y-risposte",
    },
  });
}

/** One replaces another of the same topic on a phone that was off. Lengths of 4n: base64url for every service. */
export const TOPICS = { answers: "risposte", test: "test" } as const;
