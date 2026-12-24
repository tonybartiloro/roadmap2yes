import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { THEMES } from "../src/themes/catalog";

/**
 * `npm run gen:roses [folder]`: the 8 pictures of the Home hero (four themes, light and dark), made
 * from the last frame of the "Fioritura" invitation scene without texts and flying petals, on the
 * theme's `paper`. The dark one is a second render on dark paper, not a veil. Run once on the
 * developer's machine (it needs a real GPU) and commit the files; no page of the app uses WebGL.
 * No network.
 */
const PALETTE: Record<string, number> = {
  giardino: 1, // Pesca
  velluto: 2, // Rosso
  mediterraneo: 3, // Bianco e verde
  provenza: 4, // Glicine
};
/** The scene is framed 4:5; the picture is its upper part. */
const FRAME = { width: 900, height: 1125 };
const PICTURE = { width: 900, height: 664 };
const QUALITY = 0.72;
const MAX_BYTES = 30 * 1024;

const root = fileURLToPath(new URL("..", import.meta.url));
const folder = process.argv[2] ?? join(root, "src/features/home/roses");

/** Runs in the browser. */
const PAGE = `
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { sampleContent } from "/src/domain/invites/index.ts";
import { studio } from "/src/features/invites/scene/kit.ts";
import { roses } from "/src/features/invites/scene/roses.ts";
import { createPen, inviteLines } from "/src/features/invites/scene/text.ts";

window.drawRoses = (palette, paper, frame, picture, quality) => {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = roses.exposure;
  renderer.setPixelRatio(2);
  renderer.setSize(frame.width, frame.height, false);
  const camera = new THREE.PerspectiveCamera(34, frame.width / frame.height, 0.1, 80);
  const scene = new THREE.Scene();
  const content = sampleContent("wedding", { style: "fioritura", palette });
  const update = roses.build({
    scene,
    content,
    lines: inviteLines(content),
    pen: createPen({ garamond: "serif", italiana: "serif" }),
    own: (resource) => resource,
    studio: (panels, ambient) => studio(renderer, panels, ambient).texture,
  });
  const composer = new EffectComposer(
    renderer,
    new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 4 }),
  );
  composer.setPixelRatio(2);
  composer.setSize(frame.width, frame.height);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), ...roses.bloom));
  composer.addPass(new OutputPass());
  update(roses.poster, roses.poster, camera);
  // Only the flowers, the leaves and the sheet of paper stay: no texts, tag, heart or petals in the air.
  scene.background = new THREE.Color(paper);
  scene.traverse((object) => {
    if (object.isInstancedMesh) object.visible = object.count > 5;
    else if (object.isMesh) {
      const sheet = object.geometry.parameters?.width === 18;
      object.visible = sheet;
      if (sheet) object.material.color.set(paper);
    }
  });
  composer.render();
  const out = document.createElement("canvas");
  out.width = picture.width;
  out.height = picture.height;
  out.getContext("2d").drawImage(renderer.domElement, 0, 0, picture.width * 2, picture.height * 2, 0, 0, picture.width, picture.height);
  const url = out.toDataURL("image/webp", quality);
  renderer.dispose();
  renderer.forceContextLoss();
  return url;
};
`;

const cacheDir = mkdtempSync(join(tmpdir(), "roses-"));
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
      name: "roses-page",
      resolveId: (id) => (id === "/roses-page.js" ? "\0roses-page" : null),
      load: (id) => (id === "\0roses-page" ? PAGE : null),
    },
  ],
});
server.middlewares.use((request, response, next) => {
  if (request.url !== "/") return next();
  response.setHeader("content-type", "text/html");
  response.end('<!doctype html><script type="module" src="/roses-page.js"></script>');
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
    await page.waitForFunction(() => "drawRoses" in window);
    mkdirSync(folder, { recursive: true });
    for (const theme of THEMES) {
      for (const mode of ["light", "dark"] as const) {
        const url = await page.evaluate(
          ([palette, paper, frame, picture, quality]) =>
            (window as unknown as { drawRoses(...args: unknown[]): string }).drawRoses(
              palette,
              paper,
              frame,
              picture,
              quality,
            ),
          [PALETTE[theme.id]!, theme[mode].paper, FRAME, PICTURE, QUALITY] as const,
        );
        const bytes = Buffer.from(url.split(",")[1]!, "base64");
        const name = `${theme.id}-${mode}.webp`;
        if (bytes.length > MAX_BYTES) throw new Error(`${name}: ${bytes.length} bytes`);
        writeFileSync(join(folder, name), bytes);
        console.log(`${name}: ${bytes.length} bytes`);
      }
    }
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
  rmSync(cacheDir, { recursive: true, force: true });
}
