import { THEMES } from "./catalog";
import type { Theme } from "./types";

/** The four themes of FEAT-2026-029; the default is "Giardino". */
export const APPROVED_THEME_IDS = THEMES.map((theme) => theme.id) as readonly string[];
export const DEFAULT_THEME_ID = "giardino";

/**
 * Removed themes that may still be saved (database, cookie): shown as the closest of the four
 * (FEAT-2026-029 plan, table 1). The saved name is never rewritten.
 */
const RETIRED_THEMES: Readonly<
  Record<string, { readonly name: string; readonly shownAs: string }>
> = {
  essenziale: { name: "Essenziale", shownAs: "giardino" },
  "art-deco": { name: "Art déco", shownAs: "giardino" },
  "rosa-antico": { name: "Rosa antico", shownAs: "velluto" },
  toscana: { name: "Toscana", shownAs: "velluto" },
  boho: { name: "Boho", shownAs: "velluto" },
  sera: { name: "Sera", shownAs: "velluto" },
  vivace: { name: "Vivace", shownAs: "velluto" },
  amalfi: { name: "Amalfi", shownAs: "mediterraneo" },
};

/** Name of the cookie that mirrors the wedding theme (id only, no personal data). */
export const THEME_COOKIE = "r2y-theme";
/** Name of the per-device mode preference key in `localStorage` (`system` | `light` | `dark`). */
export const MODE_STORAGE_KEY = "r2y-mode";

export function isApprovedThemeId(value: unknown): value is string {
  return typeof value === "string" && APPROVED_THEME_IDS.includes(value);
}

function retired(value: unknown) {
  return typeof value === "string" && Object.hasOwn(RETIRED_THEMES, value)
    ? RETIRED_THEMES[value]
    : undefined;
}

/** The theme to show for a saved name (any of the 12); `null` for anything else. Read only. */
export function currentThemeId(value: unknown): string | null {
  if (isApprovedThemeId(value)) return value;
  return retired(value)?.shownAs ?? null;
}

/** The label of a removed theme ("Toscana"), `null` for a current or unknown name. */
export function retiredThemeName(value: unknown): string | null {
  return retired(value)?.name ?? null;
}

export function getTheme(id: string): Theme {
  return themeOrDefault(currentThemeId(id) ?? DEFAULT_THEME_ID);
}

function themeOrDefault(id: string): Theme {
  const found = THEMES.find((theme) => theme.id === id);
  if (!found) throw new Error(`Theme catalogue is missing the theme "${id}"`);
  return found;
}

/**
 * Fallback chain (DES-16): the wedding's theme from the DB, else the `r2y-theme` cookie, else
 * "giardino". A removed name is translated; an unknown one falls through to the next source.
 */
export function resolveThemeId(
  fromDb: string | null | undefined,
  fromCookie: string | null | undefined,
): string {
  return currentThemeId(fromDb) ?? currentThemeId(fromCookie) ?? DEFAULT_THEME_ID;
}
