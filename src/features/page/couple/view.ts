/** The words of the list: one row per section of the guests' page. */
import type { PagePart } from "@/domain/page/contract";
import type { PageData } from "./types";

export const PART_TITLES: Record<PagePart, string> = {
  cover: "Foto in alto",
  place: "Luogo e mappa",
  story: "La nostra storia",
  dress: "Come vestirsi",
};

export const PLACE_CHANGED = "Il luogo è cambiato: confermatelo";

/** "Scelta il 27 dicembre". */
const chosenOn = (iso: string) =>
  `Scelta il ${new Intl.DateTimeFormat("it-IT", {
    day: "numeric",
    month: "long",
    timeZone: "Europe/Rome",
  }).format(new Date(iso))}`;

export const locationName = (location: PageData["location"]) =>
  location ? [location.name, location.comune].filter(Boolean).join(", ") : null;

export const hasContent = (data: PageData, part: PagePart): boolean => {
  if (part === "cover") return data.photos.cover !== null;
  const { body, colours } = data.parts[part];
  return body !== null || colours.length > 0;
};

export function partStatus(data: PageData, part: PagePart): string {
  if (part === "cover") {
    return data.photos.cover ? chosenOn(data.photos.cover.updatedAt) : "Nessuna foto";
  }
  if (!hasContent(data, part)) return "Da scrivere";
  const { body, colours, confirmed, lat, map } = data.parts[part];
  if (part === "place") {
    if (!confirmed) return PLACE_CHANGED;
    const where = locationName(data.location) ?? body!;
    if (lat === null) return `${where}: senza mappa`;
    return map ? where : `${where}: mappa da ridisegnare`;
  }
  if (part === "story") return data.photos.story ? "Scritta, con una foto" : "Scritta";
  const count = colours.length === 1 ? "1 colore" : `${colours.length} colori`;
  if (!body) return count;
  return colours.length ? `Testo e ${count}` : "Solo testo";
}

export type OtherSection = {
  key: "programme" | "gifts" | "photos";
  title: string;
  status: string;
  href: string;
};

/** Their switch lives on their own page: here the state and "Apri". */
export function otherRows({ programme, gifts, guestPhotos }: PageData): OtherSection[] {
  const state = (on: boolean) => (on ? "Accesa" : "Spenta");
  const rows: OtherSection[] = [];
  if (programme) {
    const moments =
      programme.count === null
        ? ""
        : ` · ${programme.count === 1 ? "1 momento" : `${programme.count} momenti`}`;
    rows.push({
      key: "programme",
      title: "Programma della giornata",
      status: `${programme.visible ? "Acceso" : "Spento"}${moments}`,
      href: "/invitati/programma",
    });
  }
  if (gifts) {
    rows.push({
      key: "gifts",
      title: "Lista nozze",
      status: `${state(gifts.visible)} · ${gifts.count === 1 ? "1 voce" : `${gifts.count} voci`}`,
      href: "/regali",
    });
  }
  if (guestPhotos) {
    rows.push({
      key: "photos",
      title: "Foto e video degli ospiti",
      status: guestPhotos.on ? "Accesa" : "Spenta · si accende da Opzioni",
      href: "/altro/foto-ospiti",
    });
  }
  return rows;
}

export const CONFLICT_LABELS = {
  address: "Indirizzo",
  body: "Testo",
  note: "Nota",
  point: "Punto sulla mappa",
  colours: "Colori",
  photo: "Foto",
} as const;

export function conflictValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (field === "point") {
    const { lat, lon } = value as { lat: number; lon: number };
    return `${lat}, ${lon}`;
  }
  if (field === "colours") {
    return (value as { name: string }[]).map((c) => c.name).join(", ") || "—";
  }
  return String(value);
}
