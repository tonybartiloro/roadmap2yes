/**
 * QA T17c: export (plan row "Export"), AC42.
 *
 * AC map
 *  - AC42  from Altro a partner gets, with a progress indicator that has a text equivalent and file
 *          names carrying the date: everything in JSON (settings, decisions + history, tasks, budget
 *          + history, payments) and CSV for tasks and budget; no date of birth, no token hash, no
 *          account id; the Home then says "ultimo export: oggi"
 *  - the CSV opens in Excel: UTF-8 with the Italian characters intact
 */
import { loginAs } from "./support/auth";
import { expect, serviceClient, test, uniqueIp } from "./support/fixtures";
import { addGiftItem, addGiftReceived, addRsvpLink, deleteGiftItem, addGuest, addGuestGroup, addGuestTable, addLocation, addTask, giftChoose, romeDate, seedWedding, setGiftsVisible } from "./support/seed";

test.describe.configure({ timeout: 60_000 });

async function download(page: import("@playwright/test").Page, which: string) {
  const waiting = page.waitForEvent("download");
  await page.getByTestId(`export-${which}`).click();
  const file = await waiting;
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  return { name: file.suggestedFilename(), text: Buffer.concat(chunks).toString("utf8") };
}

test("JSON and both CSV files, dated names, complete content, nothing sensitive (AC42)", async ({
  page,
}) => {
  const w = await seedWedding({
    budgetCents: 2_000_000,
    scenarios: [{ kind: "fixed", date_from: romeDate(400), label: "Primavera" }],
  });
  await addLocation(w, "Villa Rosa");
  await addTask(w, { title: "Prenotare il fiorista è già fatto", due: romeDate(20) });
  const cat = (
    await serviceClient()
      .from("budget_categories")
      .select("id")
      .eq("wedding_id", w.weddingId)
      .eq("default_key", "catering")
      .single()
  ).data!.id;
  const item = (
    await w.wedding.founderClient
      .from("budget_items")
      .insert({
        wedding_id: w.weddingId,
        category_id: cat,
        description: "Menù della festa",
        status: "agreed",
        agreed_cents: 900_000,
        planned_cents: 900_000,
      })
      .select("id")
      .single()
  ).data!.id;
  await w.wedding.founderClient.from("payments").insert({
    wedding_id: w.weddingId,
    item_id: item,
    kind: "deposit",
    amount_cents: 300_000,
    due_date: romeDate(10),
  });

  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro/esporta");
  await expect(page.getByTestId("export-json")).toBeVisible();

  const today = romeDate(0);
  const json = await download(page, "json");
  expect(json.name).toBe(`roadmap2yes-${today}.json`);
  const parsed = JSON.parse(json.text) as Record<string, unknown>;
  const flat = JSON.stringify(parsed);
  for (const part of [
    "Villa Rosa",
    "Primavera",
    "Menù della festa",
    "Prenotare il fiorista",
    "decision",
    "payment",
  ]) {
    expect(flat.toLowerCase()).toContain(part.toLowerCase());
  }
  // never in an export: birth dates, hashes of tokens, account ids and codes
  expect(flat).not.toMatch(/birth|nascita|token_hash|password|access_code/i);
  expect(flat).not.toContain(w.wedding.founder.id);
  expect(flat).not.toContain(w.partnerB!.user.id);
  await expect(page.getByTestId("export-status")).toContainText(
    /pronto|scaricato|Fatto|roadmap2yes-/i,
  );

  const tasks = await download(page, "tasksCsv");
  expect(tasks.name).toBe(`roadmap2yes-compiti-${today}.csv`);
  expect(tasks.text).toContain("Prenotare il fiorista è già fatto");
  expect(tasks.text.split("\n").length).toBeGreaterThan(2);

  const budget = await download(page, "budgetCsv");
  expect(budget.name).toBe(`roadmap2yes-budget-${today}.csv`);
  expect(budget.text).toContain("Menù della festa");
  expect(budget.text).toMatch(/Concordato/);

  // the export is recorded: Home says so
  await page.goto("/");
  await expect(page.getByText("ultimo export: oggi")).toBeVisible();
});

test("the progress has a text equivalent and the page works at 360 px (AC42)", async ({ page }) => {
  const w = await seedWedding();
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro/esporta");
  const waiting = page.waitForEvent("download");
  await page.getByTestId("export-tasksCsv").click();
  await waiting;
  const progress = page.getByTestId("export-progress");
  // either still showing or already done: when shown it carries its own text
  if (await progress.count()) {
    await expect(progress).toContainText(/\d+\s?%|Preparo|Quasi|Fatto/i);
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
});

test("guests: fourth button with the 'tutti' text; CSV of the live ones; JSON with guests, groups, tables, deleted marked (AC21, AC22)", async ({
  page,
}) => {
  const w = await seedWedding({ names: { a: "Tito", b: "Jolanda" } });
  const group = await addGuestGroup(w, "Famiglia Esempio");
  const table = await addGuestTable(w, "Tavolo Uno", { capacity: 8 });
  await addGuestTable(w, "Tavolo Vecchio", { deleted: true });
  await addGuest(w, { firstName: "Niccolò", lastName: "Prova", side: "A", groupId: group, tableId: table, phone: "+39 000 000401" });
  await addGuest(w, { firstName: "Maria", lastName: "Esempio", category: "child" });
  await addGuest(w, { firstName: "Cancellata", lastName: "Prova", deleted: true });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro/esporta");
  await expect(
    page.getByText("Esporta tutti gli invitati, anche se hai dei filtri attivi. Gli eliminati non sono inclusi."),
  ).toBeVisible();
  await expect(page.getByText("Invitati (CSV)")).toBeVisible();

  const csv = await download(page, "guestsCsv");
  expect(csv.name).toBe(`roadmap2yes-invitati-${romeDate(0)}.csv`);
  expect(csv.text.charCodeAt(0)).toBe(0xfeff); // UTF-8 with BOM: Excel opens "Niccolò" right
  expect(csv.text).toContain("Niccolò");
  expect(csv.text).toContain("'+39 000 000401"); // a "+" phone is neutralized like any formula start
  expect(csv.text).toContain("Tito");
  expect(csv.text).not.toContain("Cancellata");
  expect(csv.text.replace(/^﻿/, "").split("\r\n").filter(Boolean)).toHaveLength(3);

  const json = JSON.parse((await download(page, "json")).text) as {
    guests: { firstName: string; deleted: boolean; spouse: string | null }[];
    guestGroups: { name: string }[];
    guestTables: { name: string; deleted: boolean; spouses: boolean }[];
  };
  // the JSON is complete: it holds the 2 spouses too, with their `spouse` slot (AC14)
  expect(json.guests.map((g) => [g.firstName, g.deleted]).sort()).toEqual([
    ["Cancellata", true],
    ["Jolanda", false],
    ["Maria", false],
    ["Niccolò", false],
    ["Tito", false],
  ]);
  expect(
    json.guests.filter((g) => g.spouse !== null).map((g) => [g.firstName, g.spouse]).sort(),
  ).toEqual([
    ["Jolanda", "B"],
    ["Tito", "A"],
  ]);
  expect(json.guestGroups.map((g) => g.name)).toEqual(["Famiglia Esempio"]);
  // ...and the "Tavolo degli sposi" every wedding has, the only one flagged `spouses`
  expect(json.guestTables.map((t) => [t.name, t.deleted]).sort()).toEqual([
    ["Tavolo Uno", false],
    ["Tavolo Vecchio", true],
    ["Tavolo degli sposi", false],
  ]);
  expect(json.guestTables.filter((t) => t.spouses).map((t) => t.name)).toEqual(["Tavolo degli sposi"]);
});

test("gifts: five files; JSON with exact keys and the deleted marked; 'Regali (CSV)' with the live received gifts, formulas neutralised, deleted item named (AC13, BR4, BR9)", async ({
  page,
}) => {
  const w = await seedWedding({ names: { a: "Tito", b: "Jolanda" } });
  const plate = await addGiftItem(w, { name: "Servizio di piatti finto", amountCents: 9_550 });
  const trip = await addGiftItem(w, { name: "Viaggio finto", kind: "fund", amountCents: 300_000, promisedBy: null });
  const gone = await addGiftItem(w, { name: "Vaso eliminato finto" });
  const deleted = await addGiftItem(w, { name: "Voce cancellata finta" });
  await addGiftReceived(w, { itemId: plate, giver: "Anna Esempio", receivedOn: "2026-12-01", thankedOn: "2026-12-02", amountCents: 9_550 });
  await addGiftReceived(w, { itemId: trip, giver: "=CMD|' /C calc'!A0", amountCents: 120_050, receivedOn: "2026-12-03", notes: "+nota; con \"virgolette\"" });
  await addGiftReceived(w, { itemId: gone, giver: "Zii Finti", receivedOn: "2026-12-04" });
  await addGiftReceived(w, { giver: "Colleghi Finti", what: "Busta finta", receivedOn: "2026-12-05" });
  await addGiftReceived(w, { giver: "Cancellato Finto", what: "Busta eliminata", receivedOn: "2026-12-06", deleted: true });
  await deleteGiftItem(w, gone); // BR4: its received gift stays
  await deleteGiftItem(w, deleted);

  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro/esporta");
  for (const which of ["json", "tasksCsv", "budgetCsv", "guestsCsv", "giftsCsv"]) {
    await expect(page.getByTestId(`export-${which}`), which).toBeVisible();
  }
  await expect(page.getByTestId(/^export-(?!status|progress)/)).toHaveCount(5);
  await expect(page.getByText("Regali (CSV)")).toBeVisible();

  const csv = await download(page, "giftsCsv");
  expect(csv.name).toBe(`roadmap2yes-regali-${romeDate(0)}.csv`);
  expect(csv.name).not.toMatch(/Esempio|Finti|Tito|Jolanda/);
  expect(csv.text.charCodeAt(0)).toBe(0xfeff);
  const lines = csv.text.replace(/^﻿/, "").split("\r\n").filter(Boolean);
  expect(lines[0]).toBe("Data;Da chi;Cosa;Importo;Ringraziato il;Note");
  expect(lines).toHaveLength(5); // header + the 4 live received gifts
  expect(csv.text).toContain("Servizio di piatti finto");
  expect(csv.text, "a deleted item keeps its name for the received gift that stays").toContain("Vaso eliminato finto");
  expect(csv.text).toContain("Busta finta");
  expect(csv.text).not.toContain("Cancellato Finto");
  expect(csv.text).toContain("95,50");
  expect(csv.text).toContain("1200,50");
  expect(csv.text).toContain("2026-12-02");
  // a formula at the start of "Da chi" or "Note" is neutralised, the quote is doubled, the separator is quoted
  expect(csv.text).toContain("'=CMD");
  expect(csv.text).not.toMatch(/(^|;)=CMD/m);
  expect(csv.text).toContain("'+nota; con \"\"virgolette\"\"");

  const json = JSON.parse((await download(page, "json")).text) as {
    schemaVersion: number;
    giftItems: Record<string, unknown>[];
    giftsReceived: Record<string, unknown>[];
  };
  expect(json.schemaVersion).toBe(1);
  expect(json.giftItems).toHaveLength(4);
  expect(json.giftsReceived).toHaveLength(5);
  expect(Object.keys(json.giftItems[0]!).sort()).toEqual(
    ["amountCents", "deleted", "deletedAt", "id", "kind", "name", "notes", "promised", "promisedBy", "url"].sort(),
  );
  expect(Object.keys(json.giftsReceived[0]!).sort()).toEqual(
    ["amountCents", "deleted", "deletedAt", "giver", "id", "itemId", "notes", "receivedOn", "thankedOn", "what"].sort(),
  );
  const byName = (n: string) => json.giftItems.find((i) => i["name"] === n)!;
  expect(byName("Vaso eliminato finto")["deleted"]).toBe(true);
  expect(byName("Vaso eliminato finto")["deletedAt"]).toEqual(expect.any(String));
  expect(byName("Servizio di piatti finto")).toMatchObject({ kind: "item", amountCents: 9_550, deleted: false, deletedAt: null });
  expect(byName("Viaggio finto")).toMatchObject({ kind: "fund", amountCents: 300_000, promised: false });
  expect(json.giftsReceived.find((r) => r["giver"] === "Cancellato Finto")).toMatchObject({ deleted: true });
});

test("gift reservations (FEAT-2026-016, AC13): the JSON adds `giftReservations` and `giftSettings`, `schemaVersion` stays 1, the five files are the same and no CSV carries a choice", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
  const group = await addGuestGroup(w, "Famiglia Verdi");
  const mario = await addGuest(w, { firstName: "Mario", lastName: "Verdi", groupId: group });
  const link = await addRsvpLink(w, { groupId: group });
  const blender = await addGiftItem(w, { name: "Frullatore finto", amountCents: 8_000, notes: "nota privata QA-016" });
  const trip = await addGiftItem(w, { name: "Viaggio finto", kind: "fund", amountCents: 100_000 });
  await setGiftsVisible(w, true);
  expect(await giftChoose(link, blender)).toBe("reserved");
  expect(await giftChoose(link, trip, "reserve", "fund")).toBe("joined");
  await setGiftsVisible(w, false);

  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro/esporta");
  await expect(page.getByTestId(/^export-(?!status|progress)/)).toHaveCount(5);
  // list off: the settings say so, the choices are exported anyway (they are saved while it is off)
  const off = JSON.parse((await download(page, "json")).text) as Record<string, unknown>;
  expect(off["giftSettings"]).toEqual({ visibleToGuests: false });

  await setGiftsVisible(w, true);
  await page.reload();
  const json = JSON.parse((await download(page, "json")).text) as {
    schemaVersion: number;
    giftSettings: Record<string, unknown>;
    giftReservations: Record<string, unknown>[];
  };
  expect(json.schemaVersion).toBe(1);
  expect(json.giftSettings).toEqual({ visibleToGuests: true });
  expect(json.giftReservations).toHaveLength(2);
  for (const r of json.giftReservations) {
    expect(Object.keys(r).sort()).toEqual(["createdAt", "groupId", "guestId", "id", "itemId", "type"]);
    expect(r["groupId"]).toBe(group);
    expect(r["guestId"]).toBeNull();
    expect(r["createdAt"]).toEqual(expect.any(String));
  }
  const kinds = Object.fromEntries(json.giftReservations.map((r) => [r["itemId"] as string, r["type"]]));
  expect(kinds[blender]).toBe("reservation");
  expect(kinds[trip]).toBe("participation");
  // the recipient is exported as in Invitati (ids), never as a name or a token
  const text = JSON.stringify(json.giftReservations);
  expect(text).not.toContain("Verdi");
  expect(text).not.toContain(mario);
  expect(text).not.toContain(link.token);

  // the CSV files do not change: the gifts file has its old header and no trace of a choice
  const gifts = await download(page, "giftsCsv");
  expect(gifts.text.replace(/^﻿/, "").split("\r\n")[0]).toBe("Data;Da chi;Cosa;Importo;Ringraziato il;Note");
  for (const which of ["giftsCsv", "guestsCsv", "tasksCsv", "budgetCsv"]) {
    const file = await download(page, which);
    expect(file.text, which).not.toMatch(/prenotat|visibleToGuests|nota privata QA-016/i);
  }
});
