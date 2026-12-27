import {
  DATE_TO_CONFIRM,
  PLACE_TO_CONFIRM,
  formatDateIt,
  formatDayIt,
  formatTimeIt,
} from "./dates";
import { isMusicId, type MusicId } from "./music";
import {
  coupleNames,
  inviteNames,
  joinNames,
  viWord,
  type FirstPartner,
  type InvitePerson,
} from "./names";
import {
  resolveStyle,
  type CardColors,
  type InviteEvent,
  type PaletteNumber,
  type StyleId,
} from "./styles";
import { resolveTextForPage, type TextField, type TextValues } from "./texts";

/**
 * `InviteContent`: the one starting object for the page, the preview, the video, the GIF and the archive.
 * Built here from raw data; the renderers only read it.
 */

export type InviteInput = Readonly<{
  event: InviteEvent;
  /** The people of THIS invitation, any order: adults, children, infants is applied here. */
  people: readonly InvitePerson[];
  partner1: string | null;
  partner2: string | null;
  first?: FirstPartner;
  /** `YYYY-MM-DD`, or null when not chosen or only a period. */
  date: string | null;
  /** `HH:MM`, optional. */
  time: string | null;
  /** Name and town of the chosen location, already joined by `placeLabel`. */
  place: string | null;
  style: string | null | undefined;
  palette: number | null | undefined;
  /** Of the opening; anything unknown = none. */
  music?: string | null | undefined;
  /** Custom texts by field; empty or missing = the default. */
  texts?: Partial<Record<TextField, string | null>>;
}>;

export type InviteContent = Readonly<{
  event: InviteEvent;
  style: StyleId;
  styleName: string;
  palette: PaletteNumber;
  paletteName: string;
  colors: CardColors;
  /** First names, adults then children then infants. */
  names: string[];
  namesText: string;
  couple: string[];
  coupleText: string;
  phrase: string;
  /** "12 giugno 2027" or "Data da confermare". */
  dateText: string;
  /** "sabato 12 giugno 2027" or "Data da confermare": the date line of the invitation. */
  dayText: string;
  dateKnown: boolean;
  /** "ore 16.30" / "dalle 21.30", or null (no line). */
  timeText: string | null;
  /** "Villa Aurora, Fiesole" or "Luogo da confermare". */
  placeText: string;
  placeKnown: boolean;
  /** The values behind the placeholders, for the texts of email and chat. */
  values: TextValues;
  /** Not there = no music: whoever chose none has the same content as before there was any. */
  music?: MusicId;
}>;

/** BR3: name and town of the location; either may be missing. */
export function placeLabel(name: string | null | undefined, town: string | null | undefined): string | null {
  const parts = [name, town].map((part) => (part ?? "").trim()).filter((part) => part !== "");
  return parts.length === 0 ? null : parts.join(", ");
}

/** Placeholder values of an invitation; `data`, `ora` and `luogo` are null when missing. */
export function textValues(input: InviteInput): TextValues {
  const names = inviteNames(input.people);
  const couple = coupleNames(input.partner1, input.partner2, input.first);
  return {
    nomi: joinNames(names),
    vi: viWord(names.length),
    sposi: couple.length > 0 ? joinNames(couple) : null,
    data: formatDateIt(input.date),
    ora: formatTimeIt(input.event, input.time),
    luogo: input.place && input.place.trim() !== "" ? input.place.trim() : null,
  };
}

/** Null when no partner has a name: the invitation does not exist (BR4). */
export function buildInviteContent(input: InviteInput): InviteContent | null {
  const couple = coupleNames(input.partner1, input.partner2, input.first);
  if (couple.length === 0) return null;
  const names = inviteNames(input.people);
  const values = textValues(input);
  const { style, palette, def } = resolveStyle(input.event, input.style, input.palette);
  return {
    event: input.event,
    style: style.id,
    styleName: style.name,
    palette,
    paletteName: def.name,
    colors: def.colors,
    names,
    namesText: values.nomi,
    couple,
    coupleText: joinNames(couple),
    phrase: resolveTextForPage(input.event, "phrase", input.texts?.phrase, values, couple.length),
    dateText: values.data ?? DATE_TO_CONFIRM,
    dayText: formatDayIt(input.date) ?? DATE_TO_CONFIRM,
    dateKnown: values.data !== null,
    timeText: values.ora,
    placeText: values.luogo ?? PLACE_TO_CONFIRM,
    placeKnown: values.luogo !== null,
    values,
    ...(isMusicId(input.music) ? { music: input.music } : {}),
  };
}
