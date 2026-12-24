import type { Theme, ThemeTokens } from "./types";

const FONTS = { heading: "Cormorant Garamond", body: "Figtree" } as const;

/** `accent` is the gold of the whole app: the same in every theme (FEAT-2026-029 design §2). */
const GOLD = { light: "#A67620", dark: "#E2BD74" } as const;

const light = (tokens: Omit<ThemeTokens, "accent">): ThemeTokens => ({
  ...tokens,
  accent: GOLD.light,
});
const dark = (tokens: Omit<ThemeTokens, "accent">): ThemeTokens => ({
  ...tokens,
  accent: GOLD.dark,
});

/**
 * The four themes (FEAT-2026-029, design §2 and §9). Hex colours only; the CSS is generated from
 * this file by `npm run gen:themes` (scripts/gen-themes-css.ts). The eight names that were removed
 * are translated when read (`approved.ts`), never rewritten.
 * `accent` is graphic only (>=3:1 on background and card, NEVER on muted, NEVER as text).
 */
export const THEMES: readonly Theme[] = [
  {
    id: "giardino",
    name: "Giardino",
    mood: "Salvia e pesca",
    fonts: FONTS,
    light: light({
      background: "#F3F4EF",
      foreground: "#1E2A23",
      card: "#FFFFFF",
      muted: "#E6ECE4",
      mutedForeground: "#5A665E",
      primary: "#2F5141",
      primaryForeground: "#FFFFFF",
      border: "#E3E8E0",
      input: "#7A867D",
      soft: "#F5DEDB",
      paper: "#E6D7CD",
    }),
    dark: dark({
      background: "#101612",
      foreground: "#F0F2EA",
      card: "#1B241E",
      muted: "#28342C",
      mutedForeground: "#A2ADA4",
      primary: "#A9CDB4",
      primaryForeground: "#12211A",
      border: "#2B372F",
      input: "#76847A",
      soft: "#3B2429",
      paper: "#1F241D",
    }),
  },
  {
    id: "velluto",
    name: "Velluto",
    mood: "Bordeaux e rose rosse",
    fonts: FONTS,
    light: light({
      background: "#F8F3F1",
      foreground: "#2B1519",
      card: "#FFFFFF",
      muted: "#F1E4E1",
      mutedForeground: "#6B5256",
      primary: "#6E1F35",
      primaryForeground: "#FFFFFF",
      border: "#EDE0DD",
      input: "#8E7276",
      soft: "#F6DCD8",
      paper: "#E4D8C8",
    }),
    dark: dark({
      background: "#170E10",
      foreground: "#F6E8E6",
      card: "#23171A",
      muted: "#332327",
      mutedForeground: "#C0A6A9",
      primary: "#EBA0B0",
      primaryForeground: "#2E0C16",
      border: "#39282C",
      input: "#8A6F73",
      soft: "#42232A",
      paper: "#2B1B19",
    }),
  },
  {
    id: "mediterraneo",
    name: "Mediterraneo",
    mood: "Blu e rose bianche",
    fonts: FONTS,
    light: light({
      background: "#F1F5F6",
      foreground: "#13293D",
      card: "#FFFFFF",
      muted: "#E2EBEF",
      mutedForeground: "#526472",
      primary: "#1B5E8C",
      primaryForeground: "#FFFFFF",
      border: "#DEE8EC",
      input: "#6F8494",
      soft: "#DCE9F0",
      paper: "#DCDCD8",
    }),
    dark: dark({
      background: "#0D171F",
      foreground: "#E8F0F5",
      card: "#17242E",
      muted: "#223440",
      mutedForeground: "#9FB4C4",
      primary: "#8CC3E6",
      primaryForeground: "#0A1A26",
      border: "#263843",
      input: "#6E8799",
      soft: "#20394A",
      paper: "#1D2429",
    }),
  },
  {
    id: "provenza",
    name: "Provenza",
    mood: "Lavanda e glicine",
    fonts: FONTS,
    light: light({
      background: "#F5F3F8",
      foreground: "#2A2238",
      card: "#FFFFFF",
      muted: "#E9E4F1",
      mutedForeground: "#5F5772",
      primary: "#5B4590",
      primaryForeground: "#FFFFFF",
      border: "#E5DFEE",
      input: "#80769A",
      soft: "#EADFF2",
      paper: "#DED4D5",
    }),
    dark: dark({
      background: "#14111B",
      foreground: "#EEE9F6",
      card: "#1F1A29",
      muted: "#2D2639",
      mutedForeground: "#B4ABC7",
      primary: "#BFADEE",
      primaryForeground: "#1D1230",
      border: "#322A40",
      input: "#80789A",
      soft: "#382B4A",
      paper: "#261E26",
    }),
  },
];
