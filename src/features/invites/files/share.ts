/**
 * The video leaves the phone in one message with its text (plan section 4, BR16). Everything here starts inside the
 * tap: `navigator.share` uses it up, and iOS copies only in it. The server is the caller's: it is reached through
 * the mark given here.
 */

/** Same shape as the handle of `ShareActions`: exactly one of `done` and `cancel` is called, once. */
export type SendMark = Readonly<{
  /** The share went through, or nobody can tell (in doubt the mark stays, BR16): the send counts. */
  done(): Promise<void>;
  /** Nothing left: the state of before is put back. */
  cancel(): Promise<void>;
  /** After a `done` in doubt, the phone says at last that nothing left. The caller decides if it still matters. */
  cancelLate?(): Promise<void>;
  /**
   * For a send whose mark is written only at the end: in doubt the buttons are free and nothing is written. Gives what
   * to call if the share is completed after all: it writes the mark, unless another send has counted meanwhile (false).
   */
  release?(): () => Promise<boolean>;
}>;

/** `uncertain`: the phone never said how it ended. */
export type ShareOutcome = "shared" | "cancelled" | "failed" | "uncertain";

export type Share = Readonly<{
  /** The text is on the clipboard: only then "Se sotto il video manca il testo, incollalo". */
  copied: boolean;
  /** Settles after the mark is confirmed or taken back. */
  outcome: Promise<ShareOutcome>;
}>;

/** Copies in the tap: `execCommand` is synchronous, the clipboard API is not. */
export function copyInTap(text: string): boolean {
  if (typeof document.execCommand !== "function") return false;
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.setAttribute("aria-hidden", "true");
  field.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
  const active = document.activeElement;
  // inside the open sheet: a modal one pulls the focus back from anything outside it
  (active?.closest('[role="dialog"]') ?? document.body).appendChild(field);
  field.select();
  field.setSelectionRange(0, text.length); // iOS ignores select() alone
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    // refused: "Copia messaggio" stays on the sheet
  }
  field.remove();
  if (active instanceof HTMLElement) active.focus({ preventScroll: true });
  return copied;
}

const sample = () => new File([new Uint8Array(8)], "invito.mp4", { type: "video/mp4" });

function can(data: ShareData): boolean {
  try {
    return (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare(data)
    );
  } catch {
    return false;
  }
}

/** False: the sheet offers "Scarica il video" instead. Without a file it answers before the video is ready. */
export const canShareVideo = (file: File = sample()): boolean => can({ files: [file] });

/** Page back in view this long with the share still open: some phones never answer. */
export const SHARE_BACK_MS = 4_000;
/** Open this long with the page never hidden: nothing else would ever free the buttons. */
export const SHARE_OPEN_MS = 45_000;

/**
 * Resolves once the page went away, came back and stayed in view for `SHARE_BACK_MS`; or after `SHARE_OPEN_MS` if it
 * never went away. Both are a doubt, not an end: a late answer still counts.
 */
function noAnswer(): { wait: Promise<"uncertain">; stop: () => void } {
  let away = document.hidden;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let look = () => {};
  const wait = new Promise<"uncertain">((resolve) => {
    if (!away) timer = setTimeout(() => resolve("uncertain"), SHARE_OPEN_MS);
    look = () => {
      clearTimeout(timer);
      if (document.hidden) away = true;
      else if (away) timer = setTimeout(() => resolve("uncertain"), SHARE_BACK_MS);
    };
  });
  document.addEventListener("visibilitychange", look);
  return {
    wait,
    stop: () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", look);
    },
  };
}

/** Opens the share in the tap: call it with no `await` before. */
export async function openShare(data: ShareData): Promise<Exclude<ShareOutcome, "uncertain">> {
  try {
    await navigator.share(data);
    return "shared";
  } catch (error) {
    const name = error instanceof Error || error instanceof DOMException ? error.name : "";
    return name === "AbortError" ? "cancelled" : "failed";
  }
}

/** The answer of a share, or `uncertain` when the phone does not give one in time; `answer` can still come. */
export async function answerInTime(answer: Promise<ShareOutcome>): Promise<ShareOutcome> {
  const doubt = noAnswer();
  const outcome = await Promise.race([answer, doubt.wait]);
  doubt.stop();
  return outcome;
}

let sharing = false;

function share(text: string, data: () => ShareData, begin: () => SendMark | null): Share | null {
  if (sharing) return null;
  const copied = copyInTap(text);
  const mark = begin();
  if (!mark) return null;
  sharing = true;
  const send = async (): Promise<ShareOutcome> => {
    const answer = openShare(data());
    const outcome = await answerInTime(answer);
    sharing = false;
    if (outcome !== "uncertain") {
      await (outcome === "shared" ? mark.done() : mark.cancel());
      return outcome;
    }
    const kept = mark.done();
    void answer.then(async (late) => {
      if (late === "shared") return;
      await kept;
      await mark.cancelLate?.();
    });
    await kept;
    return outcome;
  };
  return { copied, outcome: send() };
}

/** Said when `shareText` or `shareVideo` give null: the phone has not told yet how the one before ended. */
export const SHARE_STILL_OPEN =
  "La condivisione di prima è ancora aperta: aspetta qualche secondo e riprova.";

/** A plain send in doubt: nothing was written, and the couple can look at the chat. */
export const SHARE_UNKNOWN =
  "Non so se è partito: il telefono non me l'ha detto. Se non lo vedi nella chat, mandalo pure di nuovo.";

/** The message alone, link included. Same rules and same order as `shareVideo`. */
export const shareText = ({
  text,
  begin,
}: {
  text: string;
  begin: () => SendMark | null;
}): Share | null => share(text, () => ({ text }), begin);

/**
 * One message with the video and the text, link included. Call it straight from the tap, with no `await` before.
 * In this order, in the same turn: copy of the text, `begin()` (the caller sends the request of the mark there),
 * share. Null when a share is already open or `begin` gives null: nothing leaves, and the caller says so.
 */
export function shareVideo({
  file,
  text,
  begin,
}: {
  file: File;
  text: string;
  begin: () => SendMark | null;
}): Share | null {
  const both = { files: [file], text };
  // where the two cannot go together the video goes alone: the text is on the clipboard
  return share(text, () => (can(both) ? both : { files: [file] }), begin);
}

/** Long enough for a phone that asks before it saves. */
const KEEP_URL_MS = 60_000;

/**
 * "Scarica il video", where files cannot be shared: saves the file and copies the text in the same tap. The caller
 * opens the invitation of the link before calling this. Returns whether the text was copied.
 */
export function downloadVideo(file: File, text: string): boolean {
  const copied = copyInTap(text);
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.hidden = true;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), KEEP_URL_MS);
  return copied;
}
