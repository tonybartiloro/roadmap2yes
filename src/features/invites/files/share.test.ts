// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canShareVideo, downloadVideo, SHARE_BACK_MS, SHARE_OPEN_MS, shareText, shareVideo } from "./share";

const file = new File(["x"], "invito.mp4", { type: "video/mp4" });
const text = "Cari Anna e Luca, vi invitiamo: https://example.test/rsvp/prova";
let order: string[];
let copiedText: string | undefined;
let settle: { resolve: () => void; reject: (e: unknown) => void };
const share = vi.fn();
const canShare = vi.fn();
const mark = { done: vi.fn(async () => {}), cancel: vi.fn(async () => {}) };
const begin = vi.fn((): typeof mark | null => mark);

beforeEach(() => {
  order = [];
  copiedText = undefined;
  vi.clearAllMocks();
  begin.mockImplementation(() => (order.push("mark"), mark));
  canShare.mockReturnValue(true);
  share.mockImplementation(() => {
    order.push("share");
    return new Promise<void>((resolve, reject) => (settle = { resolve, reject }));
  });
  Object.assign(navigator, { share, canShare });
  document.execCommand = vi.fn(() => {
    order.push("copy");
    copiedText = document.querySelector("textarea")?.value;
    return true;
  });
  document.body.innerHTML =
    '<button id="page"></button><div role="dialog"><button>x</button></div>';
  document.querySelector<HTMLElement>("[role=dialog] button")!.focus();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("shareVideo", () => {
  it("copies, marks and shares one message in the same turn as the tap", async () => {
    const sent = shareVideo({ file, text, begin })!;
    expect(order).toEqual(["copy", "mark", "share"]);
    expect(share).toHaveBeenCalledWith({ files: [file], text });
    expect(copiedText).toBe(text);
    expect(sent.copied).toBe(true);
    expect(document.querySelector("textarea")).toBeNull();
    expect(document.activeElement).toBe(document.querySelector("[role=dialog] button"));
    expect(mark.done).not.toHaveBeenCalled();
    settle.resolve();
    expect(await sent.outcome).toBe("shared");
    expect(mark.done).toHaveBeenCalledTimes(1);
    expect(mark.cancel).not.toHaveBeenCalled();
  });

  it.each([
    [new DOMException("x", "AbortError"), "cancelled"],
    [new DOMException("x", "NotAllowedError"), "failed"],
    [new TypeError("x"), "failed"],
  ])("%s takes the mark back: %s", async (error, outcome) => {
    const sent = shareVideo({ file, text, begin })!;
    settle.reject(error);
    expect(await sent.outcome).toBe(outcome);
    expect(mark.cancel).toHaveBeenCalledTimes(1);
    expect(mark.done).not.toHaveBeenCalled();
  });

  it("takes the mark back also when share throws at once", async () => {
    share.mockImplementation(() => {
      throw new TypeError("no");
    });
    expect(await shareVideo({ file, text, begin })!.outcome).toBe("failed");
    expect(mark.cancel).toHaveBeenCalledTimes(1);
  });

  it("ignores a second tap until the first is over", async () => {
    const first = shareVideo({ file, text, begin })!;
    expect(shareVideo({ file, text, begin })).toBeNull();
    expect(begin).toHaveBeenCalledTimes(1);
    settle.resolve();
    await first.outcome;
    const again = shareVideo({ file, text, begin })!;
    expect(again).not.toBeNull();
    settle.resolve();
    await again.outcome;
  });

  it("shares nothing when the caller has a send running", () => {
    begin.mockReturnValue(null);
    expect(shareVideo({ file, text, begin })).toBeNull();
    expect(share).not.toHaveBeenCalled();
  });

  it("sends the video alone where text and file cannot go together", async () => {
    canShare.mockImplementation((data: ShareData) => !data.text);
    const sent = shareVideo({ file, text, begin })!;
    expect(share).toHaveBeenCalledWith({ files: [file] });
    settle.resolve();
    await sent.outcome;
  });

  it("goes on when the copy is refused, and says it", async () => {
    document.execCommand = () => {
      throw new Error("no");
    };
    const sent = shareVideo({ file, text, begin })!;
    expect(sent.copied).toBe(false);
    settle.resolve();
    expect(await sent.outcome).toBe("shared");
  });
});

describe("a share that never answers", () => {
  const cancelLate = vi.fn(async () => {});
  let hidden = false;
  const view = async (visible: boolean) => {
    hidden = !visible;
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
  };
  beforeEach(() => {
    vi.useFakeTimers();
    hidden = false;
    vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
    begin.mockImplementation(() => ({ ...mark, cancelLate }));
  });
  /**
   * The timers `share.ts` left behind. jsdom starts a 16 ms frame timer of its own after a change of the page (the field
   * of the copy), unless the one of real time before the fake clock is still pending, as on a fast machine: it is let
   * run out. Ours last 4 s and more, so none of them can hide in this wait.
   */
  const timersLeft = async () => {
    await vi.advanceTimersByTimeAsync(50);
    return vi.getTimerCount();
  };
  /** Leaves for the chat, comes back and stays. */
  const unsure = async () => {
    const sent = shareVideo({ file, text, begin })!;
    await view(false);
    await vi.advanceTimersByTimeAsync(SHARE_BACK_MS * 10);
    await view(true);
    await vi.advanceTimersByTimeAsync(SHARE_BACK_MS);
    expect(await sent.outcome).toBe("uncertain");
    return settle;
  };

  it("holds while the page never left, is away, or is back for a moment only", async () => {
    const sent = shareText({ text, begin })!;
    await vi.advanceTimersByTimeAsync(SHARE_BACK_MS * 10);
    await view(false);
    await view(true);
    await vi.advanceTimersByTimeAsync(SHARE_BACK_MS - 1);
    await view(false);
    await vi.advanceTimersByTimeAsync(SHARE_BACK_MS * 10);
    expect(mark.done).not.toHaveBeenCalled();
    expect(shareText({ text, begin })).toBeNull();
    settle.reject(new DOMException("x", "AbortError"));
    expect(await sent.outcome).toBe("cancelled");
    expect(mark.cancel).toHaveBeenCalledTimes(1);
    expect(await timersLeft()).toBe(0);
  });

  it("once back for good the mark stays and the next send can leave", async () => {
    await unsure();
    expect(mark.done).toHaveBeenCalledTimes(1);
    expect(mark.cancel).not.toHaveBeenCalled();
    const next = shareVideo({ file, text, begin })!;
    expect(next).not.toBeNull();
    settle.resolve();
    expect(await next.outcome).toBe("shared");
  });

  it("with the page never hidden it is let go after a while, in doubt; a late cancellation is told", async () => {
    const sent = shareVideo({ file, text, begin })!;
    await vi.advanceTimersByTimeAsync(SHARE_OPEN_MS - 1);
    expect(mark.done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(mark.done).toHaveBeenCalledTimes(1);
    expect(await sent.outcome).toBe("uncertain");
    expect(mark.cancel).not.toHaveBeenCalled();
    const old = settle;
    const next = shareVideo({ file, text, begin })!;
    expect(next).not.toBeNull();
    settle.resolve();
    await next.outcome;
    expect(cancelLate).not.toHaveBeenCalled();
    old.reject(new DOMException("x", "AbortError"));
    await vi.advanceTimersByTimeAsync(0);
    expect(cancelLate).toHaveBeenCalledTimes(1);
    expect(await timersLeft()).toBe(0);
  });

  it("once the page has been away only its coming back counts, however long it takes", async () => {
    const sent = shareVideo({ file, text, begin })!;
    await vi.advanceTimersByTimeAsync(SHARE_OPEN_MS - 1);
    await view(false);
    await vi.advanceTimersByTimeAsync(SHARE_OPEN_MS * 2);
    expect(mark.done).not.toHaveBeenCalled();
    settle.resolve();
    expect(await sent.outcome).toBe("shared");
  });

  it("a completion that comes late changes nothing, a cancellation is told to the caller", async () => {
    (await unsure()).resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(cancelLate).not.toHaveBeenCalled();
    (await unsure()).reject(new DOMException("x", "AbortError"));
    await vi.advanceTimersByTimeAsync(0);
    expect(cancelLate).toHaveBeenCalledTimes(1);
    expect(mark.cancel).not.toHaveBeenCalled();
  });

  it("the late answer of the old one does not free the lock of the new one", async () => {
    const old = await unsure();
    const next = shareVideo({ file, text, begin })!;
    old.reject(new DOMException("x", "AbortError"));
    await vi.advanceTimersByTimeAsync(0);
    expect(shareVideo({ file, text, begin })).toBeNull();
    settle.resolve();
    await next.outcome;
  });
});

describe("canShareVideo", () => {
  it("asks for files, and says no without the API or when it throws", () => {
    expect(canShareVideo(file)).toBe(true);
    expect(canShare).toHaveBeenCalledWith({ files: [file] });
    expect(canShareVideo()).toBe(true);
    canShare.mockReturnValue(false);
    expect(canShareVideo()).toBe(false);
    canShare.mockImplementation(() => {
      throw new Error("no");
    });
    expect(canShareVideo()).toBe(false);
    Object.assign(navigator, { canShare: undefined });
    expect(canShareVideo()).toBe(false);
  });
});

describe("downloadVideo", () => {
  it("saves with a name without guests, copies the text and frees the file later", () => {
    vi.useFakeTimers();
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: revoke });
    let saved = "";
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved = `${this.download} ${this.href}`;
    });
    expect(downloadVideo(file, text)).toBe(true);
    expect(saved).toBe("invito.mp4 blob:x");
    expect(copiedText).toBe(text);
    expect(document.querySelector("a")).toBeNull();
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(revoke).toHaveBeenCalledWith("blob:x");
  });
});
