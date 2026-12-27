/**
 * The wedding page (FEAT-2026-039, "Seguito 9"): what the database hands over for the guests, pure and
 * client-safe. Everything is rebuilt key by key, so nothing else can reach a page. A malformed part is
 * `null` (= not there): the page is an extra and must never take the answers away.
 */
export type PagePart = "cover" | "place" | "story" | "dress";
export type ImageSlot = "cover" | "story";
export type ImageSize = "large" | "small";

export const PAGE_PARTS: readonly PagePart[] = ["cover", "place", "story", "dress"];

/** The same limits as the database (`20270106100000_wedding_page.sql`). */
export const PAGE_LIMITS = {
  address: 200,
  note: 300,
  story: 2000,
  dress: 500,
  colours: 6,
  colourName: 24,
  largeBytes: 600_000,
  smallBytes: 250_000,
  mapBytes: 60_000,
} as const;

/** `w` and `h` are those of the large one; `stamp` changes at every save, so an address is for ever. */
export type PageImage = { stamp: string; w: number; h: number };

export type MapLabel = {
  text: string;
  /** Centre, in percent of the frame; `r` in degrees. */
  x: number;
  y: number;
  r: number;
  kind: "street" | "place" | "green";
  /** It fits at 280 px too; false = only from 560 px up. */
  phone: boolean;
};

export type MapLayer = "green" | "water" | "river" | "buildings" | "minor" | "main";

export const MAP_LAYERS: readonly MapLayer[] = [
  "green",
  "water",
  "river",
  "buildings",
  "minor",
  "main",
];

/** The frame of every drawing, around the centre it was drawn for. */
export const MAP_FRAME = { w: 720, h: 441 } as const;

/** How wide the frame is on the ground: 3200 where 1600 would not say where the place is. */
export type MapMetres = 1600 | 3200;

export type MapDrawing = {
  v: 1;
  w: 720;
  h: 441;
  metres: MapMetres;
  center: { lat: number; lon: number };
  /** `d` attributes, already clipped and simplified: only `M`, `l`, `z`, digits, spaces, `.` and `-`. */
  paths: Record<MapLayer, string>;
  labels: MapLabel[];
};

export type PagePlace = {
  address: string;
  note: string | null;
  lat: number | null;
  lon: number | null;
  map: MapDrawing | null;
};

export type DressColour = { name: string; hex: string };

export type WeddingPageInfo = {
  cover: PageImage | null;
  place: PagePlace | null;
  story: { text: string; photo: PageImage | null } | null;
  dress: { text: string; colours: DressColour[] } | null;
};

/** How the addresses are made: not the same for a guest and for the couple's preview. */
export type PageLinks = {
  image(slot: ImageSlot, size: ImageSize, stamp: string): string;
  /** null = no calendar (no date). */
  calendar(event: "wedding" | "party"): string | null;
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

const STAMP = /^[0-9a-f]{8}$/;
const HEX = /^#[0-9a-f]{6}$/i;
const PATH = /^[Mlz0-9 .-]*$/;
const MAX_SIDE = 2000;
const MAX_LABELS = 40;

const within = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const side = (v: unknown): v is number => within(v, 1, MAX_SIDE) && Number.isInteger(v);
const filled = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

function pickImage(raw: unknown): PageImage | null {
  if (!isObj(raw)) return null;
  const { stamp, w, h } = raw;
  if (typeof stamp !== "string" || !STAMP.test(stamp) || !side(w) || !side(h)) return null;
  return { stamp, w, h };
}

function pickPoint(lat: unknown, lon: unknown): { lat: number; lon: number } | null {
  return within(lat, -90, 90) && within(lon, -180, 180) ? { lat, lon } : null;
}

function pickLabel(raw: unknown): MapLabel | null {
  if (!isObj(raw)) return null;
  const { text, x, y, r, kind, phone } = raw;
  if (!filled(text) || text.length > 80) return null;
  if (!within(x, 0, 100) || !within(y, 0, 100) || !within(r, -90, 90)) return null;
  if (kind !== "street" && kind !== "place" && kind !== "green") return null;
  if (typeof phone !== "boolean") return null;
  return { text, x, y, r, kind, phone };
}

/** The drawing, or `null`: then the page shows the address and the buttons only. */
export function pickMap(raw: unknown): MapDrawing | null {
  if (!isObj(raw) || !isObj(raw["center"]) || !isObj(raw["paths"])) return null;
  if (raw["v"] !== 1) return null;
  if (raw["w"] !== MAP_FRAME.w || raw["h"] !== MAP_FRAME.h) return null;
  const metres = raw["metres"];
  if (metres !== 1600 && metres !== 3200) return null;
  const center = pickPoint(raw["center"]["lat"], raw["center"]["lon"]);
  if (!center) return null;
  const paths = {} as Record<MapLayer, string>;
  for (const layer of MAP_LAYERS) {
    const d = raw["paths"][layer];
    if (typeof d !== "string" || !PATH.test(d)) return null;
    paths[layer] = d;
  }
  const names = raw["labels"];
  if (!Array.isArray(names) || names.length > MAX_LABELS) return null;
  const labels = names.map(pickLabel);
  if (!labels.every((label): label is MapLabel => label !== null)) return null;
  return { v: 1, ...MAP_FRAME, metres, center, paths, labels };
}

function pickPlace(raw: unknown): PagePlace | null {
  if (!isObj(raw) || !filled(raw["address"])) return null;
  const point = pickPoint(raw["lat"], raw["lon"]);
  return {
    address: raw["address"],
    note: filled(raw["note"]) ? raw["note"] : null,
    lat: point?.lat ?? null,
    lon: point?.lon ?? null,
    // never a drawing without the point it was made for
    map: point ? pickMap(raw["map"]) : null,
  };
}

export function pickColours(raw: unknown): DressColour[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isObj)
    .flatMap(({ name, hex }) =>
      filled(name) &&
      name.length <= PAGE_LIMITS.colourName &&
      typeof hex === "string" &&
      HEX.test(hex)
        ? [{ name, hex }]
        : [],
    )
    .slice(0, PAGE_LIMITS.colours);
}

/** The `info` object of `rsvp_info`. Never throws; what is odd is not there. */
export function pickInfo(raw: unknown): WeddingPageInfo {
  const info = isObj(raw) ? raw : {};
  const story = isObj(info["story"]) ? info["story"] : null;
  const dress = isObj(info["dress"]) ? info["dress"] : null;
  const colours = dress ? pickColours(dress["colours"]) : [];
  const dressText = dress && filled(dress["text"]) ? dress["text"] : "";
  return {
    cover: pickImage(info["cover"]),
    place: pickPlace(info["place"]),
    story:
      story && filled(story["text"])
        ? { text: story["text"], photo: pickImage(story["photo"]) }
        : null,
    dress: dressText !== "" || colours.length > 0 ? { text: dressText, colours } : null,
  };
}
