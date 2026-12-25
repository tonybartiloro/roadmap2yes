/**
 * Limits and refusal texts of the guests' photos (FEAT-2026-035: AC4, AC6, BR13). Pure: the page uses them before
 * sending, with the same words it shows when the server refuses. 1 MB = 1,000,000 bytes, as phones say.
 */
export const MB = 1_000_000;
/** How many files one guest may have (BR3). */
export const MAX_FILES_PER_GUEST = 300;

export type FileKind = "photo" | "video";

export type PhotoLimits = {
  allowVideos: boolean;
  maxPhotoBytes: number;
  maxVideoBytes: number;
  /** The lower of the guest's and the total allowance (DES-3). */
  spaceLeft: number;
};

export type Refused =
  | { reason: "not_media" }
  | { reason: "videos_off" }
  | { reason: "too_big"; maxBytes: number }
  | { reason: "no_space"; spaceLeft: number };

const decimal = (value: number) => String(value).replace(".", ",");
/** A number and its unit never part at the end of a line. */
const NB = "\u00a0";

/** "340 KB", "3,2 MB", "1,5 GB". A file rounds up and an allowance down, so the two never look equal by mistake. */
export function sizeText(bytes: number, round: "up" | "down" = "up"): string {
  const to = round === "up" ? Math.ceil : Math.floor;
  if (bytes < MB) return `${to(bytes / 1000)}${NB}KB`;
  if (bytes < 1000 * MB) return `${decimal(to(bytes / (MB / 10)) / 10)}${NB}MB`;
  return `${decimal(to(bytes / (100 * MB)) / 10)}${NB}GB`;
}

const gigabytes = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 });

/** "2,4 di 15,1 GB occupati"; under 0,1 GB in MB or KB, so that a few files never read as "0". */
export function occupiedText(used: number, total: number): string {
  const taken = used > 0 && used < 100 * MB ? sizeText(used) : gigabytes.format(used / (1000 * MB));
  return `${taken} di ${gigabytes.format(total / (1000 * MB))}${NB}GB occupati`;
}

/** Why this file cannot go, in the order the server checks; null = it can be sent. */
export function checkFile(
  file: { kind: FileKind | null; bytes: number },
  limits: PhotoLimits,
): Refused | null {
  if (file.kind === null || file.bytes <= 0) return { reason: "not_media" };
  if (file.kind === "video" && !limits.allowVideos) return { reason: "videos_off" };
  const maxBytes = file.kind === "photo" ? limits.maxPhotoBytes : limits.maxVideoBytes;
  if (file.bytes > maxBytes) return { reason: "too_big", maxBytes };
  if (file.bytes > limits.spaceLeft) return { reason: "no_space", spaceLeft: limits.spaceLeft };
  return null;
}

/** BR13: what happened and what to do, about one file. */
export function refusalText(
  refused: Refused | { reason: "too_many" },
  file: { kind: FileKind | null; bytes: number },
): string {
  const video = file.kind === "video";
  const it = video ? "questo video" : "questa foto";
  switch (refused.reason) {
    case "not_media":
      return "Si possono caricare solo foto e video";
    case "videos_off":
      return "Qui si caricano solo foto";
    case "too_many":
      return `Hai già ${MAX_FILES_PER_GUEST} file: cancellane qualcuno per aggiungerne`;
    case "too_big":
      return `${video ? "Questo video" : "Questa foto"} è di ${sizeText(file.bytes)}, il massimo è ${sizeText(
        refused.maxBytes,
        "down",
      )}. ${video ? "Accorcialo" : "Riducila"} dal telefono e riprova`;
    case "no_space":
      return refused.spaceLeft < MB / 10
        ? "Hai finito il tuo spazio: cancella una delle tue foto per aggiungerne"
        : `Ti restano ${sizeText(refused.spaceLeft, "down")}: ${it} è di ${sizeText(file.bytes)}`;
  }
}
