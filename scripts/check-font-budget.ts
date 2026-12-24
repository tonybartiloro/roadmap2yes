import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { THEMES } from "../src/themes/catalog";
import { fontVariableName } from "../src/themes/font-names";
import { FONT_ITALIC_WEIGHTS, FONT_WEIGHTS } from "../src/themes/font-specs";
import type { Theme } from "../src/themes/types";

/**
 * `npm run check:fonts` (plan §8, DES-22, §3 of FEAT-2026-026, AC11 of FEAT-2026-029). Budgets:
 *
 * - Themes: per theme at most 4 woff2 files and about 120 KB for the two families it uses.
 * - Invitation: the faces of `src/features/invites/fonts.ts` at most 130 KB, on their own. They are
 *   told apart from the themes' because `next build` writes them in the CSS file that also defines
 *   `--font-invite-*`.
 * - Home: what the phone really gets. All the CSS files of `/` (the invitation's sheet is one of
 *   them) are read: each face the Home draws must be declared by one file only (a second
 *   declaration of the same family, weight and style would replace ours), and those faces plus the
 *   heaviest rose stay within 120 KB.
 *
 * Only the `latin` face is counted: it is the only one a page in Italian downloads (the browser skips
 * faces whose `unicode-range` is not needed).
 *
 * 1. Static check (always): weights per family from `src/themes/font-specs.ts`.
 * 2. Build check: reads the `@font-face` rules `next build` emitted in `.next/static` and measures
 *    the real woff2 files. In CI (`CI=true`) a missing build is an error; locally it is skipped
 *    with a notice (run `npm run build` first).
 */
export const MAX_FILES = 4;
export const MAX_BYTES = 120 * 1024;
export const MAX_INVITE_BYTES = 130 * 1024;
export const MAX_HOME_BYTES = 120 * 1024;
const HOME_MANIFEST = ".next/server/app/(app)/page_client-reference-manifest.js";
const ROSES_DIR = "src/features/home/roses";
/** Present only in the CSS file written for `src/features/invites/fonts.ts`. */
export const INVITE_MARKER = "--font-invite-";

export interface Face {
  family: string;
  file: string;
  weight?: string;
  style?: string;
}

/** A face the pages draw text with. */
export interface Needed {
  family: string;
  weight: string;
  style: string;
}

/** The latin `@font-face` rules of one CSS file; `file` is the woff2 path resolved against `cssDir`. */
export function latinFacesOf(css: string, cssDir: string): Face[] {
  const faces: Face[] = [];
  for (const [, body] of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const family = /font-family:\s*"?([^;"]+?)"?\s*[;}]/.exec(body ?? "")?.[1];
    const url = /url\(([^)]+)\)/.exec(body ?? "")?.[1]?.replace(/["']/g, "");
    const range = /unicode-range:\s*([^;}]+)/.exec(body ?? "")?.[1] ?? "";
    if (!family || !url || family.endsWith("Fallback")) continue;
    // The latin subset starts at U+0000 (printed as U+??).
    if (!/U\+\?\?(,|$)/.test(range.trim())) continue;
    const weight = /font-weight:\s*([^;}]+)/.exec(body ?? "")?.[1]?.trim() ?? "400";
    const style = /font-style:\s*([^;}]+)/.exec(body ?? "")?.[1]?.trim() ?? "normal";
    faces.push({ family, file: resolve(cssDir, url), weight, style });
  }
  return faces;
}

/** Splits the faces of the build in the themes' and the invitation's, by the CSS file they are in. */
export function splitFaces(sheets: { dir: string; css: string }[]): {
  themes: Face[];
  invite: Face[];
} {
  const themes = new Map<string, Face>();
  const invite = new Map<string, Face>();
  for (const { dir, css } of sheets) {
    const target = css.includes(INVITE_MARKER) ? invite : themes;
    for (const face of latinFacesOf(css, dir))
      target.set(`${face.family}|${face.file}|${face.weight}|${face.style}`, face);
  }
  return { themes: [...themes.values()], invite: [...invite.values()] };
}

/** The family name behind each `--font-*` variable of the sheets (next/font renames families). */
export function familyVariables(css: string): Map<string, string> {
  const names = new Map<string, string>();
  for (const [, variable = "", family = ""] of css.matchAll(
    /(--font-[a-z0-9-]+):\s*(?!var\()"?([^",;}]+)/g,
  )) {
    names.set(variable, family.trim());
  }
  return names;
}

/** The faces a theme draws with: heading, heading italic and body (`latin`). */
export function neededFaces(theme: Theme, names: Map<string, string>): Needed[] {
  const { heading, body } = theme.fonts;
  const of = (face: string, weights: readonly string[], style: string): Needed[] =>
    weights.map((weight) => ({
      family: names.get(fontVariableName(face)) ?? face,
      weight,
      style,
    }));
  return [
    ...of(heading, FONT_WEIGHTS[heading] ?? [], "normal"),
    ...of(`${heading} italic`, FONT_ITALIC_WEIGHTS[heading] ?? [], "italic"),
    ...of(body, FONT_WEIGHTS[body] ?? [], "normal"),
  ];
}

/**
 * The files behind the needed faces. A face declared by several files counts the heaviest (the last
 * sheet loaded wins, and the order is not ours) and is reported.
 */
export function pickFiles(
  needed: Needed[],
  faces: Face[],
  bytesOf: (file: string) => number,
): { files: string[]; failures: string[] } {
  const files = new Set<string>();
  const failures: string[] = [];
  for (const { family, weight, style } of needed) {
    const found = [
      ...new Set(
        faces
          .filter((f) => f.family === family && f.weight === weight && f.style === style)
          .map((f) => f.file),
      ),
    ].sort((a, b) => bytesOf(b) - bytesOf(a));
    const label = `"${family}" ${weight} ${style}`;
    if (found.length === 0) failures.push(`no latin face ${label} in the build`);
    if (found.length > 1) failures.push(`${label} is declared by ${found.length} different files`);
    if (found[0]) files.add(found[0]);
  }
  return { files: [...files], failures };
}

const kb = (bytes: number) => (bytes / 1024).toFixed(1);

function sizeOf(faces: Face[]): { files: string[]; bytes: number } {
  const files = [...new Set(faces.map((face) => face.file))];
  const bytes = files.reduce((sum, file) => sum + (existsSync(file) ? statSync(file).size : 0), 0);
  return { files, bytes };
}

/** Failures of the build for the invitation's faces: they must exist and fit the budget. */
export function inviteFailures(faces: Face[], bytesOf: (files: string[]) => number): string[] {
  if (faces.length === 0) return ["invitation: no latin face in the build"];
  const files = [...new Set(faces.map((face) => face.file))];
  const bytes = bytesOf(files);
  return bytes > MAX_INVITE_BYTES
    ? [`invitation: ${kb(bytes)} KB (max ${kb(MAX_INVITE_BYTES)})`]
    : [];
}

function listCss(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return listCss(path);
    return entry.name.endsWith(".css") ? [path] : [];
  });
}

function main(): void {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const failures: string[] = [];

  // 1. Static
  for (const theme of THEMES) {
    const heading = FONT_WEIGHTS[theme.fonts.heading];
    const body = FONT_WEIGHTS[theme.fonts.body];
    if (!heading || !body) {
      failures.push(`${theme.id}: family not declared in font-specs.ts`);
      continue;
    }
    const italic = FONT_ITALIC_WEIGHTS[theme.fonts.heading] ?? [];
    if (heading.length !== 1)
      failures.push(`${theme.id}: heading must use exactly 1 upright weight`);
    if (italic.length > 1) failures.push(`${theme.id}: heading must use at most 1 italic weight`);
    if (body.length > 2) failures.push(`${theme.id}: body must use at most 2 weights`);
    if (heading.length + italic.length + body.length > MAX_FILES)
      failures.push(`${theme.id}: more than ${MAX_FILES} faces`);
  }

  // 2. Build
  const staticDir = join(root, ".next/static");
  if (!existsSync(staticDir)) {
    if (process.env["CI"])
      failures.push("no build found in .next/static: run `npm run build` first");
    else console.log("Build check skipped: run `npm run build` first.");
  } else {
    const read = (path: string) => ({ dir: dirname(path), css: readFileSync(path, "utf8") });
    const sheets = listCss(staticDir).map(read);
    const { themes, invite } = splitFaces(sheets);
    const rows: string[] = [];
    const names = familyVariables(sheets.map((sheet) => sheet.css).join("\n"));
    const bytesOf = (file: string) => (existsSync(file) ? statSync(file).size : 0);
    const total = (files: string[]) => files.reduce((sum, file) => sum + bytesOf(file), 0);
    for (const theme of THEMES) {
      const picked = pickFiles(neededFaces(theme, names), themes, bytesOf);
      const bytes = total(picked.files);
      rows.push(`${theme.id.padEnd(14)} ${picked.files.length} files  ${kb(bytes).padStart(6)} KB`);
      failures.push(...picked.failures.map((failure) => `${theme.id}: ${failure}`));
      if (picked.files.length > MAX_FILES)
        failures.push(`${theme.id}: ${picked.files.length} files (max ${MAX_FILES})`);
      if (bytes > MAX_BYTES) failures.push(`${theme.id}: ${kb(bytes)} KB (max ${kb(MAX_BYTES)})`);
    }

    // The Home: every sheet of the route, the invitation's included.
    const manifest = readFileSync(join(root, HOME_MANIFEST), "utf8");
    const homeFaces = [...new Set(manifest.match(/static\/[^"]+?\.css/g))]
      .map((path) => read(join(root, ".next", path)))
      .flatMap((sheet) => latinFacesOf(sheet.css, sheet.dir));
    const roses = readdirSync(join(root, ROSES_DIR)).filter((file) => file.endsWith(".webp"));
    const rose = Math.max(0, ...roses.map((file) => bytesOf(join(root, ROSES_DIR, file))));
    for (const theme of THEMES) {
      const picked = pickFiles(neededFaces(theme, names), homeFaces, bytesOf);
      const bytes = total(picked.files) + rose;
      rows.push(`${`home ${theme.id}`.padEnd(19)} fonts + rose ${kb(bytes).padStart(6)} KB`);
      failures.push(...picked.failures.map((failure) => `home, ${theme.id}: ${failure}`));
      if (bytes > MAX_HOME_BYTES)
        failures.push(`home, ${theme.id}: ${kb(bytes)} KB (max ${kb(MAX_HOME_BYTES)})`);
    }
    if (roses.length === 0) failures.push(`home: no rose in ${ROSES_DIR}`);
    const own = sizeOf(invite);
    rows.push(
      `${"invitation".padEnd(14)} ${own.files.length} files  ${kb(own.bytes).padStart(6)} KB`,
    );
    failures.push(...inviteFailures(invite, () => own.bytes));
    console.log(rows.join("\n"));
  }

  if (failures.length > 0) {
    console.error(`\nFont budget exceeded:\n- ${failures.join("\n- ")}`);
    process.exit(1);
  }
  console.log("Font budget OK.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
