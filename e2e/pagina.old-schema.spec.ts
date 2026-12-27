/**
 * The NEW code on the database WITHOUT the wedding page (FEAT-2026-039, project `old-schema-4`: the CI step resets
 * the database to `20270105100000`). The link still opens and takes the answers, the couple's page says it is not
 * ready, Inviti has no way into it.
 */
import { loginAs } from "./support/auth";
import { expect, test, uniqueIp } from "./support/fixtures";
import { openAsGuest, seedInvited, watchProblems } from "./support/inviti";

test.describe.configure({ timeout: 120_000 });

test("the guest answers as before and the couple is told the page is not there yet", async ({
  page,
}) => {
  const f = await seedInvited({ names: ["Anna", "Luca"] });
  const problems = watchProblems(page);
  await openAsGuest(page, f.link.path);
  await page.getByRole("link", { name: "Salta" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Jolanda & Tito");
  for (const section of ["#luogo", "#storia", "#vestiti"]) {
    await expect(page.locator(section)).toHaveCount(0);
  }
  await expect(page.getByText("Villa Aurora, Siena")).toBeVisible();
  await page.getByRole("button", { name: "Vengono tutti" }).click();
  await page.getByRole("button", { name: "Invia le risposte" }).click();
  await expect(
    page.getByRole("heading", { name: "Grazie! Abbiamo ricevuto le risposte" }),
  ).toBeVisible();
  expect((await page.request.get(`${f.link.path}/calendario`)).status()).toBe(200);
  expect(problems).toEqual([]);

  await page.context().clearCookies();
  await loginAs(page, f.w.wedding.founder, uniqueIp());
  await page.goto("/invitati/pagina");
  await expect(
    page.getByText("La pagina del matrimonio non è ancora disponibile. Riprovate fra poco."),
  ).toBeVisible();
  await page.goto("/invitati?vista=inviti");
  await expect(page.getByRole("heading", { level: 1, name: "Invitati" })).toBeVisible();
  await expect(page.getByTestId("page-entry")).toHaveCount(0);
});
