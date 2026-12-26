/**
 * "Scarica tutto" (FEAT-2026-035: AC14): the pure rules. Order, zip parts and their ticks, resuming from what is
 * already in the folder, and the list of the files that did not arrive.
 */
import { MB, sizeText } from "./limits";

/** One zip part. To be fixed after the trial on Safari: this is the only place. */
export const ZIP_PART_BYTES = 500 * MB;

/** A file to download: `number` is unique in the wedding, `name` comes from `fileName`. */
export type DownloadFile = { id: string; number: number; name: string; bytes: number };

export function downloadOrder<T extends { number: number }>(files: readonly T[]): T[] {
  return [...files].sort((a, b) => a.number - b.number);
}

/** In order of number, cut at `limit`; a part always has at least one file. */
export function cutParts<T extends { number: number; bytes: number }>(
  files: readonly T[],
  limit: number = ZIP_PART_BYTES,
): T[][] {
  const parts: T[][] = [];
  let size = 0;
  for (const file of downloadOrder(files)) {
    const last = parts.at(-1);
    if (last && size + file.bytes <= limit) {
      last.push(file);
      size += file.bytes;
    } else {
      parts.push([file]);
      size = file.bytes;
    }
  }
  return parts;
}

/** What the browser remembers of a part already downloaded: a part that changed gets another key. */
export function partKey(part: readonly { number: number; bytes: number }[]): string {
  const bytes = part.reduce((sum, file) => sum + file.bytes, 0);
  return `${part[0]?.number ?? 0}-${part.at(-1)?.number ?? 0}:${part.length}:${bytes}`;
}

export function partFileName(index: number, count: number): string {
  return `foto-e-video-parte-${index + 1}-di-${count}.zip`;
}

export type FolderEntry = { name: string; bytes: number };

/** The shape `fileName` gives, with the number and the extension. */
const OUR_NAME = /^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}_[\p{L}\p{M}\p{N}-]+_(\d{4,})\.([a-z0-9]+)$/u;

function ourName(name: string): { number: number; extension: string } | null {
  const match = OUR_NAME.exec(name);
  return match ? { number: Number(match[1]), extension: match[2]! } : null;
}

/**
 * Resume: a file of ours with the same number and the right size is done, whatever name it has now (the guest's name
 * may have been corrected). Everything else in the folder is not looked at.
 */
export function resumePlan<T extends DownloadFile>(
  files: readonly T[],
  folder: readonly FolderEntry[],
): { done: T[]; todo: T[] } {
  const found = new Set<string>();
  for (const entry of folder) {
    const ours = ourName(entry.name);
    if (ours) found.add(`${ours.number}.${ours.extension}:${entry.bytes}`);
  }
  const done: T[] = [];
  const todo: T[] = [];
  for (const file of downloadOrder(files)) {
    const extension = file.name.slice(file.name.lastIndexOf(".") + 1);
    (found.has(`${file.number}.${extension}:${file.bytes}`) ? done : todo).push(file);
  }
  return { done, todo };
}

export const MISSING_LIST_NAME = "file-mancanti.csv";
/** With the BOM, so that Excel reads the accents; `;` is what an Italian Excel splits on. */
export const MISSING_HEADER = "\uFEFF" + '"nome";"dimensione";"motivo"\r\n';

export type Missed = { id: string; name: string; bytes: number; reason: string };

/** A cell starting like a formula is made into text. */
function cell(value: string): string {
  const safe = /^\s*[=+\-@]|^[\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function missingCsv(missed: readonly Omit<Missed, "id">[]): string {
  return (
    MISSING_HEADER +
    missed
      .map(
        // A plain space in the size: the one of the pages, that never breaks, is a nuisance in a spreadsheet.
        ({ name, bytes, reason }) =>
          `${[name, sizeText(bytes).replaceAll("\u00a0", " "), reason].map(cell).join(";")}\r\n`,
      )
      .join("")
  );
}
