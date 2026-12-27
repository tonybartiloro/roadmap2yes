import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { INVITE_MARKER, latinFacesOf } from "./check-font-budget";

/**
 * `npm run check:invite` (FEAT-2026-026 plan §3), after `npm run build`. Three questions, answered from
 * the build output of this Next.js (Turbopack) and without a browser. A fourth, since FEAT-2026-039: the
 * scripts of the first load of the guest's page are at most 206 KB gzip.
 *
 * 1. The lazy animation code of a guest (the chunks `import("…/scene/stage")` loads: three.js, the engine and the
 *    six scenes) is at most 180 KB gzip.
 * 2. None of that code, and no chunk with a mark of three.js, is in the first load of the guest pages and
 *    of the Invitati page (`.next/diagnostics/route-bundle-stats.json`).
 * 3. No page preloads a font of the invitation (`.next/server/next-font-manifest.json`; `preload: false`).
 *
 * What the browser really requests (the woff2 a page downloads) is not visible here: that is the e2e of QA.
 *
 * How the animation chunks are found: the chunk with `WebGLRenderer` is three.js; the chunk that loads it
 * names, in the same list, the engine chunk, which in turn names the scene chunks (`static/chunks/<name>.js`
 * literals). The loader chunks themselves stay in the first load on purpose (they are the small player). It starts
 * from the first load of the guest's page: from the couple's pages the same walk reaches also the sheets, the video
 * and the GIF, which no guest downloads (until FEAT-2026-039 they were counted, against a limit of 230 KB).
 * Every step fails loudly when it finds nothing, so the check cannot pass on an empty graph.
 */
export const MAX_GZIP_BYTES = 180 * 1024;
/** Scripts a guest's page loads at once: the sections of the wedding page must not grow it. */
export const MAX_FIRST_LOAD_BYTES = 206 * 1024;
/** Where the walk starts: the page with the animation that a guest opens. */
export const GUEST_ROUTE = "/rsvp/[token]";
export const GUARDED_ROUTES = [GUEST_ROUTE, "/invito/[token]", "/invitati"];
/** Strings that only the engine has (minified code keeps class and property names of three.js). */
export const ENGINE_MARKS = ["WebGLRenderer", "UnrealBloomPass"];

export interface Chunk {
  text: string;
  gzipBytes: () => number;
}
export interface BuildFacts {
  /** Chunk file name (without folder) to its content. */
  chunks: Map<string, Chunk>;
  stats: { route: string; firstLoadChunkPaths: string[] }[];
  /** Page key to the font files it preloads. */
  fontManifest: Record<string, string[]>;
  /** Basenames of the woff2 files of the invitation's fonts. */
  inviteFonts: string[];
}

const refsOf = (text: string, self: string): string[] => [
  ...new Set(
    [...text.matchAll(/static\/chunks\/([\w-]+\.js)/g)]
      .map((match) => match[1] as string)
      .filter((name) => name !== self),
  ),
];

/** The lazy animation chunks, or `null` with the reason when the graph is not what is expected. */
export function animationChunks(
  chunks: Map<string, Chunk>,
  /** Only from these loaders; absent = from every page. */
  from?: readonly string[],
): { names: Set<string> } | string {
  const three = [...chunks].filter(([, c]) => c.text.includes("WebGLRenderer")).map(([n]) => n);
  if (three.length === 0) return "no chunk with three.js (WebGLRenderer) in the build";
  const callers = [...chunks].filter(
    ([name, c]) =>
      (from?.includes(name) ?? true) && refsOf(c.text, name).some((ref) => three.includes(ref)),
  );
  if (callers.length === 0) return "no chunk loads the three.js chunk: the lazy import is gone";
  const callerNames = new Set(callers.map(([name]) => name));
  const names = new Set<string>(three);
  const queue = callers.flatMap(([name, c]) => refsOf(c.text, name));
  while (queue.length > 0) {
    const name = queue.pop() as string;
    if (names.has(name) || callerNames.has(name)) continue;
    names.add(name);
    const chunk = chunks.get(name);
    if (chunk) queue.push(...refsOf(chunk.text, name));
  }
  if (names.size < 3) return "the engine chunk was not found next to three.js";
  return { names };
}

const routeOfKey = (key: string) =>
  "/" +
  key
    .replace(/^\[project\]\/src\/app\//, "")
    .replace(/\([^)]*\)\//g, "")
    .replace(/\/?page$/, "");

export function failuresOf(facts: BuildFacts): { failures: string[]; report: string[] } {
  const failures: string[] = [];
  const report: string[] = [];
  const found = animationChunks(facts.chunks);
  if (typeof found === "string") return { failures: [found], report };
  const names = found.names;

  const guest = facts.stats.find((s) => s.route === GUEST_ROUTE);
  // without the page the loop below says so
  const theirs = guest
    ? animationChunks(
        facts.chunks,
        guest.firstLoadChunkPaths.map((path) => basename(path)),
      )
    : { names };
  if (typeof theirs === "string") return { failures: [`${GUEST_ROUTE}: ${theirs}`], report };
  const gzip = [...theirs.names].reduce(
    (sum, name) => sum + (facts.chunks.get(name)?.gzipBytes() ?? 0),
    0,
  );
  report.push(
    `animation: ${theirs.names.size} chunks, ${(gzip / 1024).toFixed(1)} KB gzip (max ${MAX_GZIP_BYTES / 1024})`,
  );
  if (gzip > MAX_GZIP_BYTES)
    failures.push(
      `animation code is ${(gzip / 1024).toFixed(1)} KB gzip (max ${MAX_GZIP_BYTES / 1024})`,
    );

  if (guest) {
    const bytes = guest.firstLoadChunkPaths.reduce(
      (sum, path) => sum + (facts.chunks.get(basename(path))?.gzipBytes() ?? 0),
      0,
    );
    const size = `${(bytes / 1024).toFixed(1)} KB gzip (max ${MAX_FIRST_LOAD_BYTES / 1024})`;
    report.push(`${GUEST_ROUTE}: first load ${size}`);
    if (bytes > MAX_FIRST_LOAD_BYTES) failures.push(`${GUEST_ROUTE}: first load is ${size}`);
  }

  for (const route of GUARDED_ROUTES) {
    const entry = facts.stats.find((s) => s.route === route);
    if (!entry) {
      failures.push(`${route}: not in route-bundle-stats.json`);
      continue;
    }
    const first = entry.firstLoadChunkPaths.map((path) => basename(path));
    for (const name of first) {
      const text = facts.chunks.get(name)?.text ?? "";
      if (names.has(name)) failures.push(`${route}: first load has animation chunk ${name}`);
      else if (ENGINE_MARKS.some((mark) => text.includes(mark)))
        failures.push(`${route}: first load has three.js code in ${name}`);
    }
    report.push(`${route}: ${first.length} first-load chunks, none of the animation`);
  }

  const guardedKeys = Object.keys(facts.fontManifest).filter((key) =>
    GUARDED_ROUTES.includes(routeOfKey(key)),
  );
  if (guardedKeys.length !== GUARDED_ROUTES.length)
    failures.push("next-font-manifest.json: a guarded page is missing");
  if (facts.inviteFonts.length === 0) failures.push("no font of the invitation found in the build");
  for (const key of Object.keys(facts.fontManifest)) {
    for (const file of facts.fontManifest[key] ?? []) {
      if (facts.inviteFonts.includes(basename(file)))
        failures.push(`${routeOfKey(key)}: preloads the invitation font ${basename(file)}`);
    }
  }
  return { failures, report };
}

function listFiles(dir: string, suffix: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return listFiles(path, suffix);
    return entry.name.endsWith(suffix) ? [path] : [];
  });
}

export function readBuild(root: string): BuildFacts {
  const chunkDir = join(root, ".next/static/chunks");
  const chunks = new Map<string, Chunk>();
  for (const path of listFiles(chunkDir, ".js")) {
    const text = readFileSync(path, "utf8");
    chunks.set(basename(path), { text, gzipBytes: () => gzipSync(text).length });
  }
  const inviteFonts = listFiles(chunkDir, ".css").flatMap((path) => {
    const css = readFileSync(path, "utf8");
    return css.includes(INVITE_MARKER)
      ? latinFacesOf(css, dirname(path)).map((f) => basename(f.file))
      : [];
  });
  const json = (file: string) => JSON.parse(readFileSync(join(root, file), "utf8")) as unknown;
  const manifest = json(".next/server/next-font-manifest.json") as {
    app: Record<string, string[]>;
  };
  return {
    chunks,
    stats: json(".next/diagnostics/route-bundle-stats.json") as BuildFacts["stats"],
    fontManifest: manifest.app,
    inviteFonts,
  };
}

function main(): void {
  const root = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), "..");
  if (!existsSync(join(root, ".next/diagnostics/route-bundle-stats.json"))) {
    if (process.env["CI"]) {
      console.error("no build found (.next/diagnostics): run `npm run build` first");
      process.exit(1);
    }
    console.log("Invitation budget skipped: run `npm run build` first.");
    return;
  }
  const { failures, report } = failuresOf(readBuild(root));
  console.log(report.join("\n"));
  if (failures.length > 0) {
    console.error(`\nInvitation budget exceeded:\n- ${failures.join("\n- ")}`);
    process.exit(1);
  }
  console.log("Invitation budget OK.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
