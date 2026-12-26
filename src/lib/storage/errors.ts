/**
 * Errors of the storage services, reduced to our own closed list of words (plan "Codes"). An error never
 * carries the service's text, an address, a key, a token or a file name. Safe to import anywhere.
 */
export type ServiceKind = "drive" | "b2" | "r2";

export const STORAGE_WORDS = [
  "API-SPENTA", // the Drive API is not enabled in the couple's Google project
  "NEGATO", // consent refused, or the drive.file permission not granted
  "RICOLLEGA", // the consent is no longer valid
  "CHIAVE", // wrong or revoked client code or key
  "PERMESSO", // the service refuses this operation
  "PIENO", // no space left
  "LIMITE", // the service's own quota or rate cap
  "REGIONE", // Backblaze account outside EU Central, Cloudflare bucket outside the EU jurisdiction
  "NON-TROVATO",
  "SESSIONE", // the upload expired: it has to start again
  "INCOMPLETO", // not all the bytes arrived
  "DIMENSIONE", // the size is not the declared one
  "HASH", // what was read back differs
  "RIMASTO", // deleted, but still there
  "INDIRIZZO", // an address outside the service's own domain (answered by it, or pasted)
  "RISPOSTA", // a reply we do not understand
  "RETE", // no answer
  "TEMPO", // too slow
  "CORS", // the browser was refused (reported by the check page)
  "CSP", // our own policy stopped the browser: never the service's fault
] as const;
export type StorageWord = (typeof STORAGE_WORDS)[number];

export class StorageError extends Error {
  constructor(
    readonly kind: ServiceKind,
    readonly word?: StorageWord,
    /** HTTP status, when the service answered. */
    readonly status?: number,
    /** Step of the check (1-7), when the failing call belongs to one. */
    readonly step?: number,
  ) {
    super(`storage ${kind} ${word ?? status ?? "RISPOSTA"}`);
    this.name = "StorageError";
  }
}

/** `D2-API-SPENTA`, `B1-401`: for the page, the log and `check_code`. */
export function storageCode(kind: ServiceKind, step: number, detail: StorageWord | number): string {
  return `${kind === "drive" ? "D" : kind === "b2" ? "B" : "R"}${step}-${detail}`;
}

/** The code of a caught error; `step` is the one the caller was doing, unless the error knows better. */
export function errorCode(kind: ServiceKind, step: number, error: unknown): string {
  if (!(error instanceof StorageError)) return storageCode(kind, step, "RISPOSTA");
  return storageCode(kind, error.step ?? step, error.word ?? error.status ?? "RISPOSTA");
}

const SERVICE_FAILED: ReadonlySet<StorageWord> = new Set([
  "API-SPENTA",
  "RICOLLEGA",
  "CHIAVE",
  "PERMESSO",
  "PIENO",
  "LIMITE",
]);

/**
 * True when the service as a whole cannot take files now (the upload moves to the next one). False for what
 * may pass by retrying, or concerns only this file.
 */
/** The service did not answer, or what we made in it (folder, bucket) is not there any more. */
export function unanswered(error: unknown): boolean {
  if (!(error instanceof StorageError)) return false;
  if (error.word === "RETE" || error.word === "TEMPO" || error.word === "NON-TROVATO") return true;
  return !error.word && (error.status ?? 0) >= 500;
}

export function serviceFailed(error: unknown): boolean {
  if (!(error instanceof StorageError)) return false;
  return error.word ? SERVICE_FAILED.has(error.word) : error.status === 401 || error.status === 403;
}
