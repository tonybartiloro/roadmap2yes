import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { palettesOf, STYLES, isStyleId, type StyleId } from "../../src/domain/invites";
import type { FlashReport } from "./meter";

/**
 * `npm run check:flashes [style…]`: at most 2.5 flashes a second in every palette, measured on the real frames.
 * It needs a real GPU, so it runs on the developer's machine, not in CI (there only the meter is tested).
 * Without arguments: every style. No network: fonts are the system's.
 */
const MAX = 2.5;
/** Rows of blocks for each screen: 4:5 (video, GIF, small phones) and a tall phone. */
const SCREENS = { "4:5": 30, tall: 52 } as const;

const root = fileURLToPath(new URL("../..", import.meta.url));
const asked = process.argv.slice(2);
const unknown = asked.filter((id) => !isStyleId(id));
if (unknown.length > 0) {
  console.error(`Unknown style: ${unknown.join(", ")}. Styles: ${Object.keys(STYLES).join(", ")}`);
  process.exit(1);
}
const styles = (asked.length > 0 ? asked : Object.keys(STYLES)) as StyleId[];

const cacheDir = mkdtempSync(join(tmpdir(), "invite-flashes-"));
const server = await createServer({
  root,
  configFile: false,
  envFile: false,
  publicDir: false,
  cacheDir,
  logLevel: "error",
  appType: "custom",
  resolve: { alias: { "@": join(root, "src") } },
  optimizeDeps: { include: ["three"], entries: ["scripts/invite-flashes/page.ts"] },
  server: { host: "127.0.0.1", port: 0, hmr: false },
});
server.middlewares.use((request, response, next) => {
  if (request.url !== "/") return next();
  response.setHeader("content-type", "text/html");
  response.end(
    '<!doctype html><script type="module" src="/scripts/invite-flashes/page.ts"></script>',
  );
});
let failed = false;
try {
  await server.listen();
  const browser = await chromium.launch({
    channel: "chromium",
    args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  });
  try {
    const page = await browser.newPage();
    await page.goto(server.resolvedUrls!.local[0]!);
    await page.waitForFunction(() => "measureInvite" in window);
    for (const style of styles)
      for (const { palette } of palettesOf(STYLES[style]))
        for (const [screen, rows] of Object.entries(SCREENS)) {
          const name = `${style} ${palette} ${screen}`.padEnd(19);
          try {
            const { perSecond, at } = await page.evaluate(
              ([s, p, r]) =>
                (
                  window as unknown as {
                    measureInvite(s: string, p: number, r: number): Promise<FlashReport>;
                  }
                ).measureInvite(s, p, r),
              [style, palette, rows] as const,
            );
            if (perSecond > MAX) failed = true;
            console.log(
              `${name} ${perSecond}/s ${perSecond > MAX ? `TOO MANY (max ${MAX})` : "ok"}  at ${at.join(" ")} s`,
            );
          } catch (error) {
            failed = true;
            console.log(`${name} ${String(error).split("\n")[0]}`);
          }
        }
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
  rmSync(cacheDir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
