/** Shape of what the couple sends; the database has the last word (`20270106100000_wedding_page.sql`). */
import { z } from "zod";
import { PAGE_LIMITS } from "@/domain/page/contract";
import { MAX_LATITUDE } from "@/domain/page/map/frame";

export const COLOUR_NAME_MISSING = "Date un nome a questo colore.";

/** Trimmed, empty = null. The form sends what it parsed here, so null comes back to the server. */
const text = (max: number) =>
  z
    .string()
    .nullable()
    .transform((value) => (value ?? "").replace(/\r\n/g, "\n").trim())
    .pipe(z.string().max(max, `Al massimo ${max} caratteri.`))
    .transform((value) => value || null);

const version = z.number().int().min(0);
const slot = z.enum(["cover", "story"]);
const point = z.object({
  lat: z.number().min(-MAX_LATITUDE).max(MAX_LATITUDE),
  lon: z.number().min(-180).max(180),
});

const colour = z.object({
  name: z
    .string()
    .trim()
    .min(1, COLOUR_NAME_MISSING)
    .max(PAGE_LIMITS.colourName, `Al massimo ${PAGE_LIMITS.colourName} caratteri.`),
  hex: z.string().regex(/^#[0-9a-f]{6}$/i),
});

export const schemas = {
  place: z.object({
    version,
    address: text(PAGE_LIMITS.address),
    note: text(PAGE_LIMITS.note),
    point: point.nullable(),
    location: z.string().max(40).nullable(),
  }),
  story: z.object({ version, body: text(PAGE_LIMITS.story) }),
  dress: z.object({
    version,
    body: text(PAGE_LIMITS.dress),
    colours: z.array(colour).max(PAGE_LIMITS.colours),
  }),
  show: z.object({ part: z.enum(["cover", "place", "story", "dress"]), visible: z.boolean() }),
  search: z.object({ text: z.string().max(PAGE_LIMITS.address) }),
  point,
  photo: z.object({ slot, version: z.coerce.number().int().min(0) }),
  remove: z.object({ slot, version }),
};
