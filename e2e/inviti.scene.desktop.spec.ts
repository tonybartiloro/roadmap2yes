/**
 * QA T14 (FEAT-2026-026, release 2): the six scenes on a desktop viewport, with the real engine (AC2, AC6).
 *
 * No pixel comparison. Per style: the engine comes (`data-invite="ready"`; a browser with no WebGL FAILS here, it does
 * not skip), the scene draws at three fixed instants through `window.r2yInvite.freeze(t)` (only there with `E2E_CLOCK`),
 * the stats say something was drawn, the readable text is the invitation's (names, phrase, couple, date, place), there is
 * no console error, and after the layer is closed the textures are back to zero.
 *
 * The quality governor is never in play: `holdQuality` fixes one quality (a CI machine with no GPU would otherwise give
 * up, as designed, before the first `freeze`), and the instant is the test's. An animation
 * that plays by itself to the end is in `inviti.public.mobile.spec.ts` (it accepts the still card when a software
 * renderer is too slow); here the hooks make the result the same on every machine.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";
import {
  chooseLook,
  hydratedLayer,
  layerOf,
  openAsGuest,
  seedInvited,
  watchProblems,
} from "./support/inviti";

// one after the other on one worker (a GPU or software renderer shared by six scenes), but a failure does not skip the rest
test.describe.configure({ mode: "default", timeout: 120_000 });

type Hooks = {
  freeze(t: number): void;
  stats(): {
    textures: number;
    geometries: number;
    drawCalls: number;
    quality: { density: number; bloom: boolean };
  } | null;
};
const hooks = (page: Page) =>
  page.evaluate(() => {
    const h = (window as unknown as { r2yInvite?: Hooks }).r2yInvite;
    return h ? Object.keys(h).sort() : null;
  });
const stats = (page: Page) =>
  page.evaluate(() => (window as unknown as { r2yInvite: Hooks }).r2yInvite.stats());
const freeze = (page: Page, t: number) =>
  page.evaluate((at) => (window as unknown as { r2yInvite: Hooks }).r2yInvite.freeze(at), t);

/** Before the page opens: one quality, never lowered and never given up. */
const holdQuality = (page: Page) =>
  page.addInitScript(() => {
    (window as unknown as { r2yInviteQuality: object }).r2yInviteQuality = {
      density: 1,
      bloom: true,
    };
  });

const SCENES = [
  { event: "wedding", style: "ceralacca", label: "Ceralacca", palette: 1 },
  { event: "wedding", style: "fioritura", label: "Fioritura", palette: 2 },
  { event: "wedding", style: "fedi", label: "Fedi", palette: 3 },
  { event: "party", style: "nero-oro", label: "Nero e oro", palette: 4 },
  { event: "party", style: "champagne", label: "Champagne", palette: 1 },
  { event: "party", style: "luci", label: "Luci in giardino", palette: 2 },
] as const;

for (const scene of SCENES) {
  test(`${scene.label} (${scene.event}, colours ${scene.palette}): draws at three instants, ends readable, no error, textures back to zero`, async ({
    page,
  }) => {
    const names = ["Anna", "Luca", "Sofia"];
    const f = await seedInvited({
      names,
      categories: { Sofia: "child" },
      ...(scene.event === "party" ? { partyOnly: names } : {}),
    });
    await chooseLook(
      f.w,
      scene.event === "wedding"
        ? { wedding_style: scene.style, wedding_palette: scene.palette, ceremony_time: "16:30" }
        : { party_style: scene.style, party_palette: scene.palette, party_time: "21:30" },
    );
    const problems = watchProblems(page);
    await holdQuality(page);
    await openAsGuest(page, f.link.path);
    const layer = await hydratedLayer(page);
    await expect(layer).toHaveAttribute("data-style", scene.style);
    // WebGL is a requirement of this file: the engine must be there, not given up
    await expect(layer, "the engine did not come (no WebGL?)").toHaveAttribute(
      "data-invite",
      "ready",
      { timeout: 60_000 },
    );
    expect(await hooks(page), "test hooks of the server with E2E_CLOCK").toEqual([
      "freeze",
      "stats",
    ]);

    const drawn: number[] = [];
    for (const t of [-1, 5, 40]) {
      await freeze(page, t);
      const s = await stats(page);
      expect(s, `stats at t=${t}`).not.toBeNull();
      expect(s!.drawCalls, `nothing drawn at t=${t}`).toBeGreaterThan(0);
      expect(s!.geometries).toBeGreaterThan(0);
      expect(s!.textures, `no texture at t=${t}`).toBeGreaterThan(0);
      drawn.push(s!.drawCalls);
    }
    expect((await stats(page))!.quality).toEqual({ density: 1, bloom: true });

    // the readable text of the invitation, the same the still card has
    const card = layer.locator('[data-part="card"]');
    await expect(card.locator('[data-part="names"]')).toHaveText("Anna, Luca e Sofia");
    await expect(card.locator("h2")).not.toHaveText(""); // the card is not drawn while closed: read from the DOM
    await expect(card).toContainText("Jolanda");
    await expect(card).toContainText("Tito");
    await expect(card).toContainText("Villa Aurora");
    await expect(card).toContainText(scene.event === "wedding" ? "ore 16.30" : /dalle 21\.30/i);
    const box = await layer.locator("canvas").boundingBox();
    expect(box, "a canvas in the layer").not.toBeNull();
    expect(box!.width).toBeGreaterThan(100);
    expect(box!.height).toBeGreaterThan(100);

    // closing the layer gives everything back
    await page.keyboard.press("Escape");
    await expect(layerOf(page)).toHaveCount(0);
    const after = await stats(page);
    expect(after?.textures, "textures after dispose").toBe(0);
    // one geometry is the compositor's full-screen quad, which three.js shares between its passes; what must not happen
    // is a scene that stays (dozens) or one that grows with every invitation shown
    expect(after?.geometries, "geometries after dispose").toBeLessThanOrEqual(1);
    expect(problems).toEqual([]);
    test.info().annotations.push({ type: "drawCalls", description: drawn.join(",") });
  });
}

test("showing the second invitation of a mixed family frees the first: textures do not pile up, no error", async ({
  page,
}) => {
  const f = await seedInvited({
    names: ["Anna", "Luca", "Marta", "Paolo"],
    partyOnly: ["Marta", "Paolo"],
  });
  const problems = watchProblems(page);
  await holdQuality(page);
  await openAsGuest(page, f.link.path);
  const layer = await hydratedLayer(page);
  await expect(layer).toHaveAttribute("data-invite", "ready", { timeout: 60_000 });
  await freeze(page, 5);
  const one = await stats(page);
  await layer.getByRole("button", { name: "Apri" }).click();
  await expect.poll(() => layer.getAttribute("data-phase")).toMatch(/^(opening|open|still)$/);
  await freeze(page, 40); // straight to the end: playing it takes minutes on a machine with no GPU
  await expect
    .poll(() => layer.getAttribute("data-phase"), { timeout: 60_000 })
    .toMatch(/^(open|still)$/);
  const also = layer.getByRole("link", { name: "Vedi anche l'invito al party" });
  await also.click();
  await expect(layer.locator('[data-part="names"]').first()).toHaveText("Marta e Paolo");
  await expect(layer).toHaveAttribute("data-invite", /^(ready|off)$/, { timeout: 60_000 });
  if ((await layer.getAttribute("data-invite")) === "ready") {
    await expect.poll(async () => (await stats(page))?.drawCalls ?? 0).toBeGreaterThan(0);
    const two = await stats(page);
    // the first scene's textures went with it: the second is a scene of its own, not both
    expect(two!.textures).toBeLessThanOrEqual(Math.max(one!.textures * 2, one!.textures + 40));
  }
  await page.keyboard.press("Escape");
  await expect(layerOf(page)).toHaveCount(0);
  expect((await stats(page))?.textures ?? 0).toBe(0);
  expect(problems).toEqual([]);
});
