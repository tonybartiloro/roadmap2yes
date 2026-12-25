/** What the couple's photos page says: pure rules and words (FEAT-2026-035: AC7, BR1, BR5, BR12). */
import { plural } from "@/components/format";
import { dayText, fromDay, untilDay } from "@/domain/photos";

export type CollectionStatus = {
  label: string;
  tone: "open" | "quiet" | "fault";
  /** Beside the label: until when, or nothing. */
  note: string | null;
};

export function collectionStatus(c: {
  enabled: boolean;
  stopped: boolean;
  usable: boolean;
  opensOn: string | null;
  closesOn: string | null;
  today: string;
}): CollectionStatus {
  const { opensOn, closesOn, today } = c;
  if (!c.enabled) return { label: "Raccolta spenta", tone: "quiet", note: null };
  if (!c.usable) return { label: "Non si può caricare", tone: "fault", note: null };
  if (c.stopped) return { label: "Caricamenti fermi", tone: "quiet", note: null };
  if (!opensOn || !closesOn) {
    return { label: "In attesa della data", tone: "quiet", note: null };
  }
  if (today < opensOn) {
    return { label: "Raccolta accesa", tone: "quiet", note: `si carica ${fromDay(opensOn)}` };
  }
  if (today > closesOn) {
    return { label: "Raccolta chiusa", tone: "quiet", note: `il ${dayText(closesOn)}` };
  }
  return { label: "Raccolta aperta", tone: "open", note: untilDay(closesOn) };
}

/** "46 foto e 5 video", "1 foto", "Ancora nessuna foto". */
export function countText(photos: number, videos: number): string {
  const parts = [
    ...(photos > 0 ? [`${photos} foto`] : []),
    ...(videos > 0 ? [`${videos} video`] : []),
  ];
  return parts.join(" e ") || "Ancora nessuna foto";
}

export const fromPeople = (n: number): string | null =>
  n > 0 ? `da ${plural(n, "persona", "persone")}` : null;

/** "0:18", "12:05". */
export function durationText(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

const list = new Intl.ListFormat("it-IT", { type: "conjunction" });

/** "Di Paolo, Marta e Anna", "Di Paolo, Marta e altre 3 persone". */
export function ofWhom(names: readonly string[]): string {
  const unique = [...new Set(names)];
  if (unique.length === 0) return "";
  if (unique.length <= 3) return `Di ${list.format(unique)}`;
  return `Di ${unique.slice(0, 2).join(", ")} e altre ${unique.length - 2} persone`;
}

/** The whole space is taken: the code of a failure that is not "out of reach". */
export const isFullCode = (code: string): boolean => code.endsWith("-PIENO");

/** The white card of this page (also drawn on the server). */
export const CARD = "bg-card shadow-card rounded-xl p-5 md:p-6";

export type KindFilter = "all" | "photo" | "video";

export const PAGE_SIZE = 60;
/** The most the page reads at once; over it the couple filters by person. */
export const MAX_ITEMS = 3000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isUuid = (value: unknown): value is string =>
  typeof value === "string" && UUID.test(value);

export type PhotosQuery = { kind: KindFilter; person: string | null; shown: number };

type Param = string | string[] | undefined;

/** `?tipo=foto|video&persona={id}&n={shown}`: anything else is "tutto". */
export function readQuery(params: { tipo?: Param; persona?: Param; n?: Param }): PhotosQuery {
  const n = typeof params.n === "string" ? Number(params.n) : PAGE_SIZE;
  return {
    kind: params.tipo === "foto" ? "photo" : params.tipo === "video" ? "video" : "all",
    person: isUuid(params.persona) ? params.persona : null,
    shown: Number.isInteger(n) ? Math.min(MAX_ITEMS, Math.max(PAGE_SIZE, n)) : PAGE_SIZE,
  };
}

export function queryHref({ kind, person, shown }: PhotosQuery): string {
  const params = new URLSearchParams();
  if (kind !== "all") params.set("tipo", kind === "photo" ? "foto" : "video");
  if (person) params.set("persona", person);
  if (shown > PAGE_SIZE) params.set("n", String(shown));
  const search = params.toString();
  return search ? `/invitati/foto?${search}` : "/invitati/foto";
}
