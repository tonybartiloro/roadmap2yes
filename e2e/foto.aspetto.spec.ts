/**
 * QA T10 (FEAT-2026-035): axe (WCAG 2.2 AA) and alignment within 1 px on every new page, at 320, 390, 1024, 1280 and
 * 1680 px, light and dark. `FOTO_SHOTS=<folder>` also saves a picture of each state, for a look by eye.
 */
import type { Locator, Page } from "@playwright/test";
import { axeFindings, describeFindings } from "./support/axe";
import { setNow } from "./support/clock";
import { expect, test } from "./support/fixtures";
import { owned, tapOwned } from "./support/hydration";
import * as foto from "./support/photos";
import { addMoments, showProgramme } from "./support/programma";
import { addGuest, addGuestGroup, addRsvpLink, romeDate, submitRsvp } from "./support/seed";

test.describe.configure({ timeout: 420_000 });

const WIDTHS = [320, 390, 1024, 1280, 1680];
const SCHEMES = ["light", "dark"] as const;
const SHOTS = process.env["FOTO_SHOTS"];

type Box = { x: number; y: number; width: number; height: number };

async function boxes(locator: Locator): Promise<Box[]> {
  const all = await locator.filter({ visible: true }).all();
  const found = await Promise.all(all.map((one) => one.boundingBox()));
  // what is only for screen readers takes no room
  return found.filter((b): b is Box => b !== null && b.width > 4 && b.height > 4);
}

const spread = (values: number[]) => Math.max(...values) - Math.min(...values);

/** The boxes make `columns` columns: inside one, every left and every right edge is the same. */
async function sameEdges(locator: Locator, columns: number, what: string) {
  await expect(async () => {
    const found = await boxes(locator);
    expect(found.length, what).toBeGreaterThanOrEqual(columns);
    const groups: Box[][] = [];
    for (const box of [...found].sort((a, b) => a.x - b.x)) {
      const last = groups.at(-1);
      if (last && box.x - last[0]!.x < 40) last.push(box);
      else groups.push([box]);
    }
    expect(groups.length, `${what}: columns`).toBe(columns);
    for (const group of groups) {
      expect(spread(group.map((b) => b.x)), `${what}: left edges`).toBeLessThanOrEqual(1);
      expect(spread(group.map((b) => b.x + b.width)), `${what}: right edges`).toBeLessThanOrEqual(
        1,
      );
    }
    if (columns > 1) {
      expect(
        spread(groups.map((g) => Math.min(...g.map((b) => b.y)))),
        `${what}: tops of the columns`,
      ).toBeLessThanOrEqual(1);
    }
  }).toPass({ timeout: 10_000 });
}

/** Controls side by side: same top and height (or, with `middle`, same middle line). */
async function sameRow(locators: Locator[], what: string, by: "edges" | "middle" = "edges") {
  await expect(async () => {
    const found = (await Promise.all(locators.map((l) => boxes(l)))).map((b) => b[0]!);
    if (by === "middle") {
      expect(spread(found.map((b) => b.y + b.height / 2)), what).toBeLessThanOrEqual(1);
    } else {
      expect(spread(found.map((b) => b.y)), `${what}: tops`).toBeLessThanOrEqual(1);
      expect(spread(found.map((b) => b.height)), `${what}: heights`).toBeLessThanOrEqual(1);
    }
  }).toPass({ timeout: 10_000 });
}

/** Nothing pushes the page sideways, and no control, card or picture ends outside the screen. */
async function insideScreen(page: Page, what: string) {
  await expect(async () => {
    const out = await page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      const scroll = document.documentElement.scrollWidth - width;
      const names = [
        ...document.querySelectorAll(
          "main :is(button, a, input, select, img, section, h1, h2, h3, p)",
        ),
      ]
        .filter((el) => {
          const box = el.getBoundingClientRect();
          return box.width > 4 && box.height > 4 && (box.left < -1 || box.right > width + 1);
        })
        .map((el) => `${el.tagName} ${(el.textContent ?? "").trim().slice(0, 40)}`);
      return scroll > 0 ? [`page wider by ${scroll}px`, ...names] : names;
    });
    expect(out, what).toEqual([]);
  }).toPass({ timeout: 10_000 });
}

/**
 * As `animationsDone`, but an animation that has ended and only keeps its last frame does not move: on the personal
 * page the buttons keep theirs for good.
 */
async function settled(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
  await expect
    .poll(() =>
      page.evaluate(
        () => document.getAnimations().filter((a) => a.playState !== "finished").length,
      ),
    )
    .toBe(0);
}

async function axe(page: Page, what: string) {
  await settled(page);
  const findings = await axeFindings(page);
  expect.soft(findings, `${what}: ${describeFindings(findings)}`).toEqual([]);
}

async function sweep(
  page: Page,
  name: string,
  check: (width: number) => Promise<void>,
  options: { axeAt?: number[]; widths?: number[] } = {},
) {
  const axeAt = options.axeAt ?? [390, 1280];
  for (const width of options.widths ?? WIDTHS) {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    for (const scheme of SCHEMES) {
      await page.emulateMedia({ colorScheme: scheme });
      await settled(page);
      const what = `${name} ${width} ${scheme}`;
      await insideScreen(page, what);
      await check(width);
      if (axeAt.includes(width) || (width === 320 && scheme === "dark")) await axe(page, what);
      if (SHOTS) {
        await page.screenshot({ path: `${SHOTS}/${name}-${width}-${scheme}.png`, fullPage: true });
      }
    }
  }
}

const guestColumn = (page: Page) => page.locator("main > *");

test.beforeEach(async () => {
  await foto.resetStandIn();
});

test("the couple's pages: options, guides, photos, Home", async ({ browser, baseURL }) => {
  const w = await foto.photoWedding(0);
  const couple = await foto.coupleSession(browser, baseURL!, w);
  const { page } = couple;

  // nothing connected yet
  await page.goto("/altro/foto-ospiti");
  await expect(page.getByRole("heading", { name: "Raccolta spenta" })).toBeVisible();
  const cards = page.locator("main section[aria-labelledby]");
  await sweep(page, "opzioni-vuota", (width) => sameEdges(cards, width < 1280 ? 1 : 2, "cards"));

  for (const [kind, button] of [
    ["drive", "Collega con Google"],
    ["backblaze", "Collega Backblaze"],
  ] as const) {
    await page.goto(`/altro/foto-ospiti/${kind}`);
    await expect(page.getByRole("button", { name: button })).toBeVisible();
    await sweep(page, `guida-${kind}`, async () => {});
  }

  // the app was published again while the guide was open: Next answers that it does not know the write
  await page.goto("/altro/foto-ospiti/drive");
  await owned(page.getByRole("button", { name: "Collega con Google" }));
  await page.route("**/altro/foto-ospiti/drive", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 404,
          headers: { "x-nextjs-action-not-found": "1", "content-type": "text/plain" },
          body: "Server action not found.",
        })
      : route.fallback(),
  );
  await page.locator("main #client-id").fill("123.apps.googleusercontent.com");
  await page.locator("main #client-secret").fill("finto-secret");
  await page.locator("main #access-code").fill("0000");
  await page.getByRole("button", { name: "Collega con Google" }).click();
  await expect(page.locator("form").getByRole("alert")).toContainText("L’app si è aggiornata");
  await expect(page.locator("main #client-id")).toHaveValue("123.apps.googleusercontent.com");
  // the message says to show the secret and copy it: hidden letters would be copied as dots
  const secret = page.locator("main #client-secret");
  await expect(secret).toHaveCSS("-webkit-text-security", "disc");
  await page.getByRole("button", { name: "Mostra Client secret" }).click();
  await expect(secret).toHaveCSS("-webkit-text-security", "none");
  await expect(secret).toHaveValue("finto-secret");
  await sweep(page, "guida-pagina-vecchia", async () => {});
  await page.unroute("**/altro/foto-ospiti/drive");

  await foto.connectDrive(page, w);
  await sweep(page, "prova-collegamento", async () => {});
  await foto.connectB2(page, w);
  const path = await foto.switchOn(w);

  await page.goto("/invitati/foto");
  // In <main>: while the page streams in, React can still hold a hidden copy of the server HTML
  // (`<div hidden id="S:n">`), which a test id also matches. Nobody sees two.
  await expect(page.getByRole("main").getByTestId("photos-screen")).toBeVisible();
  await sweep(page, "foto-senza-file", async () => {});

  const guest = await foto.openSession(browser, baseURL!);
  await foto.join(guest.page, path, "Massimiliano Della Valle Grande");
  await foto
    .input(guest.page)
    .setInputFiles([
      foto.picture("uno.png", 40_000, 0),
      foto.picture("due.png", 50_000, 1),
      foto.video("tre.mp4"),
      foto.picture("quattro.png", 45_000, 2),
      foto.picture("cinque.png", 45_500, 3),
    ]);
  await expect(foto.arrivedNote(guest.page, 5)).toBeVisible({ timeout: 60_000 });
  await foto.trialPath(w);

  await page.goto("/altro/foto-ospiti");
  await expect(page.getByTestId("photo-address").first()).toBeVisible();
  await sweep(page, "opzioni", (width) => sameEdges(cards, width < 1280 ? 1 : 2, "cards"));
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 390, height: 844 });
  await tapOwned(page.getByRole("button", { name: "Elimina tutte le foto e i video" }));
  await axe(page, "opzioni, elimina tutto");
  await page.keyboard.press("Escape");
  await page.locator("li[data-kind=drive]").getByRole("button", { name: "Scollega" }).click();
  await axe(page, "opzioni, scollega");
  await page.keyboard.press("Escape");

  await page.goto("/invitati/foto");
  const tiles = page.getByRole("list", { name: "File ricevuti" }).getByRole("button");
  await expect(tiles).toHaveCount(5);
  await owned(tiles.first());
  const left = page.locator('main [data-testid="photos-screen"] > div.grid > div').first();
  await sweep(page, "foto", async (width) => {
    await sameEdges(left.locator(":scope > *"), 1, "left column");
    const status = page.getByRole("region", { name: "La raccolta" });
    if (width >= 1024) {
      await expect(async () => {
        const [a] = await boxes(status);
        const [side] = await boxes(
          page.locator('main [data-testid="photos-screen"] > div.grid > :nth-child(2)'),
        );
        expect(Math.abs(a!.y - side!.y), "tops of the two columns").toBeLessThanOrEqual(1);
        const [qr] = await boxes(page.locator("section[aria-labelledby=foto-qr]"));
        const [head] = await boxes(left);
        if (Math.abs(qr!.y - a!.y) <= 1) {
          expect(Math.abs(qr!.height - a!.height), "state and QR cards").toBeLessThanOrEqual(1);
          expect(Math.abs(qr!.x + qr!.width - head!.x - head!.width)).toBeLessThanOrEqual(1);
        } else {
          expect(Math.abs(qr!.x - a!.x), "state and QR cards").toBeLessThanOrEqual(1);
          expect(Math.abs(qr!.width - a!.width), "state and QR cards").toBeLessThanOrEqual(1);
        }
      }).toPass({ timeout: 10_000 });
      await sameRow(
        ["Scarica", "Apri"].map((name) => page.getByRole("link", { name, exact: true })),
        "download and open",
      );
    }
    await sameRow(
      [
        page.getByRole("button", { name: "Tutte", exact: true }),
        page.getByRole("button", { name: "Foto", exact: true }),
        page.getByRole("button", { name: "Video", exact: true }),
      ],
      "filters",
    );
  });

  // QA-3: the two actions about who sent a file start on the same edge, also with a long name
  await page.emulateMedia({ colorScheme: "light" });
  for (const width of [1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await tiles.first().click();
    await expect(async () => {
      const found = await boxes(page.getByRole("button", { name: /^(Correggi il nome|Blocca )/ }));
      expect(found.length, "actions on the uploader").toBe(2);
      expect(spread(found.map((b) => b.x)), `left edges at ${width}`).toBeLessThanOrEqual(1);
    }).toPass({ timeout: 10_000 });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/foto-dettaglio-${width}.png` });
    await page.reload();
    await owned(tiles.first());
  }

  // selection, the QR sheet and the file sheet of the phone
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 320, height: 700 });
  await page.getByRole("button", { name: "Seleziona" }).click();
  await tiles.first().click();
  await insideScreen(page, "selection at 320");
  await axe(page, "selection at 320");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/foto-selezione-320.png` });
  await page.getByRole("button", { name: "Esci dalla selezione" }).click();
  await tiles.first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await axe(page, "file sheet");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/foto-foglio-file-320.png` });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Il QR", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await axe(page, "QR sheet");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/foto-foglio-qr-320.png` });
  await page.keyboard.press("Escape");

  await page.goto("/");
  const card = page.getByRole("region", { name: "Foto degli ospiti" });
  await expect(card).toBeVisible();
  await sweep(page, "home", async () => {
    await sameEdges(card.locator("xpath=..").locator(":scope > *"), 1, "column of the card");
    await sameRow(
      [
        card.getByRole("link", { name: "Guarda le foto" }),
        card.getByRole("button", { name: "Mostra il QR" }),
      ],
      "card buttons",
    ).catch(async () => {
      // stacked on a narrow card: then both take the whole width
      const found = await boxes(card.locator(":is(a, button)"));
      expect(spread(found.map((b) => b.width)), "stacked buttons").toBeLessThanOrEqual(1);
    });
  });

  await guest.context.close();
  await couple.context.close();
});

test("the guest's page: first visit, own files, viewer, closed states", async ({
  browser,
  baseURL,
}) => {
  const w = await foto.photoWedding(0);
  await foto.connect(browser, baseURL!, w, ["b2"]);
  const path = await foto.switchOn(w);
  const { context, page } = await foto.openSession(browser, baseURL!);
  const column = guestColumn(page);
  const aligned = () => sameEdges(column, 1, "guest column");

  await page.goto(path);
  await expect(page.getByRole("heading", { name: "Prima di caricare" })).toBeVisible();
  await sweep(page, "ospite-primo", aligned);

  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 390, height: 844 });
  await foto.join(page, path, "Anna");
  await sweep(page, "ospite-vuoto", aligned);
  await page.setViewportSize({ width: 390, height: 844 });
  await foto
    .input(page)
    .setInputFiles([
      foto.picture("uno.png", 40_000, 0),
      foto.video("due.mp4"),
      foto.picture("un nome di file molto ma molto lungo che non finisce.png", 16_000_000, 1),
    ]);
  await expect(foto.arrivedNote(page, 2)).toBeVisible({ timeout: 60_000 });
  await expect(foto.ownTiles(page)).toHaveCount(2);
  await sweep(page, "ospite", async (width) => {
    await aligned();
    // QA-2: why a file did not go has the whole row, not a column beside the picture
    await expect(async () => {
      const row = page.locator("main li", { hasText: "il massimo è" });
      const [whole] = await boxes(row);
      const [why] = await boxes(row.locator("p").last());
      expect(why!.width, "reason of a refused file").toBeGreaterThanOrEqual(whole!.width - 25);
    }).toPass({ timeout: 10_000 });
    // QA-4: the words of the header's link end where the cards end
    if (width >= 1024) {
      await expect(async () => {
        const [words] = await boxes(
          page.getByRole("button", { name: "Cambia nome e informazioni" }),
        );
        const [card] = await boxes(page.locator("main > header"));
        // the button's padding is 20 px
        expect(Math.abs(words!.x + words!.width - 20 - card!.x - card!.width)).toBeLessThanOrEqual(
          1,
        );
      }).toPass({ timeout: 10_000 });
    }
  });

  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 320, height: 700 });
  await page.getByRole("button", { name: /^Il tuo video, / }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  // QA-1: one sentence only, clear of the two arrows
  const said = page.getByRole("dialog").getByText(/è arrivat/);
  await expect(said).toHaveCount(1);
  const room = await said.evaluate((p) => {
    const style = getComputedStyle(p);
    return [parseFloat(style.paddingLeft), parseFloat(style.paddingRight)];
  });
  expect(Math.min(...room), "room for the arrows").toBeGreaterThanOrEqual(60);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ospite-visore-video-320.png` });
  await axe(page, "viewer");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ospite-visore-320.png` });
  await page.getByRole("button", { name: "Elimina", exact: true }).click();
  await axe(page, "viewer, confirm");
  await page.getByRole("button", { name: "Annulla" }).click();
  await page.getByRole("button", { name: "Chiudi" }).click();
  await page.getByRole("button", { name: "Informazioni e nome" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await axe(page, "information");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ospite-informazioni-320.png` });
  await page.keyboard.press("Escape");

  // stopped with own files, then closed and not open without any
  await foto.saveFields(w, { stopped: true });
  await page.goto(path);
  await expect(page.getByText("Per ora non si può caricare").first()).toBeVisible();
  await sweep(page, "ospite-fermo", aligned);
  await foto.saveFields(w, { stopped: false });

  const other = await foto.openSession(browser, baseURL!);
  await setNow(other.context, baseURL!, `${romeDate(40)}T10:00:00Z`);
  await other.page.goto(path);
  await expect(other.page.getByRole("heading", { name: "La raccolta è chiusa" })).toBeVisible();
  await sweep(other.page, "ospite-chiusa", () => sameEdges(guestColumn(other.page), 1, "closed"));
  await setNow(other.context, baseURL!, `${romeDate(-10)}T10:00:00Z`);
  await other.page.goto(path);
  await expect(other.page.getByRole("heading", { name: /^Potrai caricare/ })).toBeVisible();
  await sweep(other.page, "ospite-non-aperta", () =>
    sameEdges(guestColumn(other.page), 1, "not open"),
  );
  await other.context.close();
  await context.close();
});

// ------------------------------------------------------------------------- release 2 (G10): the new screens

const NEW = { widths: [320, 390, 768, 1024, 1440], axeAt: [390, 1440] };

/** Icon at the left of its words, on the same line, in every button and link that has both. */
async function oneRow(page: Page, what: string) {
  await expect(async () => {
    const wrong = await page.evaluate(() =>
      [...document.querySelectorAll("button, a, [role=alertdialog] button")].flatMap((el) => {
        const icon = el.querySelector(":scope > svg");
        const words = [...el.childNodes].find(
          (n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() !== "",
        );
        if (!icon || !words || (el as HTMLElement).offsetParent === null) return [];
        const i = icon.getBoundingClientRect();
        if (i.width < 4) return [];
        const range = document.createRange();
        range.selectNodeContents(words);
        const lines = [...range.getClientRects()];
        const w = range.getBoundingClientRect();
        const off = Math.abs(i.top + i.height / 2 - (w.top + w.height / 2));
        return off > 2 || i.right > w.left + 1 || lines.length > 1
          ? [`${el.textContent!.trim()}: ${off.toFixed(1)}px, ${lines.length} lines`]
          : [];
      }),
    );
    expect(wrong, what).toEqual([]);
  }).toPass({ timeout: 10_000 });
}

/** Everything given starts on the same left edge. */
async function sameLeft(locators: Locator[], what: string) {
  await expect(async () => {
    const found = (await Promise.all(locators.map((l) => boxes(l)))).map((b) => b[0]!);
    expect(spread(found.map((b) => b.x)), what).toBeLessThanOrEqual(1);
  }).toPass({ timeout: 10_000 });
}

async function still(page: Page, what: string, width = 320) {
  for (const scheme of SCHEMES) {
    await page.setViewportSize({ width, height: 700 });
    await page.emulateMedia({ colorScheme: scheme });
    await settled(page);
    await axe(page, `${what} ${width} ${scheme}`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${what}-${width}-${scheme}.png` });
  }
  await page.emulateMedia({ colorScheme: "light" });
}

test("release 2: gallery, viewer, report, Da decidere, Chi le vede", async ({
  browser,
  baseURL,
}) => {
  const w = await foto.photoWedding(0);
  await foto.connect(browser, baseURL!, w, ["drive"]);
  const path = await foto.switchOn(w, { gallery: true });
  const anna = await foto.openSession(browser, baseURL!);
  await foto.join(anna.page, path, "Massimiliano Della Valle Grande");
  await foto
    .input(anna.page)
    .setInputFiles([
      foto.picture("uno.png", 40_000, 0),
      foto.picture("due.png", 41_000, 1),
      foto.video("tre.mp4"),
      foto.picture("quattro.png", 42_000, 2),
      foto.picture("cinque.png", 43_000, 3),
      foto.picture("sei.png", 44_000, 0),
      foto.picture("sette.png", 45_000, 1),
    ]);
  await expect(foto.arrivedNote(anna.page, 7)).toBeVisible({ timeout: 90_000 });

  const guest = await foto.openSession(browser, baseURL!);
  const { page } = guest;
  await page.goto(path);
  await expect(page.getByRole("button", { name: "Voglio solo guardare" })).toBeVisible();
  await sweep(page, "uscita2-primo", () => sameEdges(guestColumn(page), 1, "first visit"), NEW);
  await page.setViewportSize({ width: 390, height: 844 });
  await tapOwned(page.getByRole("button", { name: "Voglio solo guardare" }));
  const gallery = page.locator("section[aria-labelledby=galleria]");
  const cells = gallery.locator("ul").first().locator("li");
  await expect(cells).toHaveCount(7);
  await sweep(
    page,
    "uscita2-galleria",
    async (width) => {
      await sameEdges(cells, width < 640 ? 3 : width < 1024 ? 4 : 6, "grid");
      await sameLeft(
        [
          page.getByRole("heading", { name: "Le foto di tutti" }),
          gallery.getByRole("group", { name: "Quali foto" }),
          gallery.getByRole("heading", { level: 3 }).first(),
          gallery.locator("ul").first(),
        ].slice(0, width < 1024 ? 4 : 1),
        "left edge of the gallery",
      );
      await sameRow(
        ["Tutte", "Le mie"].map((name) => page.getByRole("button", { name, exact: true })),
        "Tutte and Le mie",
      );
      await oneRow(page, `gallery ${width}`);
    },
    NEW,
  );

  // the floating button never covers the last row
  await page.setViewportSize({ width: 320, height: 500 });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const floating = page.getByRole("button", { name: "Aggiungi foto", exact: true });
  await expect(floating).toBeVisible();
  await expect(async () => {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const [button] = await boxes(floating);
    const last = await cells.last().boundingBox();
    expect(last!.y + last!.height, "last row above the floating button").toBeLessThanOrEqual(
      button!.y + 1,
    );
  }).toPass({ timeout: 10_000 });

  await page.setViewportSize({ width: 390, height: 844 });
  await cells.locator('button[aria-label^="Foto di"]').first().click();
  const viewer = page.getByRole("dialog");
  await sweep(
    page,
    "uscita2-visore",
    async (width) => {
      await sameRow(
        [
          viewer.getByRole("link", { name: "Salva" }),
          viewer.getByRole("button", { name: "Chiedi di toglierla" }),
        ],
        "save and report",
      );
      await oneRow(page, `viewer ${width}`);
    },
    { ...NEW, axeAt: [390] },
  );
  await page.setViewportSize({ width: 320, height: 700 });
  await viewer.getByRole("button", { name: "Chiedi di toglierla" }).click();
  await insideScreen(page, "report question at 320");
  await still(page, "uscita2-conferma");
  await page.getByRole("button", { name: "Sì, chiedi di toglierla" }).click();
  await expect(page.getByText("Fatto: non la vede più nessuno.")).toBeVisible();
  await still(page, "uscita2-fatto");

  const couple = await foto.coupleSession(browser, baseURL!, w);
  await couple.page.goto("/altro/foto-ospiti");
  const card = couple.page.locator("section[aria-labelledby=chi]");
  await expect(card).toBeVisible();
  await sweep(
    couple.page,
    "uscita2-opzioni",
    async () => {
      await expect(async () => {
        const switches = await boxes(card.getByRole("switch"));
        expect(switches.length).toBe(3);
        expect(
          spread(switches.map((b) => b.x + b.width)),
          "switches on one right edge",
        ).toBeLessThanOrEqual(1);
      }).toPass({ timeout: 10_000 });
      await sameEdges(card.getByRole("group").getByRole("button"), 1, "until choices");
    },
    NEW,
  );

  await couple.page.goto("/invitati/foto?tipo=da-decidere");
  const list = couple.page.getByRole("list", { name: "File ricevuti" }).getByRole("button");
  await expect(list).toHaveCount(1);
  await owned(list.first());
  await sweep(
    couple.page,
    "uscita2-da-decidere",
    async (width) => {
      if (width >= 1024) {
        await sameRow(
          [
            couple.page.getByRole("button", { name: "Rimettila" }),
            couple.page.getByRole("button", { name: "Elimina", exact: true }),
          ],
          "put back and delete",
        );
        await sameRow(
          ["Scarica", "Apri"].map((name) => couple.page.getByRole("link", { name, exact: true })),
          "download and open",
        );
      }
      await oneRow(couple.page, `to decide ${width}`);
    },
    // 1366: a common laptop, where the QR card stands narrowest beside the open file (QA3-1)
    { ...NEW, widths: [...NEW.widths, 1366] },
  );
  await couple.page.setViewportSize({ width: 320, height: 700 });
  await couple.page.getByRole("button", { name: "Seleziona" }).click();
  await list.first().click();
  await sameRow(
    ["Nascondi", "Mostra", "Elimina"].map((name) =>
      couple.page.getByRole("button", { name, exact: true }),
    ),
    "selection commands",
  );
  await insideScreen(couple.page, "selection at 320");
  await still(couple.page, "uscita2-selezione");

  await couple.page.goto("/");
  await expect(couple.page.getByText(/Hanno chiesto di togliere/)).toBeVisible();
  await sweep(couple.page, "uscita2-home", async () => {}, NEW);
  for (const s of [anna, guest, couple]) await s.context.close();
});

test("release 2: the card of the personal page and Chi sei?", async ({ browser, baseURL }) => {
  const w = await foto.photoWedding(200);
  await foto.connect(browser, baseURL!, w, ["b2"]);
  await foto.switchOn(w, { gallery: true });
  const groupId = await addGuestGroup(w, "Famiglia Esempio");
  const marta = await addGuest(w, { firstName: "Marta", groupId });
  const long = await addGuest(w, { firstName: "Massimiliano Della Valle Grande", groupId });
  const link = await addRsvpLink(w, { groupId });
  await addMoments(w, [{ starts: "11:00", title: "Cerimonia" }]);
  await showProgramme(w);
  await submitRsvp(link, [
    { id: marta, status: "yes" },
    { id: long, status: "yes" },
  ]);

  const phone = await foto.openSession(browser, baseURL!);
  const { page } = phone;
  await setNow(phone.context, baseURL!, `${romeDate(200)}T12:00:00Z`);
  await page.goto(link.path);
  const card = page.locator("#foto-video");
  await expect(card.getByRole("link", { name: "Apri foto e video" })).toBeVisible();
  await sweep(
    page,
    "uscita2-card",
    async (width) => {
      await expect(async () => {
        const [mine] = await boxes(card);
        const [above] = await boxes(page.getByTestId("programme"));
        const other = await page.getByTestId("programme").evaluate((el) => {
          const box = (el.closest("section") ?? el).getBoundingClientRect();
          return { x: box.x, width: box.width };
        });
        expect(above, "programme shown").toBeTruthy();
        expect(Math.abs(mine!.x - other.x), "left edge like the programme").toBeLessThanOrEqual(1);
        expect(Math.abs(mine!.width - other.width), "width like the programme").toBeLessThanOrEqual(
          1,
        );
      }).toPass({ timeout: 10_000 });
      await oneRow(page, `card ${width}`);
    },
    NEW,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await card.getByRole("link", { name: "Apri foto e video" }).click();
  await expect(page.getByRole("heading", { name: "Chi sei?" })).toBeVisible();
  await sweep(
    page,
    "uscita2-chi-sei",
    async () => {
      await sameEdges(page.locator("fieldset label"), 1, "the people");
      await sameEdges(guestColumn(page), 1, "who are you");
    },
    NEW,
  );
  await phone.context.close();
});

// ------------------------------------------------------------------------- release 3 (H7): the new screens

test("release 3: Cloudflare, Scarica tutto, the printed card", async ({ browser, baseURL }) => {
  const w = await foto.photoWedding(0);
  const couple = await foto.coupleSession(browser, baseURL!, w);
  const { page } = couple;

  await page.goto("/altro/foto-ospiti/cloudflare");
  await expect(page.getByRole("button", { name: "Collega Cloudflare" })).toBeVisible();
  await sweep(page, "uscita3-guida", async (width) => oneRow(page, `guide ${width}`), NEW);
  await foto.connectR2(page, w);
  await sweep(page, "uscita3-prova", async () => {}, NEW);
  const path = await foto.switchOn(w);
  await page.goto("/altro/foto-ospiti");
  await expect(page.locator("li[data-kind=r2]")).toContainText("Collegato");
  await sweep(page, "uscita3-opzioni", async () => {}, NEW);

  // the card, both formats and styles
  await page.goto("/invitati/foto/cartoncino");
  const preview = page.getByRole("img", { name: /^Anteprima del foglio A4/ });
  await expect(preview).toBeVisible();
  const choices = page.getByRole("button", { name: "Scarica il PDF" });
  await sweep(
    page,
    "uscita3-cartoncino",
    async (width) => {
      await expect(async () => {
        const [sheet] = await boxes(preview);
        const [button] = await boxes(choices);
        // computer: the choices beside the sheet; phone: the sheet first
        if (width >= 1024) expect(button!.x + button!.width).toBeLessThanOrEqual(sheet!.x);
        else expect(sheet!.y + sheet!.height).toBeLessThanOrEqual(button!.y);
      }).toPass({ timeout: 10_000 });
      await oneRow(page, `card ${width}`);
    },
    NEW,
  );

  // "Scarica tutto": nothing yet, then the folder, then the zip parts
  await page.goto("/invitati/foto/scarica");
  await expect(page.getByText("Non c’è ancora niente da scaricare.")).toBeVisible();
  await sweep(page, "uscita3-scarica-vuota", async () => {}, NEW);
  const guest = await foto.openSession(browser, baseURL!);
  await foto.join(guest.page, path, "Massimiliano Della Valle Grande");
  await foto.input(guest.page).setInputFiles([foto.picture("uno.png", 40_000, 0)]);
  await expect(foto.arrivedNote(guest.page, 1)).toBeVisible({ timeout: 60_000 });
  await guest.context.close();

  const column = page.locator("div.max-w-\\[720px\\] > div > *");
  await page.goto("/invitati/foto/scarica");
  await expect(page.getByRole("button", { name: "Scegli la cartella" })).toBeVisible();
  await sweep(
    page,
    "uscita3-scarica-cartella",
    async (width) => {
      await sameEdges(column.filter({ has: page.locator("*") }), 1, "download column");
      await oneRow(page, `folder ${width}`);
    },
    NEW,
  );

  await couple.context.addInitScript(() => {
    delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  });
  // a file gone: the part is incomplete, with the list of what is missing
  couple.traffic.gone = (bytes) => bytes === 40_000;
  await page.goto("/invitati/foto/scarica");
  const go = page.getByRole("button", { name: "Scarica il file zip" });
  await expect(go).toBeVisible();
  await sweep(page, "uscita3-scarica-zip", async (width) => oneRow(page, `zip ${width}`), NEW);
  await owned(go);
  await go.click();
  await expect(page.getByRole("region", { name: "1 file non scaricato" })).toBeVisible();
  await sweep(
    page,
    "uscita3-scarica-mancanti",
    async (width) => oneRow(page, `missing ${width}`),
    NEW,
  );

  const phone = await foto.coupleSession(browser, baseURL!, w, foto.PHONE);
  await phone.page.goto("/invitati/foto/scarica");
  await expect(phone.page.getByRole("heading", { name: /serve un computer/ })).toBeVisible();
  await sweep(
    phone.page,
    "uscita3-scarica-telefono",
    async (width) => oneRow(phone.page, `phone ${width}`),
    { widths: [320, 390, 768], axeAt: [390] },
  );
  await phone.context.close();
  await couple.context.close();
});
