import type { Browser, Locator, Page, TestInfo } from "@playwright/test";
import { expect } from "./fixtures";
import { tapOwned } from "./hydration";
import { openInvitationChoice } from "./guests";
import { guestSession, layerOf, queueTitle, type InvitedFamily } from "./inviti";

/**
 * A phone that can send the invitation in chat (FEAT-2026-026, T23). The browser of the tests has no H.264 encoder and no
 * share panel, so both are stand-ins put in the page before its own scripts; everything between them (the runner, the
 * scene, the muxer, the sheet, the server) is the real one. The real encoders are proved by `scripts/check-invite-files.ts`.
 */

/** What the panel of the phone answers: the message left, was cancelled, could not leave, or nothing yet (`hold`). */
export type ShareAnswer = "done" | "cancel" | "fail" | "hold";
/** `files`: video and text; `text`: the panel takes only text; `none`: no panel at all (a computer). */
export type PhoneShare = "files" | "text" | "none";

type Phone = {
  answer: ShareAnswer;
  /** What was given to the panel, in order. */
  shared: { files: File[]; text: string | null }[];
  release: ((answer: "done" | "cancel" | "fail") => void) | null;
};

/** The WebGL calls that move pixels: with these empty the scene still runs, and CI (no graphics card) keeps its time. */
export const PIXEL_CALLS = [
  "clear",
  "drawArrays",
  "drawElements",
  "drawArraysInstanced",
  "drawElementsInstanced",
  "blitFramebuffer",
  "generateMipmap",
  "texImage2D",
  "texSubImage2D",
];

export async function phone(
  page: Page,
  options: { share?: PhoneShare; encoder?: "works" | "missing" | "waits" } = {},
): Promise<void> {
  await page.addInitScript(
    ({ share, encoder, calls }) => {
      const state: Phone = { answer: "done", shared: [], release: null };
      (window as unknown as { __phone: Phone }).__phone = state;

      const outcome = (answer: Exclude<ShareAnswer, "hold">) =>
        answer === "done"
          ? Promise.resolve()
          : Promise.reject(
              answer === "cancel"
                ? new DOMException("cancelled", "AbortError")
                : new DOMException("not allowed", "NotAllowedError"),
            );
      if (share === "none") {
        delete (Navigator.prototype as { share?: unknown }).share;
        delete (Navigator.prototype as { canShare?: unknown }).canShare;
      } else {
        const define = (name: string, value: unknown) =>
          Object.defineProperty(Navigator.prototype, name, { configurable: true, value });
        define("canShare", (data?: ShareData) => share === "files" || !data?.files?.length);
        define("share", (data: ShareData) => {
          state.shared.push({ files: [...(data.files ?? [])], text: data.text ?? null });
          if (state.answer !== "hold") return outcome(state.answer);
          return new Promise<void>((resolve, reject) => {
            state.release = (answer) => void outcome(answer).then(resolve, reject);
          });
        });
      }

      if (encoder === "missing") {
        Reflect.deleteProperty(window, "VideoEncoder");
        return;
      }
      // An encoder that gives every frame back as an H.264 one would, with made-up pictures. `waits`: it passes the
      // trial of six frames, then its video never ends (to look at the sheet while the video is being made).
      class FakeEncoder {
        static isConfigSupported = async (config: VideoEncoderConfig) => ({
          supported: true,
          config,
        });
        state = "unconfigured";
        encodeQueueSize = 0;
        frames = 0;
        init: VideoEncoderInit;
        constructor(init: VideoEncoderInit) {
          this.init = init;
        }
        configure() {
          this.state = "configured";
        }
        encode(frame: VideoFrame, how?: VideoEncoderEncodeOptions) {
          this.frames += 1;
          if (encoder === "waits" && this.frames > 60) {
            this.encodeQueueSize = 100;
            return;
          }
          const chunk = new EncodedVideoChunk({
            type: how?.keyFrame ? "key" : "delta",
            timestamp: frame.timestamp,
            duration: frame.duration ?? 33_333,
            data: new Uint8Array(1500).fill(how?.keyFrame ? 7 : 1),
          });
          const meta =
            this.frames === 1
              ? {
                  decoderConfig: {
                    codec: "avc1.640028",
                    codedWidth: 1080,
                    codedHeight: 1350,
                    description: new Uint8Array([1, 0x64, 0, 0x28, 0xff, 0xe1, 0, 0, 1, 0, 0]),
                  },
                }
              : {};
          queueMicrotask(() => this.init.output(chunk, meta as EncodedVideoChunkMetadata));
        }
        flush() {
          return Promise.resolve();
        }
        close() {
          this.state = "closed";
        }
      }
      Object.defineProperty(window, "VideoEncoder", {
        configurable: true,
        writable: true,
        value: FakeEncoder,
      });
      // The pictures are not looked at here. The real scene is built and really runs through the 370 frames of a video;
      // only the calls that move pixels do nothing. Without a graphics card (CI) they are nearly all the time of a video:
      // `blitFramebuffer` alone, once or more per frame, 4 s out of 5, and the page freezes at the end until it is over.
      // The pixels are looked at by `inviti.scene.desktop.spec.ts` and `scripts/check-invite-files.ts`.
      class FakeFrame {
        timestamp: number;
        duration: number | null;
        constructor(_: CanvasImageSource, init: VideoFrameInit) {
          this.timestamp = init.timestamp ?? 0;
          this.duration = init.duration ?? null;
        }
        close() {}
      }
      Object.defineProperty(window, "VideoFrame", {
        configurable: true,
        writable: true,
        value: FakeFrame,
      });
      for (const name of calls) {
        Object.defineProperty(WebGL2RenderingContext.prototype, name, {
          configurable: true,
          value: () => {},
        });
      }
    },
    { share: options.share ?? "files", encoder: options.encoder ?? "works", calls: PIXEL_CALLS },
  );
}

export const answerWith = (page: Page, answer: ShareAnswer) =>
  page.evaluate((a) => {
    (window as unknown as { __phone: Phone }).__phone.answer = a;
  }, answer);

/** The open panel answers now. */
export const release = (page: Page, answer: "done" | "cancel" | "fail") =>
  page.evaluate((a) => {
    const state = (window as unknown as { __phone: Phone }).__phone;
    if (!state.release) throw new Error("no share is open");
    state.release(a);
    state.release = null;
  }, answer);

export type Shared = {
  text: string | null;
  files: {
    name: string;
    type: string;
    size: number;
    ftyp: boolean;
    indexFirst: boolean;
    sound: boolean;
  }[];
};

/** The share number `count` since the page was loaded, and there are no others: the file is read, not only counted. */
export async function lastShared(page: Page, count: number): Promise<Shared> {
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { __phone: Phone }).__phone.shared.length),
    )
    .toBe(count);
  return page.evaluate(async () => {
    const { files, text } = (window as unknown as { __phone: Phone }).__phone.shared.at(-1)!;
    return {
      text,
      files: await Promise.all(
        files.map(async (f) => {
          const words = new TextDecoder("latin1").decode(await f.arrayBuffer());
          return {
            name: f.name,
            type: f.type,
            size: f.size,
            ftyp: words.indexOf("ftyp") === 4,
            // the index before the pictures: a chat can start to play before it has the whole file
            indexFirst: words.indexOf("moov") > 0 && words.indexOf("moov") < words.indexOf("mdat"),
            // a track of sound, in the format a chat plays
            sound: words.includes("soun") && words.includes("mp4a"),
          };
        }),
      ),
    };
  });
}

/** One MP4 of the size the chats take, under the one name that says nothing about the guest. */
export function expectVideo(share: Shared): void {
  expect(share.files).toHaveLength(1);
  const [file] = share.files;
  expect(file).toMatchObject({
    name: "invito.mp4",
    type: "video/mp4",
    ftyp: true,
    indexFirst: true,
  });
  // 1500 bytes a frame from the stand-in encoder: the scene went through all of its 12 seconds, 30 frames each
  expect(file!.size).toBeGreaterThan(12 * 30 * 1500);
  expect(file!.size).toBeLessThanOrEqual(15_000_000);
}

export const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

/** What the guest of a link gets now, on a phone of their own: the animated invitation or the page of today. */
export async function guestSees(browser: Browser, info: TestInfo, path: string): Promise<string> {
  const { context, page } = await guestSession(browser, info);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toBeAttached();
  const open = (await layerOf(page).count()) > 0;
  const names = open
    ? await layerOf(page).locator('[data-part="names"]').first().textContent()
    : null;
  await context.close();
  return open ? `invite for ${names}` : "today's page";
}

/** The copies in "Inviti mandati" of a wedding, as the couple may read them, oldest first. */
export async function archiveOf(f: Pick<InvitedFamily, "w">) {
  const read = await f.w.wedding.founderClient
    .from("sent_invites")
    .select(
      "id, link_id, channel, date, place, message, message_text, sent_by, sent_invite_people(first_name, position)",
    )
    .eq("wedding_id", f.w.weddingId)
    .order("mark");
  if (read.error) throw new Error(`archive: ${read.error.message}`);
  return read.data.map(({ sent_invite_people: people, ...copy }) => ({
    ...copy,
    names: people.toSorted((a, b) => a.position - b.position).map((p) => p.first_name),
  }));
}

/** "Condiviso" and the mark of a link in the database: `-` = not there. */
export async function linkMarks(f: Pick<InvitedFamily, "w">, linkId: string): Promise<string> {
  const read = await f.w.wedding.founderClient
    .from("rsvp_links")
    .select("shared_at, invite_at")
    .eq("id", linkId)
    .single();
  if (read.error) throw new Error(`link: ${read.error.message}`);
  return `${read.data.shared_at ? "shared" : "-"}/${read.data.invite_at ? "open" : "-"}`;
}

export const inviteSheet = (page: Page) => page.getByTestId("send-invite");

/** "Manda l'invito" of a recipient, from its row in Persone. */
export async function openInviteSheet(page: Page, name: string): Promise<Locator> {
  // a group's button is in its open header; a person's is in their sheet (their column on a computer)
  const label = `Manda l'invito a ${name}`;
  await openInvitationChoice(page, name, label, label);
  const sheet = inviteSheet(page);
  await expect(sheet.getByText("Copia messaggio", { exact: true })).toBeVisible();
  return sheet;
}

/** The video is there and can leave. Making it is the longest thing of these tests. */
export async function videoReady(root: Locator, button = "Manda l'invito"): Promise<void> {
  await expect(root.getByText("Video pronto", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(root.getByRole("button", { name: button, exact: true })).toBeEnabled();
}

export async function openQueue(page: Page): Promise<Locator> {
  await tapOwned(page.getByRole("button", { name: "Altro", exact: true }));
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Invia i link/ })
    .click();
  const queue = page.getByRole("dialog", { name: "Invia i link" });
  await expect(queueTitle(queue)).toBeVisible();
  return queue;
}

/** `DOUBLE_TAP_MS` of `src/features/rsvp/QueueInvites.tsx`, over its `JUST_SHOWN_MS`. */
const DOUBLE_TAP_MS = 600;

/**
 * The person of the queue on screen is `name`, and a tap is for them. The queue ignores a tap that comes right after a
 * change of person (the second half of a double tap): a test is faster than any finger, so it lets the page's own clock
 * go past that window, as somebody who reads the new name does.
 */
export async function queueAt(page: Page, queue: Locator, name: string): Promise<void> {
  await expect(queueTitle(queue)).toHaveText(name);
  const since = await page.evaluate(() => performance.now());
  await page.waitForFunction((from) => performance.now() > from, since + DOUBLE_TAP_MS);
}
