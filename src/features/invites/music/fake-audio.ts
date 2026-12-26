import { vi } from "vitest";

/** `Audio` for the tests: jsdom has none that plays. `refuse` = the browser wants a tap. Tests only. */
export const audio = {
  made: [] as FakeAudio[],
  refuse: null as string | null,
  /** What was heard: "canone" for each start that was not taken back at once. */
  log: [] as string[],
};

export class FakeAudio extends EventTarget {
  preload = "";
  src = "";
  muted = false;
  currentTime = 0;
  paused = true;
  private turn = 0;
  constructor() {
    super();
    audio.made.push(this);
  }
  play() {
    this.paused = false;
    const mine = ++this.turn;
    if (audio.refuse) return Promise.reject(new DOMException("no", audio.refuse));
    return Promise.resolve().then(() => {
      if (this.paused || mine !== this.turn) throw new DOMException("paused", "AbortError");
      audio.log.push(this.src);
    });
  }
  pause() {
    this.turn++;
    this.paused = true;
  }
  removeAttribute() {
    this.src = "";
  }
  /** It gets to its end. */
  end() {
    this.paused = true;
    this.dispatchEvent(new Event("ended"));
  }
}

export function useFakeAudio() {
  audio.made = [];
  audio.refuse = null;
  audio.log = [];
  vi.stubGlobal("Audio", FakeAudio);
}
