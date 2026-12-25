const compact = (phone: string) => phone.replace(/[\s().\-/]/g, "");

/** `tel:` address of a number, `null` when there is nothing to dial. */
export function telHref(phone: string): string | null {
  const number = compact(phone);
  return /^\+?\d+$/.test(number) ? `tel:${number}` : null;
}

/**
 * The number as WhatsApp wants it (BR6): international, or an Italian mobile. `null` = no button,
 * since a guessed prefix would write to a stranger.
 */
export function whatsappNumber(phone: string): string | null {
  const number = compact(phone);
  const international = /^(?:\+|00)(.*)$/.exec(number)?.[1];
  if (international !== undefined) {
    return /^\d{8,15}$/.test(international) ? international : null;
  }
  return /^3\d{8,9}$/.test(number) ? `39${number}` : null;
}

const MAX_SITE = 2000;

/** A web address safe to link (BR6), `https://` when typed without a scheme; else `null`. */
export function normaliseSite(typed: string): string | null {
  const text = typed.trim();
  if (text === "" || /\s/.test(text)) return null;
  // "esempio.it:8080" is a host with a port, not a scheme.
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[a-z0-9.-]+:\d+(?:[/?#]|$)/i.test(text);
  if (hasScheme && !/^https?:\/\//i.test(text)) return null;
  const site = hasScheme ? text : `https://${text}`;
  if (site.length > MAX_SITE) return null;
  try {
    const url = new URL(site);
    if (url.username || url.password || !/[^.]\.[^.]/.test(url.hostname)) return null;
  } catch {
    return null;
  }
  return site;
}
