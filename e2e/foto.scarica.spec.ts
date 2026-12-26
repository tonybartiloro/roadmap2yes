/**
 * QA H7 (FEAT-2026-035, release 3): Cloudflare, "Scarica tutto" and the printed card on the built app, with the
 * stand-in for the three services. The folder the couple would choose is the origin's own private folder. Chromium
 * only: Safari and the real services are not proven here. Invented data only.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";
import { owned, tapOwned } from "./support/hydration";
import * as foto from "./support/photos";

test.describe.configure({ timeout: 180_000 });

test.beforeEach(async () => {
  await foto.resetStandIn();
});

const sha = (data: Buffer) => createHash("sha256").update(data).digest("hex");

type Sent = ReturnType<typeof foto.picture>;

/** Content of each file as sent, as a sorted list of hashes: what must come back, byte for byte. */
const hashes = (files: Sent[]) => files.map((f) => sha(f.buffer)).sort();

/** One guest sends the files, in one go. */
async function send(browser: Browser, baseURL: string, path: string, name: string, files: Sent[]) {
  const guest = await foto.openSession(browser, baseURL);
  await foto.join(guest.page, path, name);
  await foto.input(guest.page).setInputFiles(files);
  await expect(foto.arrivedNote(guest.page, files.length)).toBeVisible({ timeout: 90_000 });
  await guest.context.close();
}

/** Some files on Google Drive, then Drive is full and the others go to Cloudflare. */
async function twoSpaces(
  browser: Browser,
  baseURL: string,
  onDrive: Sent[],
  onR2: Sent[],
  fields: Record<string, unknown> = {},
) {
  const w = await foto.photoWedding(0);
  await foto.connect(browser, baseURL, w, ["drive", "r2"]);
  const path = await foto.switchOn(w, fields);
  await send(browser, baseURL, path, "Anna", onDrive);
  await foto.fault({ at: "drive.session", status: 403, reason: "storageQuotaExceeded" });
  await send(browser, baseURL, path, "Luca", onR2);
  const kinds = new Map((await foto.serviceKinds(w)).map((s) => [s.id, s.kind]));
  const where = (await foto.photosOf(w)).map((r) => kinds.get(r.service_id!)).sort();
  expect(where).toEqual([...onDrive.map(() => "drive"), ...onR2.map(() => "r2")]);
  return { w, path };
}

/** A call of the browser that reads an original. */
const readsFile = (url: URL, method: string) =>
  method === "GET" &&
  (/\.r2\.cloudflarestorage\.com$|\.backblazeb2\.com$/.test(url.hostname) ||
    (url.hostname === "www.googleapis.com" && url.pathname.startsWith("/drive/v3/files/")));

const reads = (seen: string[]) =>
  new Set(
    seen.filter((s) => /^GET (\S+r2\.cloudflarestorage\.com|www\.googleapis\.com\/drive)/.test(s)),
  );

/** The window that chooses a folder gives the origin's private one. */
const useOwnFolder = () => {
  Object.defineProperty(window, "showDirectoryPicker", {
    configurable: true,
    value: async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle("scelta", { create: true }),
  });
};

/** What is in that folder: name, size and hash of the content. */
const folder = (page: Page) =>
  page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const chosen = await root.getDirectoryHandle("scelta", { create: true });
    const out: { name: string; bytes: number; hash: string; text: string }[] = [];
    const entries = (
      chosen as unknown as { values(): AsyncIterable<FileSystemFileHandle> }
    ).values();
    for await (const handle of entries) {
      const file = await handle.getFile();
      const data = await file.arrayBuffer();
      const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", data))]
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      out.push({
        name: handle.name,
        bytes: file.size,
        hash,
        text: handle.name.endsWith(".csv") ? await file.text() : "",
      });
    }
    return out;
  });

const NAME = /^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}_(Anna|Luca)_\d{4}\.(png|mp4)$/;

/** The key Google gave the browser must not stay anywhere a later script could read it. */
async function noGoogleKey(page: Page) {
  const kept = await page.evaluate(() =>
    JSON.stringify([
      document.documentElement.outerHTML,
      { ...localStorage },
      { ...sessionStorage },
    ]),
  );
  expect(kept).not.toContain("finto-access-");
}

test.describe("Cloudflare", () => {
  test("connect with the check, second in the order, gets the file when Drive is full; no key in any page", async ({
    browser,
    baseURL,
  }) => {
    const w = await foto.photoWedding(0);
    const couple = await foto.coupleSession(browser, baseURL!, w);
    const { page } = couple;
    const noKeys = async (what: string) => {
      const html = await page.content();
      for (const secret of [foto.STAND_IN.r2.key, foto.STAND_IN.r2.keyId]) {
        expect(html, what).not.toContain(secret);
      }
    };
    await foto.connectDrive(page, w);
    await foto.connectR2(page, w);
    for (const step of [
      "Le chiavi di Cloudflare",
      "Il browser manda un file di prova, in due parti",
      "Riletto, anche dal browser: è identico",
      "Cancellato davvero",
    ]) {
      await expect(page.getByRole("listitem").filter({ hasText: step })).toContainText("Riuscito");
    }
    await noKeys("check page");
    expect(await foto.r2Objects()).toEqual([]);
    // the test file was read back by the browser, not only by the server
    expect(couple.traffic.seen.some((s) => /^GET \S+\.r2\.cloudflarestorage\.com\//.test(s))).toBe(
      true,
    );

    await page.goto("/altro/foto-ospiti");
    await expect(page.locator("li[data-kind]")).toHaveCount(3);
    expect(
      await page.locator("li[data-kind]").evaluateAll((all) => all.map((li) => li.dataset["kind"])),
    ).toEqual(["drive", "r2", "b2"]);
    await expect(page.locator("li[data-kind=r2]")).toContainText("2. Cloudflare");
    await expect(page.locator("li[data-kind=r2]")).toContainText("Collegato");
    await noKeys("options");
    await page.goto("/altro/foto-ospiti/cloudflare");
    await expect(page.locator("#r2-secret")).toHaveValue("");
    await noKeys("guide");
    await page.goto("/altro/foto-ospiti/prova?s=cloudflare");
    await expect(page.getByTestId("check-done")).toBeVisible({ timeout: 45_000 });
    await noKeys("check page again");

    const path = await foto.switchOn(w);
    const guest = await foto.openSession(browser, baseURL!);
    await foto.join(guest.page, path, "Anna");
    await foto.fault({ at: "drive.session", status: 403, reason: "storageQuotaExceeded" });
    await foto.input(guest.page).setInputFiles([foto.picture("piena.png", 61_000, 1)]);
    await expect(foto.arrivedNote(guest.page, 1)).toBeVisible({ timeout: 45_000 });
    expect((await foto.r2Objects()).map((o) => o.bytes)).toContain(61_000);
    const kinds = new Map((await foto.serviceKinds(w)).map((s) => [s.id, s.kind]));
    expect((await foto.photosOf(w)).map((r) => [r.state, kinds.get(r.service_id!)])).toEqual([
      ["ready", "r2"],
    ]);
    await foto.expectNoServiceName(guest.page);
    await guest.context.close();
    await couple.context.close();
  });

  test("a CORS text without GET is found by the check (R6-CORS); an address without .eu is refused (R1-REGIONE)", async ({
    browser,
    baseURL,
  }) => {
    const w = await foto.photoWedding(0);
    const couple = await foto.coupleSession(browser, baseURL!, w);
    const { page } = couple;

    await foto.fillCloudflare(
      page,
      w,
      `https://${foto.STAND_IN.r2.accountId}.r2.cloudflarestorage.com`,
    );
    await expect(page.getByTestId("failure-code")).toHaveText("R1-REGIONE");
    await expect(page.getByTestId("failure")).toContainText("manca “.eu”");
    // no other host than the European one is ever called
    expect((await foto.standInState()).log.filter((l) => l.startsWith("r2."))).toEqual([]);

    await foto.settings({ r2Methods: ["PUT"] });
    await foto.fillCloudflare(page, w);
    await expect(page.getByTestId("failure-code")).toHaveText("R6-CORS", { timeout: 45_000 });
    await expect(page.getByTestId("failure")).toContainText("rileggere il file da Cloudflare");
    const connected = async () =>
      (await foto.serviceKinds(w)).filter((s) => s.kind === "r2" && s.state !== "off");
    expect(await connected()).toEqual([]);

    // the text pasted again, whole: the same check goes through
    await foto.settings({ r2Methods: ["GET", "PUT"] });
    await tapOwned(page.getByRole("button", { name: "Riprova" }));
    await expect(page.getByTestId("check-done")).toContainText("Cloudflare: collegato", {
      timeout: 45_000,
    });
    expect((await connected()).map((s) => s.state)).toEqual(["on"]);
    await couple.context.close();
  });
});

test.describe('"Scarica tutto"', () => {
  test("into a folder: hidden files included, never the trial; stop, reload, resume only what is missing", async ({
    browser,
    baseURL,
  }) => {
    const drive = [0, 1, 2].map((i) => foto.picture(`drive-${i}.png`, 40_000 + i * 1000, i));
    const far = [
      foto.picture("lontana-0.png", 70_000, 0),
      foto.picture("lontana-1.png", 71_000, 1),
      foto.picture("grande.png", 6_000_000, 2),
      foto.video("ballo.mp4"),
    ];
    const w = await foto.photoWedding(0);
    await foto.connect(browser, baseURL!, w, ["drive", "r2"]);
    const path = await foto.switchOn(w, { gallery: true });
    await send(browser, baseURL!, await foto.trialPath(w), "Prova", [
      foto.picture("di-prova.png", 35_000, 3),
    ]);
    await send(browser, baseURL!, path, "Anna", drive);
    await foto.fault({ at: "drive.session", status: 403, reason: "storageQuotaExceeded" });
    await send(browser, baseURL!, path, "Luca", far);
    const all = [...drive, ...far];

    const couple = await foto.coupleSession(browser, baseURL!, w);
    const { page, traffic } = couple;
    await couple.context.addInitScript(useOwnFolder);

    // one file hidden by the couple
    await page.goto("/invitati/foto");
    const tiles = page.getByRole("list", { name: "File ricevuti" }).getByRole("button");
    // the couple's list shows the trial file too: the download below must not take it
    await expect(tiles).toHaveCount(8);
    await tapOwned(page.getByRole("button", { name: "Seleziona" }));
    await tiles.first().click();
    await page.getByRole("button", { name: "Nascondi", exact: true }).click();
    await expect
      .poll(async () => {
        const rows = await w.wedding.founderClient
          .from("photos")
          .select("state")
          .eq("wedding_id", w.weddingId)
          .eq("state", "hidden");
        return rows.data?.length;
      })
      .toBe(1);
    await page.reload();

    // reached by the link of the photos page: the wider policy comes with its own document
    await tapOwned(page.getByRole("link", { name: "Scarica tutto" }));
    await expect(page.getByRole("heading", { level: 1, name: "Scarica tutto" })).toBeVisible();
    await expect(page.getByText(/^7 file, .*compreso 1 nascosto$/)).toBeVisible();

    // the first three arrive, the others wait on the line
    const first = new Set<string>();
    let release = () => {};
    const gate = new Promise<void>((done) => (release = done));
    traffic.hold = (url, method) => {
      if (!readsFile(url, method)) return null;
      if (first.size < 3) first.add(url.pathname);
      return first.has(url.pathname) ? null : gate;
    };
    const choose = page.getByRole("button", { name: "Scegli la cartella" });
    await owned(choose);
    await choose.click();
    await expect(page.getByText("3 di 7 file", { exact: true })).toBeVisible({ timeout: 45_000 });
    await page.getByRole("button", { name: "Ferma" }).click();
    await expect(page.getByRole("heading", { name: "Fermato" })).toBeVisible();
    await expect(
      page.getByText("Ne mancano 4. Scegliete la stessa cartella: ripartiamo da lì."),
    ).toBeVisible();
    // three whole files, nothing half written left behind
    await expect
      .poll(async () => (await folder(page)).map((f) => NAME.test(f.name)))
      .toEqual([true, true, true]);
    const before = await folder(page);
    traffic.hold = null;
    release();

    await page.reload();
    traffic.seen.length = 0;
    const again = page.getByRole("button", { name: "Scegli la cartella" });
    await owned(again);
    await again.click();
    await expect(page.getByRole("heading", { name: /^Fatto: 7 file, / })).toBeVisible({
      timeout: 60_000,
    });
    // only the four that were missing are read again
    expect(reads(traffic.seen).size).toBe(4);
    const after = await folder(page);
    expect(after.filter((f) => !NAME.test(f.name))).toEqual([]);
    expect(after.map((f) => f.hash).sort()).toEqual(hashes(all));
    for (const file of before) expect(after).toContainEqual(file);
    await noGoogleKey(page);
    await couple.context.close();
  });

  test("Drive refused to the browser and a file gone from its space go to the list, then are taken", async ({
    browser,
    baseURL,
  }) => {
    const drive = [foto.picture("uno.png", 41_000, 0), foto.picture("due.png", 42_000, 1)];
    const far = [foto.picture("tre.png", 43_000, 2), foto.picture("quattro.png", 44_000, 3)];
    const { w } = await twoSpaces(browser, baseURL!, drive, far);
    const couple = await foto.coupleSession(browser, baseURL!, w);
    const { page, traffic } = couple;
    await couple.context.addInitScript(useOwnFolder);

    await foto.settings({ cors: { driveRead: false } });
    traffic.gone = (bytes) => bytes === 44_000;
    await page.goto("/invitati/foto/scarica");
    const choose = page.getByRole("button", { name: "Scegli la cartella" });
    await owned(choose);
    await choose.click();
    await expect(page.getByRole("heading", { name: "Fatto, tranne 3 file" })).toBeVisible({
      timeout: 60_000,
    });
    const list = page.getByRole("region", { name: "3 file non scaricati" });
    await expect(list.getByText("Da Google Drive, uno alla volta")).toHaveCount(2);
    await expect(list.getByText("Non è più nello spazio online")).toHaveCount(1);
    await expect(list.getByRole("link", { name: "Apri Google Drive" })).toHaveAttribute(
      "href",
      /^https:\/\/drive\.google\.com\/drive\/folders\//,
    );
    // Drive is tried twice with one file, then left alone
    expect(traffic.seen.filter((s) => s.startsWith("GET www.googleapis.com/drive"))).toHaveLength(
      2,
    );
    const partial = await folder(page);
    expect(partial.filter((f) => f.name !== "file-mancanti.csv").map((f) => f.hash)).toEqual(
      hashes([far[0]!]),
    );
    const csv = partial.find((f) => f.name === "file-mancanti.csv")!.text;
    expect(csv.trim().split("\r\n")).toHaveLength(4);
    expect(csv).toContain('"Da Google Drive, uno alla volta"');

    await foto.settings({ cors: { driveRead: true } });
    traffic.gone = null;
    await page.getByRole("button", { name: "Riprova questi 3" }).click();
    await expect(page.getByRole("heading", { name: /^Fatto: 4 file, / })).toBeVisible({
      timeout: 60_000,
    });
    const whole = await folder(page);
    expect(
      whole
        .filter((f) => f.name !== "file-mancanti.csv")
        .map((f) => f.hash)
        .sort(),
    ).toEqual(hashes([...drive, ...far]));
    // the old list does not stay there to mislead
    expect(
      whole
        .find((f) => f.name === "file-mancanti.csv")!
        .text.trim()
        .split("\r\n"),
    ).toHaveLength(1);
    await noGoogleKey(page);
    await couple.context.close();
  });

  test("without the folder: a zip part, a failed file, the part alone again, the tick that stays", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const drive = [foto.picture("uno.png", 45_000, 0), foto.picture("due.png", 46_000, 1)];
    const far = [foto.picture("tre.png", 47_000, 2), foto.video("quattro.mp4")];
    const { w } = await twoSpaces(browser, baseURL!, drive, far);
    const couple = await foto.coupleSession(browser, baseURL!, w);
    const { page, traffic } = couple;
    await couple.context.addInitScript(() => {
      delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker;
    });

    const unpack = (zip: string, into: string) => {
      const dir = testInfo.outputPath(into);
      mkdirSync(dir, { recursive: true });
      execFileSync("unzip", ["-tq", zip]);
      execFileSync("unzip", ["-q", zip, "-d", dir]);
      return readdirSync(dir).map((name) => ({ name, hash: sha(readFileSync(`${dir}/${name}`)) }));
    };

    traffic.gone = (bytes) => bytes === 46_000;
    await page.goto("/invitati/foto/scarica");
    await expect(page.getByRole("heading", { name: "Vi diamo un file zip" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Scegli la cartella" })).toHaveCount(0);
    const part = page.getByRole("list", { name: "Parti" }).getByRole("listitem");
    await expect(part).toHaveCount(1);
    await expect(part).toContainText("Da scaricare");

    const incomplete = page.waitForEvent("download");
    const go = page.getByRole("button", { name: "Scarica il file zip" });
    await owned(go);
    await go.click();
    const first = await incomplete;
    expect(first.suggestedFilename()).toBe("foto-e-video-parte-1-di-1.zip");
    await expect(part).toContainText("Incompleta");
    await expect(page.getByRole("region", { name: "1 file non scaricato" })).toContainText(
      "Non è più nello spazio online",
    );
    expect(
      unpack(await first.path(), "incompleta")
        .map((f) => f.hash)
        .sort(),
    ).toEqual(hashes([drive[0]!, ...far]));

    traffic.gone = null;
    const whole = page.waitForEvent("download");
    await page.getByRole("button", { name: "Riprova la parte 1" }).click();
    const files = unpack(await (await whole).path(), "intera");
    expect(files.map((f) => f.hash).sort()).toEqual(hashes([...drive, ...far]));
    expect(files.filter((f) => !NAME.test(f.name))).toEqual([]);
    await expect(part).toContainText("Fatta");
    await expect(page.getByRole("heading", { name: /^Fatto: 4 file, / })).toBeVisible();
    await expect(page.getByRole("region", { name: /non scaricat/ })).toHaveCount(0);
    await noGoogleKey(page);

    await page.reload();
    await expect(part).toContainText("Fatta");
    await expect(page.getByRole("heading", { name: /^Fatto: 4 file, / })).toBeVisible();
    await couple.context.close();
  });

  test("on the phone: the explanation, the address to copy, the single files", async ({
    browser,
    baseURL,
  }) => {
    const w = await foto.photoWedding(0);
    await foto.connect(browser, baseURL!, w, ["r2"]);
    const path = await foto.switchOn(w);
    await send(browser, baseURL!, path, "Anna", [foto.picture("uno.png", 48_000, 0)]);
    const couple = await foto.coupleSession(browser, baseURL!, w, foto.PHONE);
    const { page, traffic } = couple;
    await couple.context.grantPermissions(["clipboard-read", "clipboard-write"]);

    await page.goto("/invitati/foto");
    await tapOwned(page.getByRole("link", { name: "Scarica tutto" }));
    await expect(page.getByRole("heading", { name: /^Sono .+: serve un computer$/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /cartella|parti|zip/ })).toHaveCount(0);
    await tapOwned(page.getByRole("button", { name: "Copia l’indirizzo della pagina" }));
    await expect(page.getByText("Indirizzo copiato.")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      `${baseURL}/invitati/foto/scarica`,
    );
    await page.getByRole("link", { name: "Scegli i file uno per uno" }).click();
    await expect(page).toHaveURL(/\/invitati\/foto$/);
    expect(reads(traffic.seen).size).toBe(0);
    await couple.context.close();
  });
});

test.describe("the printed card", () => {
  test("two formats as PDF, with the names in the order of the invitations, as on the guests' page", async ({
    browser,
    baseURL,
  }) => {
    const w = await foto.photoWedding(0);
    const couple = await foto.coupleSession(browser, baseURL!, w);
    const { page } = couple;
    // every piece of text drawn on a canvas, preview and PDF alike
    await couple.context.addInitScript(() => {
      const drawn: string[] = [];
      (window as unknown as { drawn: string[] }).drawn = drawn;
      const fill = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (text, x, y, max) {
        drawn.push(text);
        return max === undefined ? fill.call(this, text, x, y) : fill.call(this, text, x, y, max);
      };
    });
    const drawn = () =>
      page.evaluate(() => (window as unknown as { drawn: string[] }).drawn.join("").toLowerCase());
    const forget = () =>
      page.evaluate(() => void ((window as unknown as { drawn: string[] }).drawn.length = 0));
    const order = async () => {
      const text = await drawn();
      const [j, t] = [text.indexOf("jolanda"), text.indexOf("tito")];
      expect(Math.min(j, t), text).toBeGreaterThanOrEqual(0);
      return j < t ? "Jolanda, Tito" : "Tito, Jolanda";
    };

    await foto.connectR2(page, w);
    const path = await foto.switchOn(w);

    const pdf = async (format: string, file: string) => {
      await tapOwned(page.getByRole("button", { name: format }));
      await forget();
      const download = page.waitForEvent("download");
      await page.getByRole("button", { name: "Scarica il PDF" }).click();
      const got = await download;
      expect(got.suggestedFilename()).toBe(file);
      const bytes = readFileSync(await got.path());
      const text = bytes.toString("latin1");
      expect(text.startsWith("%PDF-")).toBe(true);
      expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
      const box = /\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/.exec(text)!;
      expect(Number(box[1])).toBeCloseTo(595.28, 1);
      expect(Number(box[2])).toBeCloseTo(841.89, 1);
      expect(text).toContain("/DCTDecode");
      expect(text).not.toMatch(/jolanda|tito/i);
      return order();
    };

    await page.goto("/invitati/foto");
    await tapOwned(page.getByRole("link", { name: "Cartoncino da stampare" }));
    const preview = page.getByRole("img", { name: /^Anteprima del foglio A4/ });
    await expect(preview).toBeVisible();
    await expect.poll(drawn).toContain("jolanda");
    expect(await pdf("4 piccoli", "cartoncini-foto-4-per-foglio.pdf")).toBe("Jolanda, Tito");
    expect(await pdf("1 grande", "cartello-foto-a4.pdf")).toBe("Jolanda, Tito");

    const saved = await (
      w.wedding.founderClient as unknown as {
        rpc(name: string, args: object): Promise<{ error: { message: string } | null }>;
      }
    ).rpc("invite_settings_save", { p_expected_version: 0, p_fields: { first_partner: 2 } });
    expect(saved.error).toBeNull();
    await page.reload();
    await expect(preview).toBeVisible();
    await expect.poll(drawn).toContain("tito");
    expect(await order()).toBe("Tito, Jolanda");
    expect(await pdf("4 piccoli", "cartoncini-foto-4-per-foglio.pdf")).toBe("Tito, Jolanda");

    const guest = await foto.openSession(browser, baseURL!);
    await guest.page.goto(path);
    await expect(guest.page.getByRole("heading", { level: 1 })).toHaveText("Tito e Jolanda");
    await guest.context.close();
    await couple.context.close();
  });
});
