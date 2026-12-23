/**
 * Quality steps for slow phones (plan section 3): the average over one second decides. Pure: the clock is given.
 */

export type QualityStep = Readonly<{ density: number; bloom: boolean }>;
export const QUALITY_STEPS: readonly QualityStep[] = [
  { density: 2, bloom: true },
  { density: 1.5, bloom: true },
  { density: 1, bloom: true },
  { density: 1, bloom: false },
];

/** The steps that change something on this screen: with a pixel ratio of 1 the first two are the third. */
export function stepsFor(devicePixelRatio: number): QualityStep[] {
  const ratio = devicePixelRatio > 0 ? devicePixelRatio : 1;
  return QUALITY_STEPS.map((step) => ({ ...step, density: Math.min(step.density, ratio) })).filter(
    (step, i, all) => all[i + 1]?.density !== step.density || all[i + 1]?.bloom !== step.bloom,
  );
}

const WINDOW_MS = 1000;
/** A step is lowered under 30 fps. The margin keeps a steady 30 (iPhone in low power mode) from counting as slow. */
export const LOWER_UNDER_FPS = 28.5;
/** Under this at the last step the animation gives way to the still card. */
export const GIVE_UP_UNDER_FPS = 20;
/** Not measured: the first frames after a load or a change of step upload textures. */
const SETTLE_MS = 500;
/** A longer gap is a hidden page or a pause, not a slow frame. Unless they are all like that. */
const PAUSE_MS = 1000;
const PAUSES_IN_A_ROW = 3;

export type QualityVerdict = "keep" | "lower" | "give-up";
export type QualityGovernor = Readonly<{
  /** To call once per frame drawn, with a clock in milliseconds. After "lower" the caller moves to `step()`. */
  frame(now: number): QualityVerdict;
  step(): number;
  /** Starts measuring again (after a load). */
  reset(): void;
}>;

export function createGovernor(stepCount: number): QualityGovernor {
  let step = 0;
  let last: number | null = null;
  let measureFrom = 0;
  let windowStart: number | null = null;
  let intervals = 0;
  let pauses = 0;
  const settle = (now: number) => {
    measureFrom = now + SETTLE_MS;
    windowStart = null;
  };
  return {
    step: () => step,
    reset() {
      last = null;
      pauses = 0;
    },
    frame(now) {
      const gap = last === null ? 0 : now - last;
      const fresh = last === null;
      last = now;
      if (fresh || gap < 0 || gap > PAUSE_MS) {
        pauses = gap > PAUSE_MS ? pauses + 1 : 0;
        settle(now);
        return pauses >= PAUSES_IN_A_ROW ? "give-up" : "keep";
      }
      pauses = 0;
      if (now < measureFrom) return "keep";
      if (windowStart === null) {
        windowStart = now;
        intervals = 0;
        return "keep";
      }
      intervals++;
      const elapsed = now - windowStart;
      if (elapsed < WINDOW_MS) return "keep";
      const fps = (intervals * 1000) / elapsed;
      windowStart = now;
      intervals = 0;
      if (step >= stepCount - 1) return fps < GIVE_UP_UNDER_FPS ? "give-up" : "keep";
      if (fps >= LOWER_UNDER_FPS) return "keep";
      step++;
      settle(now);
      return "lower";
    },
  };
}
