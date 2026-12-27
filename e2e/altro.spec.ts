/**
 * QA T17c: Altro (plan rows "Temi", "Promemoria", "Suggerimenti", "Esci").
 *
 * AC map
 *  - AC49  the couple's theme is chosen in Aspetto, saved on the WEDDING, applied at once and seen
 *          by the other partner; 4 themes are offered (FEAT-2026-029)
 *  - AC52  Promemoria: two switches, each person decides for themselves
 *  - AC16/AC48  changing the rite in Impostazioni leaves tasks untouched and offers
 *          "Suggerimenti da rivedere" in the Percorso (nothing added or removed by itself)
 *  - AC46  Profili: label, first and last name editable by either partner for both, no date of birth
 *  - AC44  Info shows the app version and the heartbeat of the daily job
 *  - AC62  "Esci" is in the index
 */
import { OPTIONS_SECTION_LABEL } from "@/components/section-label";
import { loginAs } from "./support/auth";
import { expect, newSession, serviceClient, test, uniqueIp } from "./support/fixtures";
import { seedWedding } from "./support/seed";

test.describe.configure({ timeout: 60_000 });

test("the index lists every area and 'Esci'", async ({ page, isMobile }) => {
  const w = await seedWedding();
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro");
  // the Guida card (it left the bar, FEAT-2026-003 AC23): first on a phone, under the three
  // groups on a computer (FEAT-2026-032)
  const main = page.getByRole("main");
  const guide = (await main.locator('a[href="/guida"]:visible').boundingBox())!;
  const account = (await main.locator('a[href="/altro/account"]').boundingBox())!;
  if (isMobile) expect(guide.y + guide.height).toBeLessThanOrEqual(account.y);
  else expect(account.y + account.height).toBeLessThanOrEqual(guide.y);
  // FEAT-2026-029: Regali and Data e location are cards of "Altro" below 1024 px, menu items above
  const hub = isMobile ? page.getByTestId("altro-cards") : page.getByRole("navigation");
  for (const name of [/Regali/, /Data e location/]) {
    await expect(hub.getByRole("link", { name })).toBeVisible();
  }
  if (!isMobile) await expect(page.getByTestId("altro-cards")).toBeHidden();
  for (const name of [
    "Guida",
    "Il tuo accesso",
    "Profili",
    "Impostazioni nozze",
    "Invito al partner",
    "Aspetto",
    "Promemoria email",
    "Testi delle email",
    "Info",
  ]) {
    await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();
  }
  await expect(page.getByTestId("sign-out")).toBeVisible();
});

test("Opzioni: no 'Esportazione' and the items come in the agreed order (FEAT-2026-018 AC1)", async ({
  page,
  isMobile,
}) => {
  const w = await seedWedding();
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro");
  await expect(page.getByRole("link", { name: /Esportazione/ })).toHaveCount(0);
  const main = page.getByRole("main");
  const link = (name: RegExp) => main.getByRole("link", { name });
  // FEAT-2026-032: three groups; "Invito al partner" is one of "Voi"
  const groups = [
    [link(/Profili/), link(/Il tuo accesso/), link(/Invito al partner/)],
    [link(/Impostazioni nozze/), link(/Aspetto/)],
    [link(/Promemoria email/), link(/Testi delle email/)],
  ];
  const tops = async (items: ReturnType<typeof link>[]) => {
    const found: number[] = [];
    for (const item of items) found.push((await item.boundingBox())!.y);
    return found;
  };
  const rising = (list: number[]) => expect(list).toEqual([...list].sort((a, b) => a - b));
  const guide = link(/Guida/).first();
  const end = [link(/Info/), page.getByTestId("sign-out")];
  if (isMobile) {
    // one column: Guida, the groups one under the other, Info, "Esci"
    rising(await tops([guide, ...groups.flat(), ...end]));
    return;
  }
  // side by side: the same rows in the same order, then Guida, Info and "Esci" under all of them
  for (const group of groups) rising(await tops(group));
  const lefts: number[] = [];
  for (const group of groups) lefts.push((await group[0]!.boundingBox())!.x);
  rising(lefts);
  const under = Math.max(...(await tops(groups.flat())));
  const [guideTop, infoTop, outTop] = await tops([guide, ...end]);
  expect(guideTop).toBeGreaterThan(under);
  expect(infoTop).toBeGreaterThanOrEqual(guideTop!);
  expect(outTop).toBeGreaterThan(Math.max(guideTop!, infoTop!));
});

test("Testi delle email: from Opzioni, two groups and six emails, the editable four 'Predefinito' (FEAT-2026-020 AC1)", async ({
  page,
}) => {
  const w = await seedWedding();
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro");
  await page
    .getByRole("main")
    .getByRole("link", { name: /Testi delle email/ })
    .click();
  await expect(page).toHaveURL(/\/altro\/testi-email$/);
  await expect(page.locator("h1")).toHaveText("Testi delle email");
  const editable = page.getByRole("region", { name: "Le puoi riscrivere" });
  const fixed = page.getByRole("region", { name: "Restano come sono" });
  await expect(editable.getByRole("link")).toHaveCount(4);
  await expect(fixed.getByRole("link")).toHaveCount(2);
  await expect(editable.getByText("Predefinito")).toHaveCount(4);
  await expect(fixed.getByRole("link", { name: /Codice temporaneo/ })).toBeVisible();
  await expect(fixed.getByRole("link", { name: /Email di accesso cambiata/ })).toBeVisible();
});

test("/altro/esporta is gone: 404 when signed in, the login redirect when signed out (FEAT-2026-018 AC2)", async ({
  page,
}) => {
  const w = await seedWedding();
  // signed out: like every private address, the proxy sends it to the login (no dedicated redirect)
  await page.goto("/altro/esporta");
  await expect(page).toHaveURL(/\/accesso/);
  await loginAs(page, w.wedding.founder, uniqueIp());
  const res = await page.goto("/altro/esporta");
  expect(res?.status()).toBe(404);
  expect(new URL(page.url()).pathname).toBe("/altro/esporta");
});

test("the section is named by the width: 'Altro' below 1024 px, the constant above (H1, nav item, aria-current)", async ({
  page,
  isMobile,
}) => {
  // FEAT-2026-029: on a phone the item and the title are "Altro"; on a computer they are "Opzioni"
  const label = isMobile ? "Altro" : OPTIONS_SECTION_LABEL;
  const other = isMobile ? OPTIONS_SECTION_LABEL : "Altro";
  const w = await seedWedding();
  await loginAs(page, w.wedding.founder, uniqueIp());
  for (const route of ["/altro", "/altro/aspetto"]) {
    await page.goto(route);
    const nav = page.getByRole("navigation", { name: "Principale" });
    const item = nav.getByRole("link", { name: label, exact: true });
    await expect(item, route).toHaveAttribute("href", "/altro");
    await expect(item, route).toHaveAttribute("aria-current", "page");
    await expect(nav.getByRole("link", { name: other, exact: true }), route).toHaveCount(0);
  }
  await page.goto("/altro");
  await expect(page.locator("h1")).toHaveText(label, { useInnerText: true });
  await expect(page).toHaveTitle(new RegExp(`^${OPTIONS_SECTION_LABEL}`));
  // the back link of a sub-page and the old name
  await page.goto("/altro/profili");
  const back = page.getByRole("link", { name: `Indietro: ${OPTIONS_SECTION_LABEL}` });
  if (isMobile) {
    await expect(back).toBeVisible();
  } else {
    // from 1024 px the index at the side is the way back (FEAT-2026-032)
    await expect(back).toBeHidden();
    const index = page.getByRole("navigation", { name: OPTIONS_SECTION_LABEL, exact: true });
    await expect(index.getByRole("link", { name: "Profili" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  }
  await expect(page.getByText(/Torna ad Altro|Altro >/)).toHaveCount(0);
});

test("Aspetto: 4 themes, chosen for the couple, seen by the partner (AC49)", async ({
  page,
  browser,
}, testInfo) => {
  const w = await seedWedding();
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro/aspetto");
  await expect(page.getByRole("radiogroup", { name: "Tema" }).getByRole("radio")).toHaveCount(4);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "giardino");
  await page.getByRole("radio", { name: /Velluto/ }).click();
  // provisional first: applied to the whole interface, "Nulla è salvato"
  await expect(page.locator("html")).toHaveAttribute("data-theme", "velluto");
  await page.getByRole("button", { name: "Annulla" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "giardino");
  await page.getByRole("radio", { name: /Velluto/ }).click();
  await page.getByRole("button", { name: "Usa questo tema" }).click();
  await expect(page.getByText("Tema applicato.").first()).toBeVisible();
  const saved = await serviceClient()
    .from("weddings")
    .select("theme_id")
    .eq("id", w.weddingId)
    .single();
  expect(saved.data?.theme_id).toBe("velluto");

  const b = await newSession(browser, testInfo);
  await loginAs(b.page, w.partnerB!.user, uniqueIp());
  await expect(b.page.locator("html")).toHaveAttribute("data-theme", "velluto");
  await b.context.close();
});

test("Promemoria: each person decides for themselves (AC52)", async ({
  page,
  browser,
}, testInfo) => {
  const w = await seedWedding();
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro/promemoria");
  const reminders = page.getByTestId("pref-reminders");
  const digest = page.getByTestId("pref-digest");
  await expect(reminders).toBeChecked();
  await expect(digest).toBeChecked();
  await reminders.click();
  await expect(reminders).not.toBeChecked();
  // wait for the save (the switch is optimistic) before reloading
  await expect
    .poll(
      async () =>
        (
          await serviceClient()
            .from("notification_preferences")
            .select("reminders_enabled")
            .eq("user_id", w.wedding.founder.id)
            .maybeSingle()
        ).data?.reminders_enabled,
      { timeout: 10_000 },
    )
    .toBe(false);
  await page.reload();
  await expect(page.getByTestId("pref-reminders")).not.toBeChecked();
  await expect(page.getByTestId("pref-digest")).toBeChecked();

  const b = await newSession(browser, testInfo);
  await loginAs(b.page, w.partnerB!.user, uniqueIp());
  await b.page.goto("/altro/promemoria");
  await expect(b.page.getByTestId("pref-reminders")).toBeChecked();
  await expect(
    b.page.getByText("Le email di accesso e di invito non si possono disattivare."),
  ).toBeVisible();
  await b.context.close();
});

test("Impostazioni: a new rite proposes suggestions and changes nothing by itself (AC16, AC48)", async ({
  page,
}) => {
  const w = await seedWedding({
    rite: "civile",
    scenarios: [{ kind: "fixed", date_from: "2028-09-02" }],
  });
  const before = await serviceClient()
    .from("tasks")
    .select("id", { count: "exact", head: true })
    .eq("wedding_id", w.weddingId)
    .is("deleted_at", null);
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro/impostazioni");
  await page.getByTestId("settings-rite").getByTestId("choice-religioso").click();
  await page.getByTestId("settings-save").click();
  await expect(page.getByText("Salvato.").first()).toBeVisible();
  const after = await serviceClient()
    .from("tasks")
    .select("id", { count: "exact", head: true })
    .eq("wedding_id", w.weddingId)
    .is("deleted_at", null);
  expect(after.count).toBe(before.count);

  await page.goto("/percorso");
  const card = page.getByTestId("suggestions-card");
  await expect(card).toBeVisible();
  await expect(card).toContainText(/Nuova tappa|non più pertinente|Da rivedere/i);
  // accepting is a deliberate act: only then a task is added
  await card.getByRole("button", { name: "Aggiungi al Percorso" }).first().click();
  await expect
    .poll(
      async () =>
        (
          await serviceClient()
            .from("tasks")
            .select("id", { count: "exact", head: true })
            .eq("wedding_id", w.weddingId)
            .is("deleted_at", null)
        ).count,
    )
    .toBe((before.count ?? 0) + 1);
  // ignoring never comes back
  // two at a time: all of them are counted
  const more = card.getByRole("button", { name: /^Mostra (gli altri|l'altro)/ });
  if ((await more.count()) > 0) await more.click();
  const remaining = await card.getByRole("button", { name: "Ignora" }).count();
  if (remaining > 0) {
    await card.getByRole("button", { name: "Ignora" }).first().click();
    // the suggestion leaves the card once the answer is back: a reload before it could drop the save
    await expect(card.getByRole("button", { name: "Ignora" })).toHaveCount(remaining - 1);
    await page.reload();
    await expect(card).toBeVisible();
    if ((await more.count()) > 0) await more.click();
    const again = await page.getByRole("button", { name: "Ignora" }).count();
    expect(again).toBeLessThan(remaining);
  }
});

test("Profili: either partner edits both names; no date of birth anywhere (AC46)", async ({
  page,
}) => {
  const w = await seedWedding({ names: { a: "Tito", b: "Jolanda" } });
  await loginAs(page, w.partnerB!.user, uniqueIp());
  await page.goto("/altro/profili");
  expect(await page.getByLabel(/nascita|compleanno|birth/i).count()).toBe(0);
  const partnerForm = page.getByTestId("profile-partner-form");
  await partnerForm.getByLabel("Cognome").fill("Verdi");
  await page.getByTestId("profile-partner-save").click();
  await expect(page.getByText("Salvato.").first()).toBeVisible();
  const row = await serviceClient()
    .from("wedding_partners")
    .select("last_name")
    .eq("wedding_id", w.weddingId)
    .eq("slot", "A")
    .single();
  expect(row.data?.last_name).toBe("Verdi");
});

test("Info: version and the heartbeat of the daily job (AC44)", async ({ page }) => {
  const w = await seedWedding();
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro/info");
  await expect(page.getByTestId("info-app-name")).toHaveText(/roadmap2yes/i);
  await expect(page.getByTestId("info-version")).toHaveText(/^\d+\.\d+\.\d+/);
  await expect(page.getByTestId("info-heartbeat")).toBeVisible();
});

test("Info: the decorative logo sits next to the name, which stays text; the name is said once (FEAT-2026-014 AC3) [S1]", async ({
  page,
}) => {
  const w = await seedWedding();
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro/info");
  await expect(page.getByTestId("info-app-name")).toHaveText("roadmap2yes");
  // decorative: hidden from the accessibility tree, so no img named like the app
  await expect(page.getByRole("img", { name: "roadmap2yes" })).toHaveCount(0);
  const logo = page.locator('main svg[aria-hidden="true"][viewBox="0 0 64 64"]');
  await expect(logo).toHaveCount(1);
  await expect(logo).toBeVisible();
  const name = (await page.getByTestId("info-app-name").boundingBox())!;
  const art = (await logo.boundingBox())!;
  expect(Math.abs(art.y - name.y)).toBeLessThan(120); // same block as the name, not elsewhere
  expect(art.height).toBeLessThanOrEqual(48); // the Mark, 32 px
});

test("offline: the banner appears and what was typed survives a reload once back online (AC39)", async ({
  page,
  context,
}) => {
  const w = await seedWedding({ names: { a: "Tito", b: "Jolanda" } });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/altro/profili");
  const lastName = page.getByTestId("profile-me-form").getByLabel("Cognome");
  await expect(lastName).toBeVisible();

  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await expect(page.getByText("Sei offline. Le modifiche non sono ancora salvate.")).toBeVisible();
  await lastName.fill("Bozza offline");
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByText("Sei offline")).toHaveCount(0);

  // the draft is kept on this device: a reload shows it, and nothing was saved on the server
  await page.reload();
  await expect(page.getByTestId("profile-me-form").getByLabel("Cognome")).toHaveValue(
    "Bozza offline",
  );
  const row = await serviceClient()
    .from("wedding_partners")
    .select("last_name")
    .eq("wedding_id", w.weddingId)
    .eq("slot", "A")
    .single();
  expect(row.data?.last_name).not.toBe("Bozza offline");
  // saving then clears the draft
  await page.getByTestId("profile-me-save").click();
  await expect(page.getByText("Salvato.").first()).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("profile-me-form").getByLabel("Cognome")).toHaveValue(
    "Bozza offline",
  );
});
