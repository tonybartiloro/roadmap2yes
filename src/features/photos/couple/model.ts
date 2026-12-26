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

/** "Da decidere" is a filter beside the kinds (FEAT-2026-035, AC11, P1). */
export type KindFilter = "all" | "decide" | "photo" | "video";

/**
 * Who sees a file and what waits for the couple. `requested`: somebody asked and guests do not see it;
 * `asked`: somebody asked, over the daily numbers, and guests still see it; `again`: asked again after
 * "Rimettila"; `review`: waits for their yes; `hidden`: they hid it.
 */
export type Sight = "visible" | "requested" | "asked" | "again" | "review" | "hidden";

export function sightOf(row: {
  state: string;
  hidden_why?: string | null;
  to_decide?: boolean;
  shown_at?: string | null;
}): Sight {
  if (row.state === "reported") return "requested";
  if (row.state === "hidden") return row.hidden_why === "review" ? "review" : "hidden";
  if (row.to_decide) return row.shown_at ? "again" : "asked";
  return "visible";
}

/** "Nascondi" has something to do on it. */
export const canHide = (sight: Sight): boolean => sight !== "hidden";
/** "Mostra", "Rimettila", "Va bene così" have something to do on it (never on a plain visible one). */
export const canShow = (sight: Sight): boolean => sight !== "visible";

/** The word of the button that shows it, or that says it can stay. */
export function showWord(sight: Sight, video: boolean): string {
  if (sight === "requested") return video ? "Rimettilo" : "Rimettila";
  if (sight === "asked" || sight === "again") return "Va bene così";
  return "Mostra";
}

/** The line above the buttons; `null` when there is nothing to say. */
export function sightText(sight: Sight, video: boolean): string | null {
  const it = video ? "lo" : "la";
  switch (sight) {
    case "requested":
      return `Qualcuno ha chiesto di toglier${it}. Gli ospiti non ${it} vedono.`;
    case "asked":
      return `Qualcuno ha chiesto di toglier${it}. Gli ospiti ${it} vedono ancora.`;
    case "again":
      return `L'hanno chiesto di nuovo. Gli ospiti ${it} vedono ancora.`;
    case "review":
      return "Aspetta il vostro sì.";
    case "hidden":
      return video ? "Nascosto agli ospiti." : "Nascosta agli ospiti.";
    default:
      return null;
  }
}

/** The pill on the small picture. */
export function sightPill(sight: Sight, video: boolean): string | null {
  if (sight === "review") return "In attesa";
  if (sight === "asked" || sight === "again") return "Da decidere";
  if (sight === "requested" || sight === "hidden") return video ? "Nascosto" : "Nascosta";
  return null;
}

export const PAGE_SIZE = 60;
/** The most the page reads at once; over it the couple filters by person. */
export const MAX_ITEMS = 3000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isUuid = (value: unknown): value is string =>
  typeof value === "string" && UUID.test(value);

export type PhotosQuery = { kind: KindFilter; person: string | null; shown: number };

type Param = string | string[] | undefined;

const TIPO = { decide: "da-decidere", photo: "foto", video: "video" } as const;
const KINDS = ["decide", "photo", "video"] as const;

/** `?tipo=da-decidere|foto|video&persona={id}&n={shown}`: anything else is "tutto". */
export function readQuery(params: { tipo?: Param; persona?: Param; n?: Param }): PhotosQuery {
  const n = typeof params.n === "string" ? Number(params.n) : PAGE_SIZE;
  return {
    kind: KINDS.find((kind) => TIPO[kind] === params.tipo) ?? "all",
    person: isUuid(params.persona) ? params.persona : null,
    shown: Number.isInteger(n) ? Math.min(MAX_ITEMS, Math.max(PAGE_SIZE, n)) : PAGE_SIZE,
  };
}

export function queryHref({ kind, person, shown }: PhotosQuery): string {
  const params = new URLSearchParams();
  if (kind !== "all") params.set("tipo", TIPO[kind]);
  if (person) params.set("persona", person);
  if (shown > PAGE_SIZE) params.set("n", String(shown));
  const search = params.toString();
  return search ? `/invitati/foto?${search}` : "/invitati/foto";
}
