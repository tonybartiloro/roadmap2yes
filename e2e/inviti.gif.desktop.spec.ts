/**
 * QA T30 (FEAT-2026-026, AC14, plan "GIF"): the REAL animation of the email, from the browser to the mailbox. One on a
 * pull request; in the nightly run (`E2E_AXE_MATRIX=1`) all six styles. Real scene, pixels, palette and encoder, but most
 * of the pictures in between repeat the one before (`fewPictures`): there is no graphics card in CI. So the weight of a
 * whole file is not proved here, but with `E2E_GIF_ALL=1` on a computer that has one. The other email tests use an
 * animation without pixels.
 *
 * The file is taken from the Mailpit and its pictures are read by the browser's own decoder: at most 4 MB, 600 x 750, it
 * plays once, the first and the last picture are full drawings and not the same one; nightly, for the first style, the first picture of two
 * people is not the same, because it has their names already (Outlook shows only that one).
 */
import type { Page } from "@playwright/test";
import {
  addressOf,
  emailSheet,
  enterEmails,
  expectSame,
  mailsAt,
  openEmailSheet,
  seedEmails,
  sendButton,
  setAddress,
  shownEmail,
} from "./support/email";
import { expect, test } from "./support/fixtures";
import { chooseLook } from "./support/inviti";
import { addGuest, addRsvpLink } from "./support/seed";

test.describe.configure({ mode: "serial", timeout: 600_000 });

const STYLES = [
  ["wedding", "ceralacca"],
  ["party", "nero-oro"],
  ["wedding", "fioritura"],
  ["wedding", "fedi"],
  ["party", "champagne"],
  ["party", "luci"],
] as const;
const NIGHT = process.env["E2E_AXE_MATRIX"] === "1";
const chosen = NIGHT ? STYLES : STYLES.slice(0, 1);

type Pictures = {
  size: string;
  count: number;
  repeats: number;
  /** Pixels that differ, 0-100. */
  firstToLast: number;
  /** Different colours in the first and in the last picture. */
  colours: [number, number];
  first: string;
};

/** Decoded by the browser. `first`: the first picture, small, to compare two animations. */
async function look(page: Page, gif: Uint8Array): Promise<Pictures> {
  return page.evaluate(async (base64) => {
    const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const decoder = new ImageDecoder({ data, type: "image/gif" });
    await decoder.tracks.ready;
    await decoder.completed;
    const track = decoder.tracks.selectedTrack!;
    const pixels = async (frameIndex: number) => {
      const { image } = await decoder.decode({ frameIndex });
      const canvas = new OffscreenCanvas(image.displayWidth, image.displayHeight);
      const pen = canvas.getContext("2d")!;
      pen.drawImage(image, 0, 0);
      image.close();
      return pen.getImageData(0, 0, canvas.width, canvas.height);
    };
    const first = await pixels(0);
    const last = await pixels(track.frameCount - 1);
    const words = (d: ImageData) => new Uint32Array(d.data.buffer);
    const [a, b] = [words(first), words(last)];
    let differ = 0;
    for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) differ += 1;
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", first.data));
    return {
      size: `${first.width}x${first.height}`,
      count: track.frameCount,
      repeats: track.repetitionCount,
      firstToLast: Math.round((differ / a.length) * 100),
      colours: [new Set(a).size, new Set(b).size] as [number, number],
      first: [...digest].map((n) => n.toString(16).padStart(2, "0")).join(""),
    };
  }, Buffer.from(gif).toString("base64"));
}

for (const [event, style] of chosen) {
  test(`${style} (${event}): the animation that arrives is the one of the preview, 600x750, at most 4 MB, once, a full drawing from the first picture (AC14)`, async ({
    page,
  }) => {
    const party = event === "party";
    const f = await seedEmails({ names: ["Anna", "Luca"], ...(party ? { partyOnly: ["Anna", "Luca"] } : {}) });
    await chooseLook(f.w, { [`${event}_style`]: style });
    // somebody else, same day and place: only the name changes
    const marta = await addGuest(f.w, { firstName: "Marta", lastName: "Esempio" });
    if (party) {
      const marked = await f.w.wedding.founderClient
        .from("guests")
        .update({ party_only: true })
        .eq("id", marta);
      if (marked.error) throw new Error(marked.error.message);
    }
    await setAddress(f, marta, addressOf(f, "Marta"));
    await addRsvpLink(f.w, { guestId: marta });
    await enterEmails(page, f, { realGif: true });

    const found: Pictures[] = [];
    const people = [["Famiglia Esempio", "Anna"], ["Marta Esempio", "Marta"]] as const;
    const two = NIGHT && style === chosen[0]![1];
    for (const [row, name] of two ? people : people.slice(0, 1)) {
      const sheet = await openEmailSheet(page, row);
      await expect(sheet.getByRole("region", { name: "Anteprima dell'email" })).toBeVisible({ timeout: 280_000 });
      const shown = await shownEmail(sheet);
      await sendButton(sheet).click();
      await expect(sheet.getByRole("status").filter({ hasText: /^Inviata il/ })).toBeVisible({ timeout: 30_000 });
      const [mail, ...more] = await mailsAt(addressOf(f, name));
      expect(more).toEqual([]);
      expectSame(mail!, shown, addressOf(f, name));
      expect(mail!.gif.length).toBeLessThanOrEqual(4_000_000);
      expect(mail!.gif.length).toBeGreaterThan(200_000); // a drawing, not an empty picture
      const pictures = await look(page, mail!.gif);
      expect(pictures).toMatchObject({ size: "600x750", repeats: 0 });
      expect(pictures.count).toBeGreaterThan(60);
      expect(pictures.firstToLast).toBeGreaterThan(20);
      for (const colours of pictures.colours) expect(colours).toBeGreaterThan(50);
      found.push(pictures);
      await page.keyboard.press("Escape");
      await expect(emailSheet(page)).toHaveCount(0);
    } // prettier-ignore
    // the closed invitation, the first picture, is not the same for two names
    if (two) expect(found[0]!.first).not.toBe(found[1]!.first);
  });
}
