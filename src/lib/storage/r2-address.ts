// Cloudflare R2's address and bucket name (ADR-0017). Safe to import anywhere: the form uses it too, to fill the
// bucket field when the address is pasted with it. Nothing but this exact shape is ever called.
const ADDRESS = /^https:\/\/([0-9a-f]{32})\.eu\.r2\.cloudflarestorage\.com(?:\/([^/?#]*))?\/?$/;
/** An address of R2 that is not under the EU jurisdiction (default or FedRAMP). */
const ELSEWHERE = /^https:\/\/[0-9a-f]{32}(?:\.fedramp)?\.r2\.cloudflarestorage\.com(?:\/[^?#]*)?$/;
export const R2_BUCKET = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

export type R2Address =
  | { ok: true; endpoint: string; accountId: string; bucket: string }
  | { ok: false; word: "REGIONE" | "INDIRIZZO" };

/** The two values of the form. The bucket may come inside the address; if both say one, they must agree. */
export function parseR2(address: string, bucket = ""): R2Address {
  const value = address.trim();
  const found = ADDRESS.exec(value);
  if (!found) return { ok: false, word: ELSEWHERE.test(value) ? "REGIONE" : "INDIRIZZO" };
  const [, accountId = "", inAddress = ""] = found;
  const typed = bucket.trim();
  const name = typed || inAddress;
  if (!R2_BUCKET.test(name) || (inAddress && inAddress !== name)) {
    return { ok: false, word: "INDIRIZZO" };
  }
  return {
    ok: true,
    endpoint: `https://${accountId}.eu.r2.cloudflarestorage.com`,
    accountId,
    bucket: name,
  };
}
