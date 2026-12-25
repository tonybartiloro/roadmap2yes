import { z } from "zod";

/** Shape of what the client sends; the database checks stay the real guard. */
export const TITLE_MAX = 80;
export const PLACE_MAX = 120;
export const NOTE_MAX = 300;
export const TIME_REQUIRED = "Scrivete l'ora.";
export const TITLE_REQUIRED = "Scrivete il titolo.";
const BAD_CHARACTERS = "Il testo contiene caratteri non validi.";

// Control and direction characters, as the database refuses them; a note may break lines.
const ONE_LINE_REFUSED =
  /[\u0000-\u001F\u007F-\u009F\u061C\u200E\u200F\u2028\u2029\u202A-\u202E\u2066-\u2069]/;
const NOTE_REFUSED =
  /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u061C\u200E\u200F\u2028\u2029\u202A-\u202E\u2066-\u2069]/;

/** Trimmed, counted as the database does (characters, not UTF-16 units). */
function text(max: number, refused: RegExp, clean: (value: string) => string) {
  return z
    .string()
    .transform((value) => clean(value).trim())
    .pipe(
      z
        .string()
        .refine((v) => [...v].length <= max, { message: `Al massimo ${max} caratteri.` })
        .refine((v) => !refused.test(v), { message: BAD_CHARACTERS }),
    );
}

const oneLine = (value: string) => value.replace(/\t/g, " ");
const lines = (value: string) => value.replace(/\r\n?/g, "\n").replace(/\t/g, " ");
/** Empty = not written. */
const optional = (field: ReturnType<typeof text>) =>
  field.nullable().transform((value) => value || null);

const moment = z.object({
  starts: z.string(TIME_REQUIRED).regex(/^([01]\d|2[0-3]):[0-5]\d$/, TIME_REQUIRED),
  title: text(TITLE_MAX, ONE_LINE_REFUSED, oneLine).pipe(z.string().min(1, TITLE_REQUIRED)),
  audience: z.enum(["all", "wedding", "party"]),
  place: optional(text(PLACE_MAX, ONE_LINE_REFUSED, oneLine)),
  note: optional(text(NOTE_MAX, NOTE_REFUSED, lines)),
});

const idVersion = z.object({ id: z.string().uuid(), version: z.number().int().min(1) });

export const schemas = {
  add: moment,
  update: moment.and(idVersion),
  /** Delete and restore. */
  version: idVersion,
  visible: z.object({ visible: z.boolean() }),
};
