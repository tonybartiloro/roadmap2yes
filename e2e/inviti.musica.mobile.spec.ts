/**
 * The music of the invitations (FEAT-2026-039, follow-up 8): the couple chooses and listens, the guest hears it with
 * the opening and can turn it off, a page without it is as before. Invented data only (Jolanda and Tito).
 *
 * The Chromium of the tests has no AAC: `Audio` is a stub that writes down what would be heard. That the files play,
 * and what the video holds, is proved on real browsers by `scripts/check-invite-files.ts`.
 */
import type { Page } from "@playwright/test";
import { expect, test, uniqueIp } from "./support/fixtures";
import { loginAs } from "./support/auth";
import { axeFindings, describeFindings } from "./support/axe";
import { expectVideo, lastShared, openInviteSheet, phone, videoReady } from "./support/chat";
import {
  chooseLook,
  hydratedLayer,
  noSidewaysScroll,
  openAsGuest,
  recordRequests,
  seedInvited,
  smallTargets,
  watchProblems,
  type InvitedFamily,
} from "./support/inviti";

test.describe.configure({ timeout: 90_000 });

type Heard = { src: string; muted: boolean; paused: boolean; done: () => void };
const heard = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { heard: Heard[] }).heard.map(({ src, muted, paused }) => ({
      track: src.split("/").pop(),
      muted,
      paused,
    })),
  );
/** `Audio` writes down its starts, and ends only when `finish` says so. */
async function stubAudio(page: Page) {
  await page.addInitScript(() => {
    const list: Heard[] = [];
    (window as unknown as { heard: Heard[] }).heard = list;
    HTMLMediaElement.prototype.play = async function (this: HTMLMediaElement) {
      const now: Heard = {
        src: this.src,
        muted: this.muted,
        paused: false,
        done: () => {
          now.paused = true;
          this.dispatchEvent(new Event("ended"));
        },
      };
      this.addEventListener("pause", () => (now.paused = true), { once: true });
      await Promise.resolve();
      if (!now.paused) list.push(now);
    };
    HTMLMediaElement.prototype.pause = function (this: HTMLMediaElement) {
      this.dispatchEvent(new Event("pause"));
    };
  });
}

const settingsOf = async (f: InvitedFamily) =>
  (
    await f.w.wedding.founderClient
      .from("invite_settings")
      .select("wedding_music, party_music, save_the_date_music")
      .eq("wedding_id", f.w.weddingId)
      .maybeSingle()
  ).data;

test("a guest: silence until Apri, then the track with the opening, a button to turn it off that goes away at the end", async ({
  page,
  baseURL,
}) => {
  const f = await seedInvited({ names: ["Anna", "Luca"] });
  await chooseLook(f.w, { wedding_music: "canone" });
  await stubAudio(page);
  // One quality, never given up: with software WebGL (CI) the still card, silent, would come in place of the animation.
  // And nothing is drawn: on a slow machine the shadows alone hold the page for longer than the test. The states, the
  // clock and the buttons are the real ones; how the scene looks is asked in inviti.scene.desktop.
  await page.addInitScript(() => {
    (window as unknown as { r2yInviteQuality: object }).r2yInviteQuality = {
      density: 1,
      bloom: false,
    };
    const gl = WebGL2RenderingContext.prototype;
    gl.drawArrays = gl.drawElements = gl.drawArraysInstanced = gl.drawElementsInstanced = () => {};
  });
  const problems = watchProblems(page);
  const requests = recordRequests(page);
  await openAsGuest(page, f.link.path);
  const layer = await hydratedLayer(page);
  const off = layer.getByRole("button", { name: "Spegni la musica" });
  await expect(off).toBeVisible();
  expect(await heard(page)).toEqual([]);
  expect(await smallTargets(page, "[data-invite-layer]")).toEqual([]);
  const found = await axeFindings(page, { include: "[data-invite-layer]" });
  expect(found, describeFindings(found)).toEqual([]);

  // off and on again before opening
  const on = layer.getByRole("button", { name: "Accendi la musica" });
  await off.click();
  await on.click();
  await layer.getByRole("button", { name: "Apri" }).click();
  await expect
    .poll(async () => (await heard(page)).at(-1), { timeout: 45_000 })
    .toMatchObject({ track: "canone.m4a", muted: false });
  await expect(layer).toHaveAttribute("data-phase", "open", { timeout: 60_000 });
  await page.evaluate(() => (window as unknown as { heard: Heard[] }).heard.at(-1)!.done());
  await expect(layer.locator('[data-part="music"]')).toHaveCount(0);
  await expect(layer.getByRole("button", { name: "Rispondi" })).toBeVisible();
  expect(requests.outside(baseURL!)).toEqual([]);
  expect(problems).toEqual([]);
});

test("a guest of a couple that chose none, or with reduced motion: no button, no file asked for", async ({
  page,
}) => {
  const f = await seedInvited({ names: ["Anna"] });
  await stubAudio(page);
  const requests = recordRequests(page);
  const none = async () => {
    const layer = await hydratedLayer(page);
    await expect(layer.locator('[data-part="music"]')).toHaveCount(0);
    expect(requests.urls.filter((u) => u.includes("/musica/"))).toEqual([]);
  };
  await openAsGuest(page, f.link.path);
  await none();
  await chooseLook(f.w, { wedding_music: "wagner" });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openAsGuest(page, f.link.path);
  await none();
});

test("the file of a track is there for who has no session, in parts too, and may be kept by the browser", async ({
  request,
}) => {
  const whole = await request.get("/musica/canone.m4a", { maxRedirects: 0 });
  expect(whole.status()).toBe(200);
  expect(whole.headers()["content-type"]).toMatch(/^audio\//);
  expect(whole.headers()["cache-control"]).not.toContain("no-store");
  expect((await whole.body()).length).toBeGreaterThan(100_000);
  // Safari plays nothing from a server that does not answer to this
  const part = await request.get("/musica/canone.m4a", { headers: { range: "bytes=0-1" } });
  expect([part.status(), (await part.body()).length]).toEqual([206, 2]);
});

test("the couple: listen without choosing, one track for each use, saved at once, Annulla; 320 px, 44 px, axe", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await stubAudio(page);
  const f = await seedInvited({ names: ["Anna", "Luca"] });
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  await page.goto("/invitati");
  await page.getByRole("heading", { level: 1, name: "Invitati" }).waitFor();
  const tab = page.getByTestId("invites-tab");
  await expect(async () => {
    await page.getByRole("tab", { name: "Inviti" }).click();
    await expect(tab).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  const music = tab.getByRole("region", { name: "Musica" });
  await expect(music.getByRole("radio")).toHaveCount(7);
  await expect(music.getByRole("radio", { name: "Nessuna musica" })).toBeChecked();

  await music.getByRole("button", { name: "Ascolta Canone, Pachelbel" }).click();
  await expect(music.getByRole("button", { name: "Ferma Canone, Pachelbel" })).toBeVisible();
  await music.getByRole("button", { name: "Ascolta Primo ballo, valzer lento" }).click();
  await expect(music.getByRole("button", { name: /^Ferma/ })).toHaveCount(1);
  expect((await heard(page)).map((h) => [h.track, h.paused])).toEqual([
    ["canone.m4a", true],
    ["primo-ballo.m4a", false],
  ]);
  await music.getByRole("button", { name: "Ferma Primo ballo, valzer lento" }).click();
  await expect(music.getByRole("button", { name: /^Ferma/ })).toHaveCount(0);
  await expect(music.getByRole("radio", { name: "Nessuna musica" })).toBeChecked();

  await music.getByText("La promessa").click();
  await expect.poll(async () => (await settingsOf(f))?.wedding_music).toBe("promessa");
  await page
    .getByRole("region", { name: /Notifications/ })
    .getByRole("button", { name: "Annulla" })
    .first()
    .click();
  await expect.poll(async () => (await settingsOf(f))?.wedding_music).toBeNull();
  await music.getByText("La promessa").click();
  await expect.poll(async () => (await settingsOf(f))?.wedding_music).toBe("promessa");

  await tab
    .getByRole("radiogroup", { name: "Invito per" })
    .getByText("Party", { exact: true })
    .click();
  await expect(music.getByRole("radio", { name: "Nessuna musica" })).toBeChecked();
  await music.getByText("Viva gli sposi").click();
  await expect.poll(async () => (await settingsOf(f))?.party_music).toBe("viva-gli-sposi");

  const own = page.viewportSize()!;
  for (const width of [320, own.width]) {
    await page.setViewportSize({ width, height: own.height });
    await noSidewaysScroll(page);
    expect(await smallTargets(page, '[data-testid="music-picker"]')).toEqual([]);
    const found = await axeFindings(page, { include: '[data-testid="music-picker"]' });
    expect(found, describeFindings(found)).toEqual([]);
  }

  // the save the date has its own, in its sheet
  await page
    .getByTestId("std-entry")
    .getByRole("button", { name: "Prepara il save the date" })
    .click();
  const sheet = page.getByTestId("save-the-date");
  const picker = sheet.getByRole("radiogroup", { name: "Musica" });
  await expect(picker.getByRole("radio", { name: "Nessuna musica" })).toBeChecked();
  await picker.getByText("Mendelssohn").click();
  await expect
    .poll(async () => settingsOf(f))
    .toEqual({
      wedding_music: "promessa",
      party_music: "viva-gli-sposi",
      save_the_date_music: "mendelssohn",
    });
  // the notice is under the sheet's veil, where a tap closes the sheet: no Annulla there, the list is the way back
  const notice = page.getByRole("region", { name: /Notifications/ }).getByRole("listitem");
  await expect(notice.first()).toContainText("Salvato");
  await expect(notice.first().getByRole("button", { name: "Annulla" })).toHaveCount(0);
  await picker.getByText("Nessuna musica").click();
  await expect.poll(async () => (await settingsOf(f))?.save_the_date_music).toBeNull();
  await page.setViewportSize({ width: 320, height: own.height });
  await noSidewaysScroll(page);
  expect(await smallTargets(page, '[data-testid="save-the-date"]')).toEqual([]);
});

test("the video in chat has the track of its event inside; without a choice it has no sound", async ({
  page,
}) => {
  await phone(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const f = await seedInvited({ names: ["Anna", "Luca"], sent: false });
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  // the party's is not the one of this invitation
  await chooseLook(f.w, { party_music: "wagner" });
  for (const track of [null, "canone"]) {
    if (track) await chooseLook(f.w, { wedding_music: track });
    const requests = recordRequests(page);
    await page.goto("/invitati");
    await expect(page.getByRole("button", { name: "Altro", exact: true })).toBeVisible();
    const sheet = await openInviteSheet(page, "Famiglia Esempio");
    await videoReady(sheet);
    await sheet.getByRole("button", { name: "Manda l'invito", exact: true }).click();
    const left = await lastShared(page, 1);
    expectVideo(left);
    expect(left.files[0]!.sound).toBe(track !== null);
    expect(
      requests.urls.filter((u) => u.includes("/musica/")).map((u) => new URL(u).pathname),
    ).toEqual(track ? [`/musica/${track}.m4a`] : []);
  }
});
