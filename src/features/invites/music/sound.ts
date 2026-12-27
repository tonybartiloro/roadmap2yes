import { musicUrl, type MusicId } from "@/domain/invites/music";

/**
 * The music of an opening, played by the browser: one element per place that plays, one sound at a time in the page.
 * Kept out of the animation (its weight has a ceiling): this file knows nothing of the scenes.
 *
 * Phones let a page make a sound only after a tap, and Safari only on an element that was started INSIDE the tap:
 * `arm()` does that, so that `play()` may come seconds later, when the animation is ready. Every refusal is silent.
 */
export type SoundState =
  | "silent"
  | "playing"
  /** The browser wants a tap first. */
  | "blocked";

export type Sound = Readonly<{
  /** Which track; null = none. Another one stops what is playing. */
  load: (id: MusicId | null) => void;
  /** To call in the tap. */
  arm: () => void;
  /** From the beginning. */
  play: () => void;
  /** After "blocked", in a tap: from the point where the opening is. */
  resume: () => void;
  mute: (off: boolean) => void;
  stop: () => void;
  dispose: () => void;
}>;

/** A start later than this is caught up: the end of the music belongs to the end of the opening. */
const LATE_S = 0.25;

let playing: (() => void) | null = null;

export function createSound(onState: (state: SoundState) => void): Sound {
  const audio = new Audio();
  audio.preload = "auto";
  let track: MusicId | null = null;
  let on = false;
  let began = 0;

  const elapsed = () => (performance.now() - began) / 1000;
  function stop() {
    if (playing === stop) playing = null;
    if (!on) return;
    on = false;
    audio.pause();
    onState("silent");
  }
  async function start(catchUp: boolean) {
    const mine = began;
    const current = () => on && mine === began;
    try {
      await audio.play();
      if (!current()) return;
      if (catchUp && elapsed() - audio.currentTime > LATE_S) audio.currentTime = elapsed();
      onState("playing");
    } catch (error) {
      if (!current()) return;
      if (error instanceof DOMException && error.name === "NotAllowedError") onState("blocked");
      // a pause made by `look` while it was starting: it goes on when the page is back
      else if (!(error instanceof DOMException && error.name === "AbortError")) stop();
    }
  }
  /** The phone in the pocket, another tab: the drawing waits, and so does the music. */
  function look() {
    if (!on) return;
    if (document.hidden) audio.pause();
    else void start(false);
  }
  audio.addEventListener("ended", stop);
  document.addEventListener("visibilitychange", look);

  return {
    load(id) {
      if (id === track) return;
      stop();
      track = id;
      if (id) audio.src = musicUrl(id);
      else audio.removeAttribute("src");
    },
    arm() {
      if (!track || on) return;
      audio.play().catch(() => {});
      audio.pause();
    },
    play() {
      if (!track) return;
      if (playing !== stop) playing?.();
      playing = stop;
      on = true;
      began = performance.now();
      audio.currentTime = 0;
      // away while the animation was getting ready: `look` starts it when the page is back
      if (!document.hidden) void start(true);
    },
    resume() {
      if (on) void start(true);
    },
    mute(off) {
      audio.muted = off;
    },
    stop,
    dispose() {
      stop();
      audio.removeEventListener("ended", stop);
      document.removeEventListener("visibilitychange", look);
      audio.removeAttribute("src");
    },
  };
}
