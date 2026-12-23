/**
 * Emails to guests in 24 hours, by service (BR8). Pure: the page of "Servizio email" uses it too.
 * `max` is the same number the database checks (`email_services.guest_daily_cap`).
 */
export const GUEST_CAPS = {
  gmail: { default: 300, max: 400 },
  resend: { default: 80, max: 1000 },
} as const;

/**
 * What the couple typed, as the database wants it: a whole number, `null` for "the usual one" (empty, or the
 * default itself, so that it follows the app if the default changes), `undefined` when it cannot be used.
 */
export function parseGuestCap(service: keyof typeof GUEST_CAPS, typed: string): number | null | undefined {
  const value = typed.trim();
  if (value === "") return null;
  if (!/^\d{1,6}$/.test(value)) return undefined;
  const number = Number(value);
  const cap = GUEST_CAPS[service];
  if (number < 1 || number > cap.max) return undefined;
  return number === cap.default ? null : number;
}
