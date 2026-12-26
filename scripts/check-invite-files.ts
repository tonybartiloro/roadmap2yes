import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  chromium,
  webkit,
  type Browser,
  type BrowserType,
  type LaunchOptions,
  type Page,
} from "@playwright/test";
import { createServer } from "vite";
import { MUSIC, STYLES, type MusicId, type StyleId } from "../src/domain/invites";

/**
 * `npx tsx scripts/check-invite-files.ts [folder]`: the video of each of the 6 styles, made for real by the code of the
 * app in Google Chrome and in Playwright's WebKit (the engine of Safari, not Safari itself), then opened again and
 * checked: weight, length, size, H.264, the sound (a track that begins with the opening, or none), index first, and an end that stands still for 2 s on the invitation as
 * the scene draws it. Then its GIF for the email, read again by Chrome: weight, size, frames, length, played once, the
 * end as the scene draws it, at most 2.5 flashes a second. Fake names (the sample content).
 * It needs a real GPU and an H.264 encoder, so it runs on the developer's Mac, not in CI: the Chromium of the tests has
 * no H.264. No network: the fonts are the system's. The files and their last pictures stay in the folder (default: a new
 * temporary one), for a person to look at. Exit code 1 if anything is wrong.
 */
const MAX_BYTES = 15_000_000;
const MAX_GIF_BYTES = 4_000_000;
const MAX_FLASHES = 2.5;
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
  /** What is heard: seconds of sound, when it begins, how loud at most and in the last tenth. Null = no track. */
  sound: { seconds: number; from: number; peak: number; end: number } | null;
  file: string;
  picture: string;
};

/** From the browser that makes it. */
type GifFile = { type: string; name: string; took: number; file: string };
/** From Chrome, that reads it. */
type GifReport = {
  frames: number;
  expected: number;
  /** Seconds it should last. */
  lasts: number;
  seconds: number;
  /** Repetitions after the first time. */
  repeat: number;
  /** Differences: the end against the scene drawn at that moment, the start against the end. */
  drawn: number;
  moved: number;
  flashes: number;
  /** The first and the last frame, side by side. */
  picture: string;
};

/** Runs in the browser. */
const PAGE = `
import { STYLES, sampleContent } from "/src/domain/invites/index.ts";
import { createStage } from "/src/features/invites/scene/stage.ts";
import { loadMusic } from "/src/features/invites/files/music.ts";
import { videoFormat } from "/src/features/invites/files/encoder.ts";
import { frameCount, makeVideo } from "/src/features/invites/files/video.ts";
import { GIF_BANDS, GIF_FRAME_MS, GIF_FRAMES, GIF_HEIGHT, GIF_WIDTH, gifMoment, makeGif } from "/src/features/invites/files/gif.ts";
import { COLUMNS, measureFlashes } from "/scripts/invite-flashes/meter.ts";
const W = 1080, H = 1350;
const fonts = { garamond: "serif", italiana: "serif" };
const pen = (width = W, height = H) => {
  const c = document.createElement("canvas");
  c.width = width; c.height = height;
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
const heard = async (file) => {
  const audio = await new OfflineAudioContext(2, 44100, 44100).decodeAudioData(await file.arrayBuffer());
  const data = audio.getChannelData(0), rate = audio.sampleRate;
  const peak = (from) => { let top = 0; for (let i = Math.max(0, from); i < data.length; i++) top = Math.max(top, Math.abs(data[i])); return top; };
  return { seconds: audio.duration, from: data.findIndex((v) => Math.abs(v) > 0.003) / rate, peak: peak(0), end: peak(data.length - Math.round(rate / 10)) };
};
window.checkVideo = async (style, track) => {
  const content = sampleContent(STYLES[style].event, { style, palette: 1 });
  const format = await videoFormat();
  if (!format) throw new Error("this browser makes no video");
  const began = performance.now();
  const signal = new AbortController().signal;
  const music = track ? await loadMusic(track, signal) : null;
  const file = await makeVideo(content, { format, fonts, music, signal });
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
    sound: track ? await heard(file) : null,
    file: await base64(file),
    picture: await base64(await new Promise((ok) => last.canvas.toBlob(ok, "image/png"))),
  };
};
window.checkGif = async (style) => {
  const began = performance.now();
  const content = sampleContent(STYLES[style].event, { style, palette: 1 });
  const file = await makeGif(content, { fonts, signal: new AbortController().signal });
  const took = Math.round(performance.now() - began);
  const image = new Image();
  image.src = URL.createObjectURL(file);
  await image.decode();
  URL.revokeObjectURL(image.src);
  return { type: file.type, name: file.name, took, file: await base64(file) };
};
const light = (v) => (v <= 10.31 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
window.readGif = async (style, file) => {
  const w = GIF_WIDTH, h = GIF_HEIGHT, mw = 360, mh = 450, block = mw / COLUMNS;
  const decoder = new ImageDecoder({ data: Uint8Array.from(atob(file), (c) => c.charCodeAt(0)), type: "image/gif" });
  await Promise.all([decoder.completed, decoder.tracks.ready]);
  const { frameCount: frames, repetitionCount: repeat } = decoder.tracks.selectedTrack;
  const g = pen(w, h), both = pen(w * 2, h), meter = pen(mw, mh), lights = [];
  let start, end, seconds = 0;
  for (let frameIndex = 0; frameIndex < frames; frameIndex++) {
    const { image } = await decoder.decode({ frameIndex });
    seconds += image.duration / 1e6;
    g.drawImage(image, 0, 0);
    image.close();
    end = g.getImageData(0, 0, w, h).data;
    start ??= end;
    if (frameIndex === 0) both.drawImage(g.canvas, 0, 0);
    meter.drawImage(g.canvas, 0, 0, mw, mh);
    const seen = meter.getImageData(0, 0, mw, mh).data;
    const blocks = new Float32Array(COLUMNS * (mh / block));
    for (let p = 0; p < mw * mh; p++)
      blocks[Math.floor(p / mw / block) * COLUMNS + Math.floor((p % mw) / block)] +=
        (0.2126 * light(seen[p * 4]) + 0.7152 * light(seen[p * 4 + 1]) + 0.0722 * light(seen[p * 4 + 2])) / block ** 2;
    lights.push(blocks);
  }
  decoder.close();
  both.drawImage(g.canvas, w, 0);

  const canvas = document.createElement("canvas");
  const stage = createStage(canvas, { fonts, quality: { density: 1, bloom: true }, size: { width: W, height: H } });
  await stage.load(sampleContent(STYLES[style].event, { style, palette: 1 }));
  const t = gifMoment(GIF_FRAMES - 1);
  stage.draw(t, t + 3);
  const rest = pen(w, h);
  rest.imageSmoothingQuality = "high";
  rest.drawImage(canvas, 0, 0, w, h);
  stage.dispose();
  return {
    frames, expected: GIF_FRAMES - 1 + GIF_BANDS, lasts: ((GIF_FRAMES - 1) * GIF_FRAME_MS + GIF_BANDS * 20) / 1000, seconds, repeat, flashes: measureFlashes(lights, 1000 / GIF_FRAME_MS).perSecond,
    drawn: difference(end, rest.getImageData(0, 0, w, h).data), moved: difference(start, end),
    picture: await base64(await new Promise((ok) => both.canvas.toBlob(ok, "image/png"))),
  };
};
`;

/** What is wrong with a file; empty = good. */
function problems(r: Report, data: Buffer, track: MusicId | null): string[] {
  const at = (word: string) => data.indexOf(word, 0, "latin1");
  // avcC: version, profile, compatibility, level; then the bytes of the first picture's header
  const profile = data.subarray(at("avcC") + 5, at("avcC") + 8).toString("hex");
  return [
    r.bytes > MAX_BYTES && "too heavy",
    (r.type !== "video/mp4" || r.name !== "invito.mp4") && `not invito.mp4 (${r.name}, ${r.type})`,
    (r.width !== 1080 || r.height !== 1350) && `size ${r.width}x${r.height}`,
    Math.abs(r.seconds - r.expected) > 0.1 && `length ${r.seconds} s, expected ${r.expected}`,
    (at("avc1") < 0 || at("avcC") < 0) && "not H.264",
    !profile.startsWith(r.codec.slice(5, 7)) && `profile ${profile}, asked ${r.codec}`,
    at("soun") >= 0 !== (track !== null) && (track ? "no sound" : "it has sound"),
    ...(r.sound
      ? [
          Math.abs(r.sound.seconds - r.seconds) > 0.6 && `sound of ${r.sound.seconds} s`,
          (r.sound.from < 0.7 || r.sound.from > 1.1) && `the music begins at ${r.sound.from} s`,
          r.sound.peak < 0.1 && "nothing is heard",
          r.sound.end > 0.05 && `the music is cut (${r.sound.end})`,
        ]
      : []),
    !(at("ftyp") === 4 && at("moov") > 0 && at("moov") < at("mdat")) && "the index is not first",
    r.still > STILL && `the end moves (${r.still})`,
    r.drawn > SAME && `the end is not the invitation (${r.drawn})`,
    r.moved < MOVED && `nothing happens (${r.moved})`,
  ].filter((p): p is string => typeof p === "string");
}

function gifProblems(f: GifFile, r: GifReport, data: Buffer): string[] {
  return [
    data.length > MAX_GIF_BYTES && "too heavy",
    (f.type !== "image/gif" || f.name !== "invito.gif") && `not invito.gif (${f.name}, ${f.type})`,
    data.toString("latin1", 0, 6) !== "GIF89a" && "not GIF89a",
    (data.readUInt16LE(6) !== 600 || data.readUInt16LE(8) !== 750) && "not 600x750",
    data.at(-1) !== 0x3b && "no terminator",
    (r.repeat !== 0 || data.includes("NETSCAPE")) && "it plays again",
    r.frames !== r.expected && `${r.frames} frames, expected ${r.expected}`,
    Math.abs(r.seconds - r.lasts) > 0.1 && `length ${r.seconds} s`,
    r.drawn > SAME && `the end is not the invitation (${r.drawn})`,
    r.moved < MOVED && `nothing happens (${r.moved})`,
    r.flashes > MAX_FLASHES && `${r.flashes} flashes a second`,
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
  publicDir: join(root, "public"),
  cacheDir,
  logLevel: "error",
  appType: "custom",
  resolve: { alias: { "@": join(root, "src") } },
  optimizeDeps: { include: ["three", "mp4-muxer", "gifenc"], entries: [] },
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

const open = async (browser: Browser): Promise<Page> => {
  const page = await browser.newPage();
  page.on("pageerror", (error) => console.error(String(error)));
  await page.goto(server.resolvedUrls!.local[0]!);
  await page.waitForFunction(() => "readGif" in window);
  return page;
};
const { type: readerType, launch: readerLaunch } = ENGINES.chrome!;
let reader: Browser | undefined;
let failed = false;
try {
  await server.listen();
  // Safari's engine has no way to take a GIF apart, so Chrome reads all of them
  reader = await readerType.launch(readerLaunch);
  const reading = await open(reader);
  for (const [engine, { type, launch }] of Object.entries(ENGINES)) {
    const browser = await type.launch(launch);
    try {
      console.log(`${engine} ${browser.version()}`);
      const page = await open(browser);
      for (const [i, style] of (Object.keys(STYLES) as StyleId[]).entries()) {
        // each engine makes some without music, not the same ones: every track is heard at least once
        const track =
          (i + (engine === "chrome" ? 0 : 1)) % 4 === 3 ? null : MUSIC[i % MUSIC.length]!.id;
        try {
          const r = await page.evaluate(
            ([s, m]) =>
              (
                window as unknown as { checkVideo(s: string, m: string | null): Promise<Report> }
              ).checkVideo(s, m),
            [style, track] as const,
          );
          const data = Buffer.from(r.file, "base64");
          writeFileSync(join(out, `${engine}-${style}.mp4`), data);
          writeFileSync(join(out, `${engine}-${style}.png`), Buffer.from(r.picture, "base64"));
          const wrong = problems(r, data, track);
          if (wrong.length > 0) failed = true;
          console.log(
            `  ${style.padEnd(10)} ${(r.bytes / 1e6).toFixed(2)} MB  ${r.seconds.toFixed(2)} s  ${r.codec}  made in ${(r.took / 1000).toFixed(1)} s  still ${r.still}  end ${r.drawn}  moved ${r.moved}  ${r.sound ? `${track} from ${r.sound.from.toFixed(2)} to ${r.sound.seconds.toFixed(2)} s, peak ${r.sound.peak.toFixed(2)}, end ${r.sound.end.toFixed(3)}` : "silent"}  ${wrong.length > 0 ? `WRONG: ${wrong.join(", ")}` : "ok"}`,
          );
        } catch (error) {
          failed = true;
          console.log(`  ${style.padEnd(10)} WRONG: ${String(error).split("\n")[0]}`);
        }
        try {
          const f = await page.evaluate(
            (s) => (window as unknown as { checkGif(s: string): Promise<GifFile> }).checkGif(s),
            style,
          );
          const data = Buffer.from(f.file, "base64");
          writeFileSync(join(out, `${engine}-${style}.gif`), data);
          const r = await reading.evaluate(
            ([s, file]) =>
              (
                window as unknown as { readGif(s: string, file: string): Promise<GifReport> }
              ).readGif(s, file),
            [style, f.file] as const,
          );
          writeFileSync(join(out, `${engine}-${style}-gif.png`), Buffer.from(r.picture, "base64"));
          const wrong = gifProblems(f, r, data);
          if (wrong.length > 0) failed = true;
          console.log(
            `  ${"  GIF".padEnd(10)} ${(data.length / 1e6).toFixed(2)} MB  ${r.seconds.toFixed(2)} s  ${r.frames} frames  made in ${(f.took / 1000).toFixed(1)} s  end ${r.drawn}  moved ${r.moved}  flashes ${r.flashes}/s  ${wrong.length > 0 ? `WRONG: ${wrong.join(", ")}` : "ok"}`,
          );
        } catch (error) {
          failed = true;
          console.log(`  ${"  GIF".padEnd(10)} WRONG: ${String(error).split("\n")[0]}`);
        }
      }
    } finally {
      await browser.close();
    }
  }
  console.log(`Files and last pictures in ${out}`);
} finally {
  await reader?.close();
  await server.close();
  rmSync(cacheDir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
