import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, webkit, type BrowserType, type LaunchOptions } from "@playwright/test";
import { createServer } from "vite";
import { STYLES, type StyleId } from "../src/domain/invites";

/**
 * `npx tsx scripts/check-invite-files.ts [folder]`: the video of each of the 6 styles, made for real by the code of the
 * app in Google Chrome and in Playwright's WebKit (the engine of Safari, not Safari itself), then opened again and
 * checked: weight, length, size, H.264, no sound, index first, and an end that stands still for 2 s on the invitation as
 * the scene draws it. Fake names (the sample content).
 * It needs a real GPU and an H.264 encoder, so it runs on the developer's Mac, not in CI: the Chromium of the tests has
 * no H.264. No network: the fonts are the system's. The files and their last pictures stay in the folder (default: a new
 * temporary one), for a person to look at. Exit code 1 if anything is wrong.
 */
const MAX_BYTES = 8_000_000;
/** Mean difference of a colour channel, 0-255. */
const STILL = 1.5;
const SAME = 6;
const MOVED = 8;

const ENGINES: Record<string, { type: BrowserType; launch: LaunchOptions }> = {
  chrome: {
    type: chromium,
    launch: {
      channel: "chrome",
      args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
    },
  },
  webkit: { type: webkit, launch: {} },
};

type Report = {
  codec: string;
  bytes: number;
  type: string;
  name: string;
  /** Seconds: expected from the scene, and as the player reads them. */
  expected: number;
  seconds: number;
  width: number;
  height: number;
  /** Milliseconds to make it. */
  took: number;
  /** Differences: the last 1.9 s, the end against the scene drawn at rest, the start against the end. */
  still: number;
  drawn: number;
  moved: number;
  file: string;
  picture: string;
};

/** Runs in the browser. */
const PAGE = `
import { STYLES, sampleContent } from "/src/domain/invites/index.ts";
import { createStage } from "/src/features/invites/scene/stage.ts";
import { videoFormat } from "/src/features/invites/files/encoder.ts";
import { frameCount, makeVideo } from "/src/features/invites/files/video.ts";
const W = 720, H = 900;
const fonts = { garamond: "serif", italiana: "serif" };
const pen = () => {
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  return c.getContext("2d", { willReadFrequently: true });
};
const base64 = (blob) => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(",")[1]);
  r.onerror = () => no(r.error);
  r.readAsDataURL(blob);
});
const difference = (a, b) => {
  let sum = 0;
  for (let i = 0; i < a.length; i += 4)
    sum += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
  return Math.round((sum / (a.length / 4) / 3) * 100) / 100;
};
const event = (el, name) => new Promise((ok, no) => {
  el.addEventListener(name, ok, { once: true });
  el.addEventListener("error", () => no(new Error("player: " + (el.error?.message || el.error?.code))), { once: true });
});
window.checkVideo = async (style) => {
  const content = sampleContent(STYLES[style].event, { style, palette: 1 });
  const format = await videoFormat();
  if (!format) throw new Error("this browser makes no video");
  const began = performance.now();
  const file = await makeVideo(content, { format, fonts, signal: new AbortController().signal });
  const took = Math.round(performance.now() - began);

  // the same invitation at rest, drawn by the scene: what the end must look like
  const canvas = document.createElement("canvas");
  const stage = createStage(canvas, { fonts, quality: { density: 1, bloom: true }, size: { width: W, height: H } });
  const info = await stage.load(content);
  stage.draw(info.length - 0.5, info.length + 2.5);
  const rest = pen();
  rest.drawImage(canvas, 0, 0, W, H);
  const drawn = rest.getImageData(0, 0, W, H).data;
  stage.dispose();

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  document.body.append(video);
  const loaded = event(video, "loadeddata");
  video.src = URL.createObjectURL(file);
  await loaded;
  const at = async (time) => {
    const there = event(video, "seeked");
    video.currentTime = time;
    await there;
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    const g = pen();
    g.drawImage(video, 0, 0, W, H);
    return g;
  };
  const pixels = (g) => g.getImageData(0, 0, W, H).data;
  const seconds = video.duration;
  const start = pixels(await at(0.1));
  const before = pixels(await at(seconds - 1.9));
  const last = await at(seconds - 0.05);
  const end = pixels(last);
  return {
    codec: format.codec, bytes: file.size, type: file.type, name: file.name,
    expected: frameCount(info.length) / 30, seconds, width: video.videoWidth, height: video.videoHeight, took,
    still: difference(before, end), drawn: difference(end, drawn), moved: difference(start, end),
    file: await base64(file),
    picture: await base64(await new Promise((ok) => last.canvas.toBlob(ok, "image/png"))),
  };
};
`;

/** What is wrong with a file; empty = good. */
function problems(r: Report, data: Buffer): string[] {
  const at = (word: string) => data.indexOf(word, 0, "latin1");
  // avcC: version, profile, compatibility, level; then the bytes of the first picture's header
  const profile = data.subarray(at("avcC") + 5, at("avcC") + 8).toString("hex");
  return [
    r.bytes > MAX_BYTES && "too heavy",
    (r.type !== "video/mp4" || r.name !== "invito.mp4") && `not invito.mp4 (${r.name}, ${r.type})`,
    (r.width !== 720 || r.height !== 900) && `size ${r.width}x${r.height}`,
    Math.abs(r.seconds - r.expected) > 0.1 && `length ${r.seconds} s, expected ${r.expected}`,
    (at("avc1") < 0 || at("avcC") < 0) && "not H.264",
    !profile.startsWith(r.codec.slice(5, 7)) && `profile ${profile}, asked ${r.codec}`,
    at("soun") >= 0 && "it has sound",
    !(at("ftyp") === 4 && at("moov") > 0 && at("moov") < at("mdat")) && "the index is not first",
    r.still > STILL && `the end moves (${r.still})`,
    r.drawn > SAME && `the end is not the invitation (${r.drawn})`,
    r.moved < MOVED && `nothing happens (${r.moved})`,
  ].filter((p): p is string => typeof p === "string");
}

const root = fileURLToPath(new URL("..", import.meta.url));
const out = resolve(process.argv[2] ?? mkdtempSync(join(tmpdir(), "invite-files-")));
mkdirSync(out, { recursive: true });
const cacheDir = mkdtempSync(join(tmpdir(), "invite-files-cache-"));
const server = await createServer({
  root,
  configFile: false,
  envFile: false,
  publicDir: false,
  cacheDir,
  logLevel: "error",
  appType: "custom",
  resolve: { alias: { "@": join(root, "src") } },
  optimizeDeps: { include: ["three", "mp4-muxer"], entries: [] },
  server: { host: "127.0.0.1", port: 0, hmr: false },
  plugins: [
    {
      name: "invite-files-page",
      resolveId: (id) => (id === "/invite-files-page.js" ? "\0invite-files-page" : null),
      load: (id) => (id === "\0invite-files-page" ? PAGE : null),
    },
  ],
});
server.middlewares.use((request, response, next) => {
  if (request.url !== "/") return next();
  response.setHeader("content-type", "text/html");
  response.end('<!doctype html><script type="module" src="/invite-files-page.js"></script>');
});

let failed = false;
try {
  await server.listen();
  for (const [engine, { type, launch }] of Object.entries(ENGINES)) {
    const browser = await type.launch(launch);
    try {
      console.log(`${engine} ${browser.version()}`);
      const page = await browser.newPage();
      page.on("pageerror", (error) => console.error(String(error)));
      await page.goto(server.resolvedUrls!.local[0]!);
      await page.waitForFunction(() => "checkVideo" in window);
      for (const style of Object.keys(STYLES) as StyleId[]) {
        try {
          const r = await page.evaluate(
            (s) => (window as unknown as { checkVideo(s: string): Promise<Report> }).checkVideo(s),
            style,
          );
          const data = Buffer.from(r.file, "base64");
          writeFileSync(join(out, `${engine}-${style}.mp4`), data);
          writeFileSync(join(out, `${engine}-${style}.png`), Buffer.from(r.picture, "base64"));
          const wrong = problems(r, data);
          if (wrong.length > 0) failed = true;
          console.log(
            `  ${style.padEnd(10)} ${(r.bytes / 1e6).toFixed(2)} MB  ${r.seconds.toFixed(2)} s  ${r.codec}  made in ${(r.took / 1000).toFixed(1)} s  still ${r.still}  end ${r.drawn}  moved ${r.moved}  ${wrong.length > 0 ? `WRONG: ${wrong.join(", ")}` : "ok"}`,
          );
        } catch (error) {
          failed = true;
          console.log(`  ${style.padEnd(10)} WRONG: ${String(error).split("\n")[0]}`);
        }
      }
    } finally {
      await browser.close();
    }
  }
  console.log(`Files and last pictures in ${out}`);
} finally {
  await server.close();
  rmSync(cacheDir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
