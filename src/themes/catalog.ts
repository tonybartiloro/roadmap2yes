import type { Theme, ThemeTokens } from "./types";

const FONTS = { heading: "Cormorant Garamond", body: "Figtree" } as const;

/** `accent` is the gold of the whole app: the same in every theme (FEAT-2026-029 design §2). */
const GOLD = { light: "#94691C", dark: "#E2BD74" } as const;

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
    glow: {
      light: ["#C7E0CC", "#F6D5CC", "#F4E2B9"],
      dark: ["#1D4231", "#45242C", "#3A3019"],
    },
    name: "Giardino",
    mood: "Salvia e pesca",
    fonts: FONTS,
    light: light({
      background: "#F3F4EF",
      foreground: "#1E2A23",
      card: "#FFFFFF",
      muted: "#E6ECE4",
      mutedForeground: "#556058",
      primary: "#2F5141",
      primaryForeground: "#FFFFFF",
      border: "#E3E8E0",
      input: "#707C73",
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
      input: "#7D8B81",
      soft: "#3B2429",
      paper: "#1F241D",
    }),
  },
  {
    id: "velluto",
    glow: {
      light: ["#F9D3B9", "#F9CBB8", "#F8E2B8"],
      dark: ["#50210F", "#432611", "#391B1A"],
    },
    name: "Velluto",
    mood: "Papavero e cachi",
    fonts: FONTS,
    light: light({
      background: "#FBF5EE",
      foreground: "#2E1B11",
      card: "#FFFFFF",
      muted: "#F5E8DB",
      mutedForeground: "#695141",
      primary: "#A62D02",
      primaryForeground: "#FFFFFF",
      border: "#F0E2D5",
      input: "#876A56",
      soft: "#FADFCE",
      paper: "#EBD9C5",
    }),
    dark: dark({
      background: "#1A100A",
      foreground: "#F8ECDF",
      card: "#271911",
      muted: "#38251A",
      mutedForeground: "#C8AE9B",
      primary: "#F39A6B",
      primaryForeground: "#331204",
      border: "#3F2B1F",
      input: "#977B6D",
      soft: "#4A2A1A",
      paper: "#2F1D13",
    }),
  },
  {
    id: "mediterraneo",
    glow: {
      light: ["#BEDAEC", "#D4E8E4", "#F0E3CC"],
      dark: ["#133A55", "#163D44", "#272B44"],
    },
    name: "Mediterraneo",
    mood: "Blu e rose bianche",
    fonts: FONTS,
    light: light({
      background: "#F1F5F6",
      foreground: "#13293D",
      card: "#FFFFFF",
      muted: "#E2EBEF",
      mutedForeground: "#4C5D6A",
      primary: "#1B5E8C",
      primaryForeground: "#FFFFFF",
      border: "#DEE8EC",
      input: "#657887",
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
    glow: {
      light: ["#D8CBEE", "#F1D1E1", "#D1DAF2"],
      dark: ["#37285D", "#442440", "#222E4E"],
    },
    name: "Provenza",
    mood: "Lavanda e glicine",
    fonts: FONTS,
    light: light({
      background: "#F5F3F8",
      foreground: "#2A2238",
      card: "#FFFFFF",
      muted: "#E9E4F1",
      mutedForeground: "#5C546F",
      primary: "#5B4590",
      primaryForeground: "#FFFFFF",
      border: "#E5DFEE",
      input: "#776E90",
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
