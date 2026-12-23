/**
 * Flash meter after WCAG 2.3.1: a flash is a pair of opposite changes of relative luminance of at least 10%,
 * together over a quarter of a 10 degree field. Like the broadcast analysers, for each field and frame it takes
 * the mean of the quarter that changes most and adds it up until it reverses. It reads high: moving edges
 * count, bright-on-bright too, and so does a strong flash on less than a quarter. It is a guard for our scenes,
 * not a certificate.
 */

/** The screen is a phone 390 px wide, 24 blocks: a field of 341x256 px is 21x16 of them. As many rows as the screen is tall. */
export const COLUMNS = 24;
const FIELD = { x: 21, y: 16 } as const;
const STEP = 0.1;

export type Turn = Readonly<{ frame: number; up: boolean }>;
export type FlashReport = Readonly<{
  /** Highest number of flashes in any one second, in halves: 3.5 = seven changes. */
  perSecond: number;
  /** The changes of that second, in seconds from the first frame. */
  at: readonly number[];
}>;

/** `frames[f][block]` = mean relative luminance 0..1 of a block, rows first. */
export function measureFlashes(frames: readonly Float32Array[], fps: number): FlashReport {
  const rows = (frames[0]?.length ?? 0) / COLUMNS;
  let worst: Turn[] = [];
  for (let oy = 0; oy + FIELD.y <= rows; oy += 2)
    for (let ox = 0; ox + FIELD.x <= COLUMNS; ox += 3) {
      const turns = fieldTurns(frames, ox, oy);
      for (const first of turns) {
        const second = turns.filter((t) => t.frame >= first.frame && t.frame < first.frame + fps);
        if (second.length > worst.length) worst = second;
      }
    }
  return { perSecond: worst.length / 2, at: worst.map((t) => t.frame / fps) };
}

function fieldTurns(frames: readonly Float32Array[], ox: number, oy: number): Turn[] {
  const blocks: number[] = [];
  for (let y = 0; y < FIELD.y; y++) for (let x = 0; x < FIELD.x; x++) blocks.push((oy + y) * COLUMNS + ox + x);
  const quarter = blocks.length / 4;
  const turns: Turn[] = [];
  let sum = 0;
  for (let f = 1; f < frames.length; f++) {
    const now = frames[f]!;
    const before = frames[f - 1]!;
    const changes = blocks.map((b) => now[b]! - before[b]!).sort((a, b) => a - b);
    const down = changes.slice(0, quarter).reduce((a, v) => a + Math.min(0, v), 0) / quarter;
    const up = changes.slice(-quarter).reduce((a, v) => a + Math.max(0, v), 0) / quarter;
    const change = up > -down ? up : down;
    if (change === 0) continue;
    sum = Math.sign(change) === Math.sign(sum) ? sum + change : change;
    if (Math.abs(sum) >= STEP && turns.at(-1)?.up !== sum > 0) turns.push({ frame: f, up: sum > 0 });
  }
  return turns;
}
