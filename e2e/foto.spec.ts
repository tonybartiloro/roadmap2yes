/**
 * QA T10 (FEAT-2026-035, release 1): the whole way on the built app, with the stand-in for Google Drive and
 * Backblaze. Phone (390 px) for the guests, computer (1280 px) for the couple. Invented data only.
 */
import { statSync } from "node:fs";
import { romeDate } from "./support/seed";
import { setNow } from "./support/clock";
import { loginAs } from "./support/auth";
import { expect, test, uniqueIp } from "./support/fixtures";
import { owned, tapOwned } from "./support/hydration";
import * as foto from "./support/photos";

test.describe.configure({ timeout: 150_000 });

test.beforeEach(async () => {
  await foto.resetStandIn();
});

test.describe("guests, on the phone", () => {
  test("QR and name, photos and a video, one too big, network lost halfway, own file deleted", async ({
    browser,
    baseURL,
  }) => {
    const w = await foto.photoWedding(0);
    await foto.connect(browser, baseURL!, w, ["b2"]);
    const path = await foto.switchOn(w);
    const { context, page, traffic } = await foto.openSession(browser, baseURL!);

    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Jolanda e Tito");
    await foto.expectNoServiceName(page);
    // AC3: without a name nothing is sent
    await tapOwned(page.getByRole("button", { name: "Ho capito, continua" }));
    await expect(page.locator("#nome-aiuto")).toHaveText("Scrivi il tuo nome: da 2 a 40 lettere.");
    await expect(foto.input(page)).toHaveCount(0);
    await foto.join(page, path, "Anna");
    await expect(page.getByText("Ti restano 200 MB").filter({ visible: true })).toBeVisible();

    // the network goes away at the second part of the big photo
    let lost = false;
    let parts = 0;
    traffic.cut = (_url, method) => method === "PUT" && lost;
    traffic.hold = (url, method) => {
      if (method !== "PUT" || !url.searchParams.has("partNumber")) return null;
      parts += 1;
      if (parts !== 2) return null;
      lost = true;
      return context.setOffline(true);
    };
    await foto
      .input(page)
      .setInputFiles([
        foto.picture("torta.png", 7_000_000, 0),
        foto.picture("enorme.png", 16_000_000, 1),
        foto.picture("brindisi.png", 40_000, 2),
        foto.video("ballo.mp4"),
      ]);
    // AC4 + BR13: refused before sending, the others go on
    await expect(
      page.getByText("Questa foto è di 16 MB, il massimo è 15 MB. Riducila dal telefono e riprova"),
    ).toBeVisible();
    // AC5
    await expect(page.getByText("Aspetto la connessione").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Riparto da solo. Tieni aperta questa pagina.")).toBeVisible();
    traffic.hold = null;
    lost = false;
    await context.setOffline(false);
    await expect(foto.arrivedNote(page, 3)).toBeVisible({ timeout: 60_000 });

    // really there, whole, on the service; the refused one never started
    const rows = await foto.photosOf(w);
    expect(rows.map((r) => r.state)).toEqual(["ready", "ready", "ready"]);
    const sizes = (await foto.b2Objects()).map((o) => o.bytes);
    expect(sizes).toEqual(expect.arrayContaining([7_000_000, 40_000, 300_000]));
    expect(rows.filter((r) => r.kind === "video")).toHaveLength(1);

    // AC9: the own list, then one deleted for good
    await expect(foto.ownTiles(page)).toHaveCount(3);
    await foto.expectNoServiceName(page);
    const before = (await foto.b2Objects()).length;
    await page.getByRole("button", { name: /^Il tuo video, / }).click();
    await page.getByRole("button", { name: "Elimina", exact: true }).click();
    await page.getByRole("button", { name: "Sì, elimina il video" }).click();
    // the viewer goes on to what is left
    await expect(page.getByRole("dialog", { name: "La tua foto" })).toContainText("di 2");
    await page.getByRole("button", { name: "Chiudi" }).click();
    await expect(foto.ownTiles(page)).toHaveCount(2);
    await expect.poll(async () => (await foto.b2Objects()).length).toBeLessThan(before);
    expect((await foto.photosOf(w)).filter((r) => r.kind === "video")).toHaveLength(0);
    expect((await foto.b2Objects()).map((o) => o.bytes)).not.toContain(300_000);

    // AC3: the phone remembers; "Cambia nome" renames what it already sent
    await page.reload();
    await expect(foto.ownTiles(page)).toHaveCount(2);
    await tapOwned(page.getByRole("button", { name: "Informazioni e nome" }));
    await page.locator("#nome-ospite").fill("Anna Maria");
    await page.getByRole("button", { name: "Cambia nome" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect
      .poll(async () => {
        const row = await w.wedding.founderClient
          .from("photo_uploaders")
          .select("name")
          .eq("wedding_id", w.weddingId);
        return row.data?.map((r) => r.name);
      })
      .toEqual(["Anna Maria"]);
    await context.close();
  });

  test("closed halfway and reopened: it says what did not finish, the same file arrives once", async ({
    browser,
    baseURL,
  }) => {
    const w = await foto.photoWedding(0);
    await foto.connect(browser, baseURL!, w, ["b2"]);
    const path = await foto.switchOn(w);
    const { context, page, traffic } = await foto.openSession(browser, baseURL!);
    await foto.join(page, path, "Luca");

    let stuck = true;
    traffic.cut = (url, method) =>
      stuck && method === "PUT" && url.searchParams.get("partNumber") === "2";
    const small = foto.picture("chiesa.png", 30_000, 3);
    const big = foto.picture("corteo.png", 7_000_000, 1);
    await foto.input(page).setInputFiles([small, big]);
    await expect
      .poll(async () => (await foto.photosOf(w)).map((r) => r.state).sort(), {
        timeout: 30_000,
      })
      .toEqual(["ready", "uploading"]);
    page.on("dialog", (dialog) => void dialog.accept());
    await page.reload();
    stuck = false;

    // AC5: it says so, and nothing half sent shows among the files
    await expect(page.getByText("1 file non è finito: sceglilo di nuovo")).toBeVisible();
    await expect(foto.ownTiles(page)).toHaveCount(1);
    await owned(page.getByRole("button", { name: "Scegli di nuovo" }));
    await foto.input(page).setInputFiles([small, big]);
    await expect(page.getByText("1 file arrivato. Grazie!")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText("Già caricate prima: 1.")).toBeVisible();
    await expect(page.getByText("1 file non è finito: sceglilo di nuovo")).toHaveCount(0);
    expect((await foto.photosOf(w)).map((r) => r.state)).toEqual(["ready", "ready"]);
    expect((await foto.b2Objects()).filter((o) => o.bytes === 7_000_000)).toHaveLength(1);
    await context.close();
  });

  test("Drive: the direct way does not work, the files pass through our server", async ({
    browser,
    baseURL,
  }) => {
    const w = await foto.photoWedding(0);
    await foto.connect(browser, baseURL!, w, ["drive"]);
    const path = await foto.switchOn(w);
    const { context, page, traffic } = await foto.openSession(browser, baseURL!);
    traffic.cut = (url, method) => method === "PUT" && url.host === "www.googleapis.com";
    const pieces: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/foto/dati/pezzo/")) pieces.push(request.url());
    });
    await foto.join(page, path, "Anna");
    await foto.input(page).setInputFiles([foto.picture("anelli.png", 6_000_000, 2)]);
    await expect(foto.arrivedNote(page, 1)).toBeVisible({ timeout: 60_000 });
    expect(
      traffic.seen.filter((s) => s.startsWith("PUT www.googleapis.com")).length,
    ).toBeGreaterThan(0);
    expect(pieces.length).toBeGreaterThanOrEqual(2);
    expect((await foto.driveFiles()).map((f) => f.bytes)).toContain(6_000_000);
    expect((await foto.photosOf(w)).map((r) => [r.state, r.upload_way])).toEqual([
      ["ready", "relay"],
    ]);
    await foto.expectNoServiceName(page);
    await context.close();
  });

  test("first service full: the file goes to the second, the guest does nothing", async ({
    browser,
    baseURL,
  }) => {
    const w = await foto.photoWedding(0);
    await foto.connect(browser, baseURL!, w, ["drive", "b2"]);
    const path = await foto.switchOn(w);
    const { context, page } = await foto.openSession(browser, baseURL!);
    await foto.join(page, path, "Anna");
    await foto.input(page).setInputFiles([foto.picture("prima.png", 50_000, 0)]);
    await expect(foto.arrivedNote(page, 1)).toBeVisible({ timeout: 30_000 });
    const kinds = new Map((await foto.serviceKinds(w)).map((s) => [s.id, s.kind]));
    expect((await foto.photosOf(w)).map((r) => kinds.get(r.service_id!))).toEqual(["drive"]);

    await foto.fault({ at: "drive.session", status: 403, reason: "storageQuotaExceeded" });
    await foto.input(page).setInputFiles([foto.picture("seconda.png", 60_000, 1)]);
    await expect
      .poll(async () => (await foto.photosOf(w)).map((r) => r.state), {
        timeout: 45_000,
      })
      .toEqual(["ready", "ready"]);
    expect((await foto.photosOf(w)).map((r) => kinds.get(r.service_id!))).toEqual(["drive", "b2"]);
    expect((await foto.b2Objects()).map((o) => o.bytes)).toContain(60_000);
    await expect(foto.ownTiles(page)).toHaveCount(2);
    await foto.expectNoServiceName(page);
    await context.close();
  });

  test("limits per guest and in total; nobody sees or deletes the files of others", async ({
    browser,
    baseURL,
  }) => {
    const w = await foto.photoWedding(0);
    await foto.connect(browser, baseURL!, w, ["b2"]);
    const path = await foto.switchOn(w, {
      max_guest_mb: 10,
      max_total_mb: 14,
      allow_videos: false,
    });
    const anna = await foto.openSession(browser, baseURL!);
    await foto.join(anna.page, path, "Anna");
    await foto.input(anna.page).setInputFiles([foto.video("filmato.mp4")]);
    await expect(anna.page.getByText("Qui si caricano solo foto")).toBeVisible();
    await foto.input(anna.page).setInputFiles([foto.picture("uno.png", 6_000_000, 0)]);
    await expect(foto.arrivedNote(anna.page, 1)).toBeVisible({ timeout: 45_000 });
    await expect(anna.page.getByText("Ti restano 4 MB").filter({ visible: true })).toBeVisible();
    await foto.input(anna.page).setInputFiles([foto.picture("due.png", 6_000_000, 1)]);
    await expect(anna.page.getByText("Ti restano 4 MB: questa foto è di 6 MB")).toBeVisible();

    const luca = await foto.openSession(browser, baseURL!);
    await foto.join(luca.page, path, "Luca");
    await expect(foto.ownTiles(luca.page)).toHaveCount(0);
    await expect(luca.page.getByText("Non hai ancora caricato niente.")).toBeVisible();
    await expect(luca.page.locator("main img")).toHaveCount(0);
    // 14 in total, 6 taken: Luca has 8, not his 10
    await expect(luca.page.getByText("Ti restano 8 MB").filter({ visible: true })).toBeVisible();
    await foto.input(luca.page).setInputFiles([foto.picture("tre.png", 9_000_000, 2)]);
    await expect(luca.page.getByText("Ti restano 8 MB: questa foto è di 9 MB")).toBeVisible();

    // Luca asks the server to delete Anna's file by its id: nothing happens
    const [hers] = await foto.photosOf(w);
    const answer = await luca.page.evaluate(
      async ({ token, id }) => {
        const response = await fetch("/foto/dati/carico", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ op: "delete", token, id }),
        });
        return response.text();
      },
      { token: path.split("/").pop()!, id: hers!.id },
    );
    expect(
      (await foto.photosOf(w)).map((r) => [r.id, r.state]),
      answer,
    ).toEqual([[hers!.id, "ready"]]);
    expect((await foto.b2Objects()).map((o) => o.bytes)).toContain(6_000_000);
    await anna.context.close();
    await luca.context.close();
  });

  test("trial band, before and after the window, stopped, changed code, switched off", async ({
    browser,
    baseURL,
  }) => {
    const w = await foto.photoWedding(20);
    await foto.connect(browser, baseURL!, w, ["b2"]);
    const path = await foto.switchOn(w);
    const trial = await foto.trialPath(w);
    const { context, page } = await foto.openSession(browser, baseURL!);

    // AC2: not open yet, with the day
    await page.goto(path);
    await expect(page.getByRole("heading", { name: /^Potrai caricare (dal|dall')/ })).toBeVisible();
    await expect(page.locator("input[type=file]")).toHaveCount(0);
    await foto.expectNoServiceName(page);

    // AC8: the trial works before the window, with its band
    await foto.join(page, trial, "Anna");
    await expect(page.getByText("È una prova: gli ospiti non la vedono")).toBeVisible();
    await foto.input(page).setInputFiles([foto.picture("prova.png", 30_000, 0)]);
    await expect(foto.arrivedNote(page, 1)).toBeVisible({ timeout: 30_000 });
    expect((await foto.photosOf(w)).map((r) => r.trial)).toEqual([true]);

    // after the window
    await setNow(context, baseURL!, `${romeDate(20 + 31)}T10:00:00Z`);
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "La raccolta è chiusa" })).toBeVisible();
    await expect(page.locator("input[type=file]")).toHaveCount(0);

    // in the window, stopped
    await setNow(context, baseURL!, `${romeDate(20)}T10:00:00Z`);
    await foto.saveFields(w, { stopped: true });
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Per ora non si può caricare" })).toBeVisible();
    await expect(page.getByText("Le tue foto restano sul telefono")).toBeVisible();
    await foto.expectNoServiceName(page);
    await foto.saveFields(w, { stopped: false });

    // "Cambia il codice", from the couple's page
    const couple = await foto.coupleSession(browser, baseURL!, w);
    await couple.page.goto("/altro/foto-ospiti");
    const address = couple.page.locator("#qr").locator("xpath=ancestor::section");
    const before = await address.getByTestId("photo-address").innerText();
    await tapOwned(couple.page.getByRole("button", { name: "Cambia il codice" }));
    await couple.page.getByRole("button", { name: "Cambia il codice" }).last().click();
    await expect(address.getByTestId("photo-address")).not.toHaveText(before);
    const after = new URL(await address.getByTestId("photo-address").innerText()).pathname;
    const dead = await page.goto(path);
    expect(dead!.status()).toBe(404);
    await expect(page.locator("#nome-ospite")).toHaveCount(0);
    const fresh = await page.goto(after);
    expect(fresh!.status()).toBe(200);

    // BR19: switched off, the address is closed; on again, the same address
    await foto.saveFields(w, { enabled: false });
    expect((await page.goto(after))!.status()).toBe(404);
    await foto.saveFields(w, { enabled: true });
    expect((await page.goto(after))!.status()).toBe(200);
    await couple.context.close();
    await context.close();
  });
});

test.describe("the couple, on the computer", () => {
  test("connects both with the check, reads a code on a failure, switches on, saves the QR", async ({
    browser,
    baseURL,
  }) => {
    const w = await foto.photoWedding(0);
    const { context, page, traffic } = await foto.coupleSession(browser, baseURL!, w);

    await page.goto("/altro/foto-ospiti");
    const toggle = page.getByRole("switch", { name: "Raccolta delle foto" });
    await expect(toggle).toBeDisabled();
    await expect(page.locator("#raccolta-perche")).toContainText("Nessuno spazio collegato.");

    // a wrong Backblaze key: what happened, what to do, and the code
    await page.goto("/altro/foto-ospiti/backblaze");
    await owned(page.getByRole("button", { name: "Collega Backblaze" }));
    await page.locator("#key-id").fill(foto.STAND_IN.b2.master.keyId);
    await page.locator("#application-key").fill("chiave-sbagliata-finta");
    await page.locator("main #access-code").fill(w.wedding.founder.code);
    await page.getByRole("button", { name: "Collega Backblaze" }).click();
    await expect(page.getByTestId("failure-code")).toHaveText(/^B1-/);
    await expect(page.getByTestId("failure")).toContainText("Che cosa fare");
    expect(await foto.serviceKinds(w)).toEqual(
      expect.not.arrayContaining([expect.objectContaining({ state: "on" })]),
    );

    await foto.connectB2(page, w);
    for (const step of ["Il browser manda un file di prova, in due parti", "Cancellato davvero"]) {
      await expect(page.getByRole("listitem").filter({ hasText: step })).toContainText("Riuscito");
    }
    expect(await foto.b2Objects()).toEqual([]);

    // Drive with the direct way refused: connected, through our server, said so
    traffic.cut = (url, method) => method === "PUT" && url.host === "www.googleapis.com";
    await foto.connectDrive(page, w);
    await expect(page.getByTestId("check-done")).toContainText(
      "Le foto passeranno dal nostro spazio: al massimo 5 GB in 30 giorni.",
    );
    expect(await foto.driveFiles()).toEqual([]);
    // "Riprova l'invio diretto" once it works
    traffic.cut = null;
    await page.getByRole("button", { name: "Riprova l’invio diretto" }).click();
    await expect(page.getByTestId("check-done")).not.toContainText("passeranno", {
      timeout: 45_000,
    });
    await expect(page.getByTestId("check-done")).toContainText("Google Drive: collegato");
    expect((await foto.serviceKinds(w)).map((s) => [s.kind, s.state]).sort()).toEqual([
      ["b2", "on"],
      ["drive", "on"],
    ]);

    await page.goto("/altro/foto-ospiti");
    // AC1: no key or code is shown again
    const html = await page.content();
    for (const secret of [
      foto.STAND_IN.drive.clientSecret,
      foto.STAND_IN.drive.refreshToken,
      foto.STAND_IN.b2.master.key,
    ]) {
      expect(html).not.toContain(secret);
    }
    await expect(page.locator("li[data-kind=drive]")).toContainText("Collegato");
    await expect(page.locator("li[data-kind=b2]")).toContainText("Collegato");
    await owned(toggle);
    await toggle.click();
    await expect(page.getByRole("heading", { name: "Raccolta accesa" })).toBeVisible();
    await expect(
      page.getByRole("img", { name: "Codice QR della pagina degli invitati" }),
    ).toBeVisible();
    await expect(page.getByTestId("photo-address")).toHaveText(/\/foto\/[\w-]{43}$/);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Salva come immagine" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe("qr-foto-degli-ospiti.png");

    // stop and reopen
    await page.getByRole("button", { name: "Ferma i caricamenti" }).click();
    await expect(
      page.getByText("Caricamenti fermi: gli ospiti non possono caricare."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Riapri i caricamenti" }).click();
    await expect(page.getByRole("button", { name: "Ferma i caricamenti" })).toBeVisible();
    await context.close();
  });

  test("photos page: filter, select, download one, delete, block; the Home card on the day", async ({
    browser,
    baseURL,
  }) => {
    const w = await foto.photoWedding(0);
    await foto.connect(browser, baseURL!, w, ["drive"]);
    const path = await foto.switchOn(w);
    const anna = await foto.openSession(browser, baseURL!);
    await foto.join(anna.page, path, "Anna");
    await foto
      .input(anna.page)
      .setInputFiles([
        foto.picture("uno.png", 40_000, 0),
        foto.picture("due.png", 50_000, 1),
        foto.video("tre.mp4"),
      ]);
    await expect(foto.arrivedNote(anna.page, 3)).toBeVisible({ timeout: 45_000 });
    const second = await foto.openSession(browser, baseURL!);
    await foto.join(second.page, path, "Anna");
    await foto.input(second.page).setInputFiles([foto.picture("quattro.png", 60_000, 2)]);
    await expect(foto.arrivedNote(second.page, 1)).toBeVisible({ timeout: 45_000 });

    const { context, page } = await foto.coupleSession(browser, baseURL!, w);
    await page.goto("/invitati/foto");
    const list = page.getByRole("list", { name: "File ricevuti" });
    const tiles = list.getByRole("button");
    await expect(tiles).toHaveCount(4);
    // newest first, two "Anna" told apart (BR5)
    await expect(tiles.first()).toHaveAccessibleName(/^Foto di Anna \(2\), /);
    await expect(tiles.nth(1)).toHaveAccessibleName(/^Video di Anna, /);

    await tapOwned(page.getByRole("button", { name: "Video", exact: true }));
    await expect(tiles).toHaveCount(1);
    await page.getByRole("button", { name: "Tutte", exact: true }).click();
    await expect(tiles).toHaveCount(4);
    await page.getByRole("combobox", { name: "Persona" }).selectOption({ label: "Anna (2)" });
    await expect(tiles).toHaveCount(1);
    await page.getByRole("combobox", { name: "Persona" }).selectOption({ value: "" });
    await expect(tiles).toHaveCount(4);

    // AC7: one opened and downloaded, the original as it was sent
    await tiles.first().click();
    const link = page.getByRole("link", { name: "Scarica", exact: true }).filter({ visible: true });
    const download = page.waitForEvent("download");
    await link.click();
    const saved = await (await download).path();
    expect(statSync(saved).size).toBe(60_000);

    // select two and delete: the number is said, and they leave the service too
    await page.getByRole("button", { name: "Seleziona" }).click();
    await tiles.nth(2).click();
    await tiles.nth(3).click();
    await expect(page.getByRole("status").filter({ hasText: "2 scelti" })).toBeVisible();
    await page
      .getByRole("button", { name: "Elimina", exact: true })
      .filter({ visible: true })
      .click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("Eliminare 2 file?");
    await expect(dialog).toContainText("Non si può annullare.");
    await dialog.getByRole("button", { name: "Elimina 2 file" }).click();
    // two files and their previews leave the service one call at a time
    await expect(tiles).toHaveCount(2, { timeout: 30_000 });
    // the small ones left are the two previews of the photo that stays
    await expect
      .poll(async () =>
        (await foto.driveFiles())
          .map((f) => f.bytes)
          .filter((n) => n > 5_000)
          .sort(),
      )
      .toEqual([300_000, 60_000]);
    await expect.poll(async () => (await foto.driveFiles()).length).toBe(4);

    // AC9: block, then the guest cannot send
    await tiles.first().click();
    await page.getByRole("button", { name: "Blocca Anna (2)" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Blocca Anna (2)" }).click();
    await expect(page.getByText("Anna (2) è bloccato: da quel telefono")).toBeVisible();
    await second.page.reload();
    await expect(second.page.getByText("Da questo telefono non si può caricare.")).toBeVisible();
    await expect(second.page.locator("input[type=file]")).toHaveCount(0);
    await page.getByRole("button", { name: "Sblocca Anna (2)" }).click();
    await expect(page.getByRole("button", { name: "Blocca Anna (2)", exact: true })).toBeVisible();
    await second.page.reload();
    await expect(foto.input(second.page)).toBeEnabled();

    // the Home on the day
    await page.goto("/");
    const card = page.getByRole("region", { name: "Foto degli ospiti" });
    await expect(card).toContainText("1 foto");
    await expect(card).toContainText("1 video");
    await owned(card.getByRole("button", { name: "Mostra il QR" }));
    await card.getByRole("button", { name: "Mostra il QR" }).click();
    await expect(page.getByRole("img", { name: "Il QR che gli ospiti inquadrano" })).toBeVisible();
    await page.keyboard.press("Escape");
    await card.getByRole("link", { name: "Guarda le foto" }).click();
    await expect(page).toHaveURL(/\/invitati\/foto$/);
    for (const session of [anna, second]) await session.context.close();
    await context.close();
  });

  test("never connected: the app is as before, and a made-up address is the neutral 404", async ({
    page,
  }) => {
    const w = await foto.photoWedding(0);
    await loginAs(page, w.wedding.founder, uniqueIp());
    await page.goto("/");
    await expect(page.getByRole("main")).toBeVisible();
    await expect(page.getByRole("region", { name: "Foto degli ospiti" })).toHaveCount(0);
    await expect(page.getByRole("main")).not.toContainText("Foto degli ospiti");
    await page.goto("/altro");
    await expect(page.getByRole("link", { name: /Foto degli ospiti/ }).first()).toBeVisible();
    await page.goto("/invitati/foto");
    // in <main>: a hidden copy of the server HTML can still be there while the page streams in
    await expect(page.getByRole("main").getByTestId("photos-screen")).toBeVisible();
    await expect(page.getByRole("img", { name: /Codice QR/ })).toHaveCount(0);
    const dead = await page.goto(`/foto/${"a".repeat(43)}`);
    expect(dead!.status()).toBe(404);
    const short = await page.goto("/foto/abc");
    expect(short!.status()).toBe(404);
  });
});
