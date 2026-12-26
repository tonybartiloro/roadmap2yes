/**
 * The six styles and their 29 colour sets (design section 4). One source for the still card, the 3D scenes,
 * the video and the GIF. Ids are an archive: a published style or palette id is never removed and never
 * changes meaning (plan section 3). The animation palettes live in the scenes and are not touched here:
 * these are the CARD values only (`bg`, `ink`, `accent` are tested for contrast; `edge` and `seal` are
 * decorative).
 */

export type InviteEvent = "wedding" | "party";

export const WEDDING_STYLES = ["ceralacca", "fioritura", "fedi"] as const;
export const PARTY_STYLES = ["nero-oro", "champagne", "luci"] as const;
export type WeddingStyleId = (typeof WEDDING_STYLES)[number];
export type PartyStyleId = (typeof PARTY_STYLES)[number];
export type StyleId = WeddingStyleId | PartyStyleId;

/**
 * The couple's choice is a position 1-5; `id` is the stable slug used by the archive. The fifth, the colours of
 * "Papavero e cachi", is in every style but Fioritura, that has them at 2.
 */
export type PaletteNumber = 1 | 2 | 3 | 4 | 5;
export const PALETTE_NUMBERS: readonly PaletteNumber[] = [1, 2, 3, 4, 5];

export type CardColors = Readonly<{
  /** Background of the card. */
  bg: string;
  /** Phrase and names. */
  ink: string;
  /** Couple, date, place, labels; background of the "Rispondi" button (text `bg`). */
  accent: string;
  /** Border and pattern, decorative only. */
  edge: string;
  /** Seal or flourish, decorative only. */
  seal: string;
}>;

export type PaletteDef = Readonly<{
  id: string;
  name: string;
  /** The two dots shown next to the name in the picker (decorative: the name is always written). */
  dots: readonly [string, string];
  colors: CardColors;
}>;

export type StyleDef = Readonly<{
  id: StyleId;
  event: InviteEvent;
  name: string;
  palettes: readonly [PaletteDef, PaletteDef, PaletteDef, PaletteDef, ...PaletteDef[]];
}>;

const WAX_BG = "#f4ecdf";
const WAX_INK = "#3b2a18";
const NOIR_INK = "#f6e7c6";
const NOIR_ACCENT = "#e0ab5b";
const CHAMP_INK = "#fbe9c9";
const LIGHTS_INK = "#fff3dc";

export const STYLES: Readonly<Record<StyleId, StyleDef>> = {
  ceralacca: {
    id: "ceralacca",
    event: "wedding",
    name: "Ceralacca",
    palettes: [
      { id: "salvia", name: "Salvia e rosso", dots: ["#8fa198", "#8c1020"], colors: { bg: WAX_BG, ink: WAX_INK, accent: "#7d000e", edge: "#6f7f78", seal: "#7d000e" } },
      { id: "cipria", name: "Cipria e bordeaux", dots: ["#d9b3a8", "#5a0c1c"], colors: { bg: WAX_BG, ink: WAX_INK, accent: "#4a0410", edge: "#b38c82", seal: "#4a0410" } },
      { id: "azzurro", name: "Azzurro e blu", dots: ["#9db4c4", "#1c3259"], colors: { bg: WAX_BG, ink: WAX_INK, accent: "#0e2350", edge: "#73899a", seal: "#0e2350" } },
      { id: "avorio", name: "Avorio e oro", dots: ["#d8c9ae", "#b98a3e"], colors: { bg: WAX_BG, ink: WAX_INK, accent: "#7a5214", edge: "#a89a80", seal: "#c8923f" } },
      { id: "papavero", name: "Papavero e cachi", dots: ["#a62d02", "#e07a2c"], colors: { bg: WAX_BG, ink: WAX_INK, accent: "#8f2603", edge: "#c27a4c", seal: "#a62d02" } },
    ],
  },
  fioritura: {
    id: "fioritura",
    event: "wedding",
    name: "Fioritura",
    palettes: [
      { id: "pesca", name: "Pesca", dots: ["#f3cdbf", "#c4666a"], colors: { bg: "#f0d6ca", ink: "#5b352c", accent: "#7a4128", edge: "#d98c80", seal: "#6b2c24" } },
      { id: "rosso", name: "Papavero e cachi", dots: ["#a62d02", "#e07a2c"], colors: { bg: "#f0dfcb", ink: "#3f2214", accent: "#9a2a04", edge: "#d5622a", seal: "#a62d02" } },
      { id: "bianco-verde", name: "Bianco e verde", dots: ["#fbf8f0", "#7c8f6f"], colors: { bg: "#cbd4c3", ink: "#34432f", accent: "#46553a", edge: "#7c8f6f", seal: "#8a8f55" } },
      { id: "glicine", name: "Glicine", dots: ["#d5c6e0", "#7a5a96"], colors: { bg: "#ddd4e4", ink: "#40304f", accent: "#5e3d7a", edge: "#a283bd", seal: "#4a2f63" } },
    ],
  },
  fedi: {
    id: "fedi",
    event: "wedding",
    name: "Fedi",
    palettes: [
      { id: "seta-avorio", name: "Seta avorio", dots: ["#efe3cf", "#c99a4a"], colors: { bg: "#e9dfd1", ink: "#4d3922", accent: "#7a4f12", edge: "#e2d3bd", seal: "#c99a4a" } },
      { id: "seta-cipria", name: "Seta cipria", dots: ["#ecc8c0", "#c99a4a"], colors: { bg: "#e8cdc5", ink: "#5a2c28", accent: "#7a3d22", edge: "#dfb3a8", seal: "#c99a4a" } },
      { id: "seta-salvia", name: "Seta salvia", dots: ["#b7c4b0", "#c99a4a"], colors: { bg: "#b9c4b2", ink: "#24321f", accent: "#3f2f0c", edge: "#98a98f", seal: "#c99a4a" } },
      { id: "seta-blu-notte", name: "Seta blu notte", dots: ["#1e2f52", "#e3b765"], colors: { bg: "#13203c", ink: "#f3e6cb", accent: "#f0c678", edge: "#13264d", seal: "#e3b765" } },
      { id: "papavero", name: "Papavero e cachi", dots: ["#a62d02", "#e07a2c"], colors: { bg: "#7f2707", ink: "#fdebd0", accent: "#ffd19a", edge: "#a03c10", seal: "#e3b765" } },
    ],
  },
  "nero-oro": {
    id: "nero-oro",
    event: "party",
    name: "Nero e oro",
    palettes: [
      { id: "nero", name: "Nero e oro", dots: ["#1b1715", "#e0ab5b"], colors: { bg: "#14100e", ink: NOIR_INK, accent: NOIR_ACCENT, edge: NOIR_ACCENT, seal: NOIR_ACCENT } },
      { id: "bordeaux", name: "Bordeaux e oro", dots: ["#4b0d1b", "#e0ab5b"], colors: { bg: "#38081a", ink: NOIR_INK, accent: NOIR_ACCENT, edge: NOIR_ACCENT, seal: NOIR_ACCENT } },
      { id: "blu-notte", name: "Blu notte e oro", dots: ["#142a52", "#e0ab5b"], colors: { bg: "#0d1d3d", ink: NOIR_INK, accent: NOIR_ACCENT, edge: NOIR_ACCENT, seal: NOIR_ACCENT } },
      { id: "smeraldo", name: "Smeraldo e oro", dots: ["#0d4636", "#e0ab5b"], colors: { bg: "#083025", ink: NOIR_INK, accent: NOIR_ACCENT, edge: NOIR_ACCENT, seal: NOIR_ACCENT } },
      { id: "papavero", name: "Papavero e cachi", dots: ["#a62d02", "#e07a2c"], colors: { bg: "#5a1604", ink: NOIR_INK, accent: "#f5ab66", edge: "#f0954a", seal: "#f0954a" } },
    ],
  },
  champagne: {
    id: "champagne",
    event: "party",
    name: "Champagne",
    palettes: [
      { id: "ambra", name: "Cachi e ambra", dots: ["#5a2c12", "#f39a4e"], colors: { bg: "#2c170c", ink: CHAMP_INK, accent: "#f5a25c", edge: "#e8843c", seal: "#f5a25c" } },
      { id: "rose", name: "Rosé", dots: ["#5a2030", "#f3a08c"], colors: { bg: "#34101c", ink: CHAMP_INK, accent: "#f3a08c", edge: "#f3a08c", seal: "#f3a08c" } },
      { id: "blu-notte", name: "Blu notte", dots: ["#132a55", "#f0b95a"], colors: { bg: "#101e3a", ink: CHAMP_INK, accent: "#f0b95a", edge: "#f0b95a", seal: "#f0b95a" } },
      { id: "smeraldo", name: "Smeraldo", dots: ["#0d4636", "#f0b95a"], colors: { bg: "#082c22", ink: CHAMP_INK, accent: "#f0b95a", edge: "#f0b95a", seal: "#f0b95a" } },
      { id: "papavero", name: "Papavero e cachi", dots: ["#a62d02", "#e07a2c"], colors: { bg: "#551a06", ink: CHAMP_INK, accent: "#fbb070", edge: "#f0843a", seal: "#fbb070" } },
    ],
  },
  luci: {
    id: "luci",
    event: "party",
    name: "Luci in giardino",
    palettes: [
      { id: "tramonto", name: "Tramonto", dots: ["#2a4a63", "#e2a270"], colors: { bg: "#14304a", ink: LIGHTS_INK, accent: "#f0bd86", edge: "#6c5a62", seal: "#e2a270" } },
      { id: "notte-blu", name: "Notte blu", dots: ["#0d1c44", "#5a78b8"], colors: { bg: "#0a1636", ink: LIGHTS_INK, accent: "#9fb6e6", edge: "#2a4270", seal: "#5a78b8" } },
      { id: "crepuscolo", name: "Crepuscolo", dots: ["#3a2760", "#e08a9a"], colors: { bg: "#261d4c", ink: LIGHTS_INK, accent: "#f2b79c", edge: "#6b4568", seal: "#e08a9a" } },
      { id: "ora-verde", name: "Ora verde", dots: ["#0d3b3c", "#d8c07a"], colors: { bg: "#0a2f35", ink: LIGHTS_INK, accent: "#e6cd90", edge: "#476457", seal: "#d8c07a" } },
      { id: "papavero", name: "Papavero e cachi", dots: ["#a62d02", "#e07a2c"], colors: { bg: "#4e1509", ink: LIGHTS_INK, accent: "#ffb877", edge: "#8f3c1c", seal: "#e07a2c" } },
    ],
  },
};

export const STYLES_BY_EVENT: Readonly<Record<InviteEvent, readonly StyleId[]>> = {
  wedding: WEDDING_STYLES,
  party: PARTY_STYLES,
};

/** What a couple gets before choosing: first style, first palette. */
export const DEFAULT_STYLE: Readonly<Record<InviteEvent, StyleId>> = {
  wedding: "ceralacca",
  party: "nero-oro",
};
export const DEFAULT_PALETTE: PaletteNumber = 1;

export function isStyleId(value: unknown): value is StyleId {
  return typeof value === "string" && Object.hasOwn(STYLES, value);
}

export function isPaletteNumber(value: unknown): value is PaletteNumber {
  return PALETTE_NUMBERS.some((n) => n === value);
}

/** A style that exists AND belongs to the event; anything else becomes the default (never an error). */
export function resolveStyle(event: InviteEvent, style: unknown, palette: unknown): { style: StyleDef; palette: PaletteNumber; def: PaletteDef } {
  const known = isStyleId(style) && STYLES[style].event === event ? STYLES[style] : STYLES[DEFAULT_STYLE[event]];
  const chosen = isPaletteNumber(palette) ? known.palettes[palette - 1] : undefined;
  return chosen
    ? { style: known, palette: palette as PaletteNumber, def: chosen }
    : { style: known, palette: DEFAULT_PALETTE, def: known.palettes[DEFAULT_PALETTE - 1]! };
}

/** The colours a style has, with their numbers. */
export function palettesOf(style: StyleDef): { palette: PaletteNumber; def: PaletteDef }[] {
  return PALETTE_NUMBERS.flatMap((palette) => {
    const def = style.palettes[palette - 1];
    return def ? [{ palette, def }] : [];
  });
}

/** The 29 (style, palette) combinations, for tests and the contact sheet. */
export function allCombinations(): { style: StyleDef; palette: PaletteNumber; def: PaletteDef }[] {
  return (Object.values(STYLES) as StyleDef[]).flatMap((style) => palettesOf(style).map((one) => ({ style, ...one })));
}

/** CSS custom properties of design section 4, from the one choice. */
export function cardCssVariables(colors: CardColors): Record<`--inv-${string}`, string> {
  return {
    "--inv-bg": colors.bg,
    "--inv-ink": colors.ink,
    "--inv-accent": colors.accent,
    "--inv-edge": colors.edge,
    "--inv-seal": colors.seal,
  };
}
