import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

/**
 * `npm run check:app`, after `npm run build`: the scripts of the first load of the main pages of the signed-in
 * app stay under a budget (gzip), read from `.next/diagnostics/route-bundle-stats.json` of this Next.js.
 *
 * Over budget usually means that a sheet, a dialog or a whole library came back into the first load: sheets and
 * views that are not on screen come on demand (`src/components/deferred.tsx`), and client components import no
 * `zod` (keep what they need in a file without it). The editors of the wedding page and of the programme
 * (`/invitati/pagina`, `/invitati/programma`, `/anteprima/pagina`) still check with the server's zod schemas in
 * the browser: they are not guarded here.
 */
export const BUDGETS_KB: Record<string, number> = {
  "/": 220,
  "/invitati": 300,
  "/scelte": 290,
  "/budget": 280,
  "/percorso": 262,
  "/regali": 256,
};

export interface RouteStats {
  route: string;
  firstLoadChunkPaths: string[];
}

export function failuresOf(
  stats: RouteStats[],
  gzipBytesOf: (path: string) => number,
): { failures: string[]; report: string[] } {
  const failures: string[] = [];
  const report: string[] = [];
  for (const [route, max] of Object.entries(BUDGETS_KB)) {
    const entry = stats.find((s) => s.route === route);
    if (!entry || entry.firstLoadChunkPaths.length === 0) {
      failures.push(`${route}: not in route-bundle-stats.json`);
      continue;
    }
    const kb = entry.firstLoadChunkPaths.reduce((sum, path) => sum + gzipBytesOf(path), 0) / 1024;
    const line = `${route}: first load ${kb.toFixed(1)} KB gzip (max ${max})`;
    report.push(line);
    if (kb > max) failures.push(line);
  }
  return { failures, report };
}

function main(): void {
  const root = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), "..");
  const file = join(root, ".next/diagnostics/route-bundle-stats.json");
  if (!existsSync(file)) {
    if (process.env["CI"]) {
      console.error("no build found (.next/diagnostics): run `npm run build` first");
      process.exit(1);
    }
    console.log("App budget skipped: run `npm run build` first.");
    return;
  }
  const stats = JSON.parse(readFileSync(file, "utf8")) as RouteStats[];
  const { failures, report } = failuresOf(
    stats,
    (path) => gzipSync(readFileSync(join(root, path))).length,
  );
  console.log(report.join("\n"));
  if (failures.length > 0) {
    console.error(`\nApp budget exceeded:\n- ${failures.join("\n- ")}`);
    process.exit(1);
  }
  console.log("App budget OK.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
