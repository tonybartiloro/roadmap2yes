import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { THEMES } from "../src/themes/catalog";
import {
  APPLE_SIZE,
  ICO_SIZES,
  LOGO_PNG,
  PWA_ICONS,
  TILE_SCALE,
  buildIco,
  iconSvg,
  logoFileName,
  logoSvg,
  tileSvg,
} from "./icons";

/**
 * `npm run gen:icons`: renders the brand icons once with Chromium; the outputs are committed.
 * Rerun only when the logo geometry or the theme colours change.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = (...p: string[]) => join(root, ...p);

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  async function png(svg: string, width: number, height: number, transparent: boolean) {
    await page.setViewportSize({ width, height });
    await page.setContent(
      `<style>html,body{margin:0;background:transparent}svg{display:block;width:${width}px;height:${height}px}</style>${svg}`,
    );
    return page.screenshot({ type: "png", omitBackground: transparent });
  }

  mkdirSync(out("public/icons"), { recursive: true });
  mkdirSync(out("public/brand"), { recursive: true });

  writeFileSync(out("src/app/icon.svg"), iconSvg());
  const ico = [];
  for (const size of ICO_SIZES) {
    ico.push({ size, png: await png(tileSvg(size, TILE_SCALE), size, size, false) });
  }
  writeFileSync(out("src/app/favicon.ico"), buildIco(ico));
  writeFileSync(
    out("src/app/apple-icon.png"),
    await png(tileSvg(APPLE_SIZE, TILE_SCALE), APPLE_SIZE, APPLE_SIZE, false),
  );
  for (const { file, size, scale } of PWA_ICONS) {
    writeFileSync(out("public/icons", file), await png(tileSvg(size, scale), size, size, false));
  }
  for (const theme of THEMES) {
    // The logo is wider than tall: it fills the width, centred vertically in the 280x66 box.
    const svg = logoSvg(theme.light.primary).replace(
      "<svg ",
      `<svg preserveAspectRatio="xMidYMid meet" `,
    );
    writeFileSync(
      out("public/brand", logoFileName(theme.id)),
      await png(svg, LOGO_PNG.width, LOGO_PNG.height, true),
    );
  }
  console.log(`Wrote icons and ${THEMES.length} email logos.`);
} finally {
  await browser.close();
}
