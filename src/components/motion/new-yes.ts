/**
 * Which "sì" of the guests this device has already seen: each one is celebrated once. Kept on the
 * device; where storage is blocked nothing is celebrated.
 */

export const SEEN_KEY = "r2y-yes-seen";

/** Home draws the ring of a phone and the box of a computer: both must get the same answer. */
const SAME_LOOK_MS = 3000;
let last: { signature: string; fresh: boolean; at: number } | null = null;

export function claimNewYes(
  wedding: string,
  ids: readonly string[],
  now = Date.now(),
  page = window.location.pathname,
): boolean {
  const key = `${SEEN_KEY}:${wedding}`;
  // one look is one page of one wedding
  const signature = `${page} ${wedding} ${[...ids].sort().join()}`;
  if (last && last.signature === signature && now - last.at < SAME_LOOK_MS) return last.fresh;
  let fresh = false;
  try {
    const stored = window.localStorage.getItem(key);
    const seen = new Set<string>(stored ? (JSON.parse(stored) as string[]) : []);
    // The first look only remembers: answers of last week are not news.
    fresh = stored !== null && ids.some((id) => !seen.has(id));
    window.localStorage.setItem(key, JSON.stringify([...new Set([...seen, ...ids])]));
  } catch {
    fresh = false;
  }
  last = { signature, fresh, at: now };
  return fresh;
}

/** What tells one wedding from another on the same device: its first spouse on the guest list. */
export const weddingKeyOf = (guests: readonly { id: string; spouse?: string | null }[]): string =>
  guests.find((guest) => guest.spouse === "A")?.id ?? "";

/** The guests of the list whose "sì" they wrote themselves (the couple's own marks are not news). */
export function guestYesIds(
  responses: readonly { guestId: string; status: string; source?: string }[],
  guests: readonly { id: string }[],
): string[] {
  const listed = new Set(guests.map((guest) => guest.id));
  return responses
    .filter((r) => r.status === "yes" && r.source === "guest" && listed.has(r.guestId))
    .map((r) => r.guestId);
}

/** For tests. */
export function forgetLastLook() {
  last = null;
}
