import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { PALETTE_NUMBERS, STYLES, allCombinations } from "../src/domain/invites";

/**
 * `npm run invite:sheet [file.png]`: the last frame of the 29 invitations (6 styles, 4 or 5 palettes) on one
 * image, for a person to look at (the designer judges the 3D, plan §3). One row per style, one column per
 * palette, fake names (the sample content). It needs a real GPU, so it runs on the developer's machine, not
 * in CI. No network: the fonts are the system's, not the invitation's.
 * Default file: `invite-sheet.png` in the temporary folder of the system.
 */
const CELL = { width: 360, height: 450 };
const LABEL = 22;

const root = fileURLToPath(new URL("..", import.meta.url));
const out = resolve(process.argv[2] ?? join(tmpdir(), "invite-sheet.png"));
const styles = Object.keys(STYLES);

/** Runs in the browser: draws each invitation at its last second and paints it in the sheet. */
const PAGE = `
import { STYLES, sampleContent } from "/src/domain/invites/index.ts";
import { createStage } from "/src/features/invites/scene/stage.ts";
window.drawSheet = async (styles, palettes, cell, label) => {
  const sheet = document.createElement("canvas");
  sheet.width = cell.width * palettes.length;
  sheet.height = (cell.height + label) * styles.length;
  const g = sheet.getContext("2d");
  g.fillStyle = "#222";
  g.fillRect(0, 0, sheet.width, sheet.height);
  g.font = "14px sans-serif";
  g.textBaseline = "middle";
  for (const [row, style] of styles.entries()) {
    for (const [column, palette] of palettes.entries()) {
      if (!STYLES[style].palettes[palette - 1]) continue;
      const x = column * cell.width;
      const y = row * (cell.height + label);
      g.fillStyle = "#fff";
      g.fillText(style + " " + palette, x + 6, y + label / 2);
      const canvas = document.createElement("canvas");
      const stage = createStage(canvas, {
        fonts: { garamond: "serif", italiana: "serif" },
        quality: { density: 2, bloom: true },
        size: { width: cell.width * 2, height: cell.height * 2 },
      });
      try {
        const info = await stage.load(sampleContent(STYLES[style].event, { style, palette }));
        stage.draw(info.length + 2, info.length + 5);
        g.drawImage(canvas, x, y + label, cell.width, cell.height);
      } finally {
        stage.dispose();
      }
    }
  }
  return sheet.toDataURL("image/png");
};
`;

const cacheDir = mkdtempSync(join(tmpdir(), "invite-sheet-"));
const server = await createServer({
  root,
  configFile: false,
  envFile: false,
  publicDir: false,
  cacheDir,
  logLevel: "error",
  appType: "custom",
  resolve: { alias: { "@": join(root, "src") } },
  optimizeDeps: { include: ["three"], entries: [] },
  server: { host: "127.0.0.1", port: 0, hmr: false },
  plugins: [
    {
      name: "invite-sheet-page",
      resolveId: (id) => (id === "/invite-sheet-page.js" ? "\0invite-sheet-page" : null),
      load: (id) => (id === "\0invite-sheet-page" ? PAGE : null),
    },
  ],
});
server.middlewares.use((request, response, next) => {
  if (request.url !== "/") return next();
  response.setHeader("content-type", "text/html");
  response.end('<!doctype html><script type="module" src="/invite-sheet-page.js"></script>');
});
try {
  await server.listen();
  const browser = await chromium.launch({
    channel: "chromium",
    args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  });
  try {
    const page = await browser.newPage();
    page.on("pageerror", (error) => console.error(String(error)));
    await page.goto(server.resolvedUrls!.local[0]!);
    await page.waitForFunction(() => "drawSheet" in window);
    const url = await page.evaluate(
      ([s, p, c, l]) =>
        (
          window as unknown as {
            drawSheet(...args: unknown[]): Promise<string>;
          }
        ).drawSheet(s, p, c, l),
      [styles, [...PALETTE_NUMBERS], CELL, LABEL] as const,
    );
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, Buffer.from(url.split(",")[1]!, "base64"));
    console.log(`${allCombinations().length} frames in ${out}`);
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
  rmSync(cacheDir, { recursive: true, force: true });
}
