import { STYLES, sampleContent, type PaletteNumber, type StyleId } from "@/domain/invites";
import { createStage } from "@/features/invites/scene/stage";
import { COLUMNS, measureFlashes, type FlashReport } from "./meter";

/** Runs in the browser opened by `run.ts`: draws the whole animation at 60 frames a second and measures it. */

const FPS = 60;
const BLOCK = 10;
const LEAD = 1;

const LINEAR = Float32Array.from({ length: 256 }, (_, v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

async function measure(style: StyleId, palette: PaletteNumber, rows: number): Promise<FlashReport> {
  const canvas = document.createElement("canvas");
  const stage = createStage(canvas, {
    fonts: { garamond: "serif", italiana: "serif" },
    quality: { density: 1, bloom: true },
    size: { width: COLUMNS * 30, height: rows * 30 },
  });
  try {
    const info = await stage.load(sampleContent(STYLES[style].event, { style, palette }));
    const small = document.createElement("canvas");
    small.width = COLUMNS * BLOCK;
    small.height = rows * BLOCK;
    const g = small.getContext("2d", { willReadFrequently: true })!;
    const frames: Float32Array[] = [];
    for (let i = 0; i < (info!.length + LEAD + 2) * FPS; i++) {
      const t = i / FPS - LEAD;
      stage.draw(t, t + 3);
      g.drawImage(canvas, 0, 0, small.width, small.height);
      const { data } = g.getImageData(0, 0, small.width, small.height);
      const blocks = new Float32Array(COLUMNS * rows);
      for (let p = 0; p < data.length / 4; p++) {
        const x = Math.floor((p % small.width) / BLOCK);
        const y = Math.floor(p / small.width / BLOCK);
        const light = 0.2126 * LINEAR[data[p * 4]!]! + 0.7152 * LINEAR[data[p * 4 + 1]!]! + 0.0722 * LINEAR[data[p * 4 + 2]!]!;
        blocks[y * COLUMNS + x]! += light / BLOCK ** 2;
      }
      frames.push(blocks);
      if (i % 30 === 0) await new Promise((resolve) => setTimeout(resolve));
    }
    const { perSecond, at } = measureFlashes(frames, FPS);
    return { perSecond, at: at.map((s) => Math.round((s - LEAD) * 100) / 100) };
  } finally {
    stage.dispose();
  }
}

Object.assign(window, { measureInvite: measure });
