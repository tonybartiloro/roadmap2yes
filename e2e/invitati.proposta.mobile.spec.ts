/**
 * QA T4 (FEAT-2026-038, project `mobile`): "Proponi i posti" on a phone. Invented data only.
 *
 * AC map
 *  - AC1  the button beside "Crea tavolo" in Elenco and Sala; asking and closing write nothing
 *  - AC2  who said no is not proposed
 *  - AC5  table by table, the seats follow the ticks; nothing sideways at 320 px, the footer stays
 *  - AC6  one person unticked: exactly the others are written
 *  - AC8  one "Annulla" takes away the whole acceptance
 */
import type { Page } from "@playwright/test";
import { axeFindings, describeFindings } from "./support/axe";
import { loginAs } from "./support/auth";
import { expect, serviceClient, test, uniqueIp } from "./support/fixtures";
import { animationsDone } from "./support/axe";
import { tapOwned } from "./support/hydration";
import {
  addGuest,
  addGuestGroup,
  addGuestTable,
  coupleAnswer,
  seedWedding,
} from "./support/seed";

test.describe.configure({ timeout: 90_000 });

const dialog = (page: Page) => page.getByRole("dialog", { name: "Proposta per i tavoli" });
const propose = (page: Page) => page.getByRole("button", { name: "Proponi i posti" });

test("AC1, AC5, AC6, AC8: propose, untick one, accept, 'Annulla'; at 320 px nothing sideways and the footer stays", async ({
  page,
}) => {
  const w = await seedWedding({ templateTasks: false, names: { a: "Tito", b: "Jolanda" } });
  const uno = await addGuestTable(w, "Tavolo 1", { capacity: 4 });
  await addGuestTable(w, "Tavolo 2", { capacity: 8 });
  await addGuest(w, { firstName: "Marta", lastName: "Neri", tableId: uno });
  const group = await addGuestGroup(w, "Famiglia Prova");
  for (const first of ["Mario", "Luisa"])
    await addGuest(w, { firstName: first, lastName: "Prova", groupId: group });
  await addGuest(w, { firstName: "Luca", lastName: "Prova", groupId: group, category: "child" });
  await addGuest(w, {
    firstName: "Massimiliano Ferdinando",
    lastName: "Buonaccorsi-Sanguinetti della Rovere",
  });
  const no = await addGuest(w, { firstName: "Ugo", lastName: "Assente" });
  await coupleAnswer(w, no, "no");
  /** first name -> table id, for the invited people. */
  const seats = async () =>
    Object.fromEntries(
      (
        (
          await serviceClient()
            .from("guests")
            .select("first_name,table_id")
            .eq("wedding_id", w.weddingId)
            .is("spouse", null)
        ).data ?? []
      ).map((g) => [g.first_name, g.table_id]),
    );
  const before = await seats();

  await page.setViewportSize({ width: 320, height: 640 });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/invitati?vista=sala");
  await expect(page.getByTestId("room-view")).toBeVisible();
  await expect(propose(page)).toBeVisible(); // AC1: in the Sala too
  await page.goto("/invitati");
  await page.getByRole("tab", { name: "Tavoli" }).click();

  // AC1: asking and closing write nothing; the focus goes back to the button
  await tapOwned(propose(page));
  const sheet = dialog(page);
  await expect(sheet.getByRole("heading", { name: "Proposta per i tavoli" })).toBeFocused();
  await expect(sheet.getByTestId("proposal-table").first()).toBeVisible();
  await expect(sheet.getByText("Ugo Assente")).toHaveCount(0);
  await sheet.getByRole("button", { name: "Chiudi" }).first().click();
  await expect(sheet).toHaveCount(0);
  await expect(propose(page)).toBeFocused();
  expect(await seats()).toEqual(before);

  await propose(page).click();
  const accept = sheet.getByRole("button", { name: /^Fai sedere/ });
  await expect(accept).toHaveText("Fai sedere 4 persone");
  await animationsDone(page);
  const sideways = () =>
    page.evaluate(() => {
      const body = document.querySelector('[data-testid="proposal-body"]')!;
      const panel = body.closest('[data-slot="sheet-content"]')!;
      return [document.documentElement, body, panel].map((e) => e.scrollWidth - e.clientWidth);
    });
  expect(await sideways()).toEqual([0, 0, 0]);
  await expect(accept).toBeInViewport({ ratio: 1 });
  await expect(sheet.getByRole("button", { name: "Chiudi" }).first()).toBeInViewport({ ratio: 1 });
  // the footer stays while the body scrolls
  const footerTop = (await accept.boundingBox())!.y;
  await page.getByTestId("proposal-body").evaluate((e) => e.scrollTo(0, e.scrollHeight));
  expect((await accept.boundingBox())!.y).toBeCloseTo(footerTop, 0);
  const found = await axeFindings(page);
  expect(found, describeFindings(found)).toEqual([]);

  // BR6: with both adults unticked the child goes too, and the card says why; one adult brings him back
  const boxOf = (name: string) =>
    sheet.getByRole("checkbox", { name: new RegExp(`^${name} Prova al `) });
  const note = sheet.getByText("Luca resta senza un adulto del gruppo: scegliete voi.");
  await boxOf("Mario").click();
  await expect(boxOf("Luca")).toBeChecked();
  await expect(note).toHaveCount(0);
  await boxOf("Luisa").click();
  await expect(boxOf("Luca")).not.toBeChecked();
  await expect(boxOf("Luca")).toBeDisabled();
  await expect(note).toBeVisible();
  await expect(accept).toHaveText("Fai sedere 1 persona");
  expect(await sideways()).toEqual([0, 0, 0]);
  // the note: its icon in the column of the boxes, on the first line of the text
  const off = await note.evaluate((text) => {
    const icon = text.parentElement!.querySelector("svg")!.getBoundingClientRect();
    const box = text
      .closest('[data-testid="proposal-table"]')!
      .querySelector('[role="checkbox"]')!
      .getBoundingClientRect();
    const line = [...text.getClientRects()][0]!;
    return [
      icon.left + icon.width / 2 - (box.left + box.width / 2),
      icon.top + icon.height / 2 - (line.top + 10),
    ];
  });
  for (const gap of off) expect(Math.abs(gap)).toBeLessThanOrEqual(1);
  await boxOf("Mario").click();
  await expect(boxOf("Luca")).toBeChecked();
  await boxOf("Luisa").click();
  await expect(note).toHaveCount(0);
  await expect(accept).toHaveText("Fai sedere 4 persone");

  // AC6: the long-named person is taken out; the card keeps them, the count follows
  const single = sheet.getByRole("checkbox", { name: /^Massimiliano Ferdinando .* al Tavolo/ });
  const card = sheet
    .getByTestId("proposal-table")
    .filter({ has: page.getByRole("checkbox", { name: /^Massimiliano Ferdinando / }) });
  const seatsText = card.getByText(/^\d+ \/ \d+ posti$/);
  const counted = Number((await seatsText.innerText()).split(" ")[0]);
  await single.click();
  await expect(single).not.toBeChecked();
  await expect(accept).toHaveText("Fai sedere 3 persone");
  await expect(seatsText).toHaveText(new RegExp(`^${counted - 1} / `));
  expect(await seats()).toEqual(before);

  await accept.click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText("3 persone a tavola.")).toBeVisible();
  const after = await seats();
  for (const first of ["Mario", "Luisa", "Luca"]) expect(after[first]).not.toBeNull();
  expect(after["Massimiliano Ferdinando"]).toBeNull();
  expect(after["Ugo"]).toBeNull();
  expect(after["Marta"]).toBe(uno);

  await page
    .getByRole("region", { name: /Notifications/ })
    .locator('li[data-sonner-toast][data-front="true"]')
    .getByRole("button", { name: "Annulla" })
    .click();
  await expect(page.getByText("Annullato: 3 persone di nuovo senza tavolo.")).toBeVisible();
  await expect.poll(seats).toEqual(before);
});
