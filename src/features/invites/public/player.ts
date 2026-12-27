import type { InviteContent } from "@/domain/invites";
import type { FontFamilies } from "../scene/text";
import type { QualityStep } from "../scene/quality";
import type { Stage, StageStats } from "../scene/stage";

/**
 * Runs the animation inside a box of the page. It asks for the engine (three.js) only when created, so whoever
 * creates it decides if and when the guest downloads it. Used by the guest's layer and by the couple's preview.
 */
export type InvitePlayer = Readonly<{
  /** Loads an invitation and draws it closed, one still picture. `onReady` follows, or `onFail`. */
  show(content: InviteContent): void;
  /**
   * The picture is on screen: the closed envelope comes alive. Not before: under the loading every frame would take
   * the main thread from the loading itself, and on a slow device it never ends.
   */
  idle(): void;
  /** Opens it from the start; called again, it starts over. `onEnd` when it stands on the readable invitation. */
  play(): void;
  dispose(): void;
  /** Test hook: stands at `t` seconds and stays there. While it plays, a `t` past the end counts as played to the end. */
  freeze(t: number): void;
  /** Test hook: also after `dispose`, where the textures must be zero. */
  stats(): StageStats | null;
}>;

export type PlayerOptions = Readonly<{
  fonts: FontFamilies;
  onReady?: () => void;
  /** Every line can be read; the animation goes on to its end. Once per `play`, before `onEnd`. */
  onReadable?: () => void;
  onEnd?: () => void;
  /** No WebGL, context lost, too slow, download failed. Called once; the player has already disposed itself. */
  onFail?: () => void;
  /** Only for the tests: this quality and no other, so a slow machine neither lowers it nor gives up. */
  quality?: QualityStep;
  /** Only for the tests. */
  engine?: () => Promise<Pick<typeof import("../scene/stage"), "createStage">>;
}>;

/** A longer gap (hidden page, one very slow frame) does not make the animation jump ahead. */
const LONGEST_STEP = 0.1;

export function createInvitePlayer(host: HTMLElement, options: PlayerOptions): InvitePlayer {
  const engine = options.engine ?? (() => import("../scene/stage"));
  let stage: Stage | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let over = false;
  let turn = 0;
  let frame = 0;
  let last = 0;
  let t = -1;
  let time = 0;
  let length = 0;
  let readable = 0;
  let told = false;
  let state: "loading" | "closed" | "playing" | "ended" | "frozen" = "loading";

  const dispose = () => {
    if (over) return;
    over = true;
    cancelAnimationFrame(frame);
    resizer?.disconnect();
    try {
      stage?.dispose();
    } catch {
      // a stage that broke halfway: the guest must get the still card all the same
    }
    canvas?.remove();
  };
  const fail = () => {
    if (over) return;
    dispose();
    options.onFail?.();
  };
  const draw = () => {
    try {
      stage?.draw(t, time);
    } catch {
      fail();
    }
  };
  const tick = (now: number) => {
    if (over || state === "loading" || state === "frozen") return;
    const step = Math.min(LONGEST_STEP, Math.max(0, (now - last) / 1000));
    last = now;
    time += step;
    if (state === "playing") t = Math.min(length, t + step);
    draw();
    if (over) return;
    frame = requestAnimationFrame(tick);
    if (state === "playing" && !told && t >= readable) {
      told = true;
      options.onReadable?.();
    }
    if (state === "playing" && t >= length) {
      state = "ended";
      options.onEnd?.();
    }
  };
  const run = () => {
    cancelAnimationFrame(frame);
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };

  const resizer =
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(() => {
          if (over || !stage) return;
          try {
            stage.resize();
          } catch {
            fail();
            return;
          }
          // changing the size empties the canvas
          if (state !== "loading") draw();
        });

  const booted = engine().then(({ createStage }) => {
    if (over) return;
    // A new canvas every time: `dispose` gives back the WebGL context and the element cannot be used again.
    canvas = document.createElement("canvas");
    canvas.style.cssText = "display:block;width:100%;height:100%";
    host.append(canvas);
    stage = createStage(canvas, { fonts: options.fonts, onFallback: fail, quality: options.quality });
    resizer?.observe(host);
  });
  booted.catch(fail);

  return {
    show(content) {
      const mine = ++turn;
      state = "loading";
      cancelAnimationFrame(frame);
      booted
        .then(() => stage?.load(content))
        .then((loaded) => {
          if (over || !loaded || mine !== turn) return;
          length = loaded.length;
          readable = Math.min(loaded.readable, loaded.length);
          t = -1;
          state = "closed";
          options.onReady?.();
        })
        .catch(fail);
    },
    play() {
      if (over || state === "loading") return;
      t = 0;
      told = false;
      state = "playing";
      run();
    },
    idle() {
      if (!over && state === "closed") run();
    },
    dispose,
    freeze(at) {
      if (over || state === "loading") return;
      cancelAnimationFrame(frame);
      const finished = state === "playing" && at >= length;
      state = "frozen";
      t = at;
      time = Math.max(0, at) + 1;
      draw();
      if (over || !finished) return;
      if (!told) {
        told = true;
        options.onReadable?.();
      }
      options.onEnd?.();
    },
    stats: () => stage?.stats() ?? null,
  };
}

/** Whether to download the animation at all (design 6, plan section 3). WebGL is found out by the engine. */
export function motionChoice(): "yes" | "no" | "reduced" {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return "reduced";
  const connection = (navigator as { connection?: { saveData?: boolean } }).connection;
  return connection?.saveData ? "no" : "yes";
}
