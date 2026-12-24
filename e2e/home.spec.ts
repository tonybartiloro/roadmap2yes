/**
 * QA T17c: the Home (plan rows "Conto alla rovescia, Prossimo passo", "Novità e benvenuto").
 *
 * AC map
 *  - AC26  countdown (FEAT-2026-029 header): "se fosse il …" while provisional, with the linked location
 *          (AC60); "Quando vi sposate?" without any date; a definitive count once the date is chosen
 *          (the Europe/Rome midnight and DST edges live in home.time.spec.ts)
 *  - AC27  "Da fare adesso": one main step and at most two more behind "Poi: …", blocking decision first
 *  - AC36  upcoming payments within 14 days are highlighted
 *  - AC41  the partner's first visit shows the welcome card ("Ho capito" persists); afterwards
 *          "Novità dall'ultimo accesso" lists what the other partner did
 */
import { loginAs } from "./support/auth";
import { expect, newSession, serviceClient, test, uniqueIp } from "./support/fixtures";
import { addLocation, addTask, decisionId, romeDate, seedWedding } from "./support/seed";
import { sql } from "../tests/acceptance/support/sql";

test.describe.configure({ timeout: 60_000 });

test.describe("countdown (AC26, AC60)", () => {
  test("provisional date, the badge says so; no date at all asks 'Quando vi sposate?'", async ({
    page,
  }) => {
    const w = await seedWedding({
      scenarios: [
        { kind: "fixed", date_from: romeDate(400), label: "Primavera" },
        { kind: "fixed", date_from: romeDate(800), label: "Autunno" },
      ],
    });
    // the location of the reference scenario is named with the provisional date (AC60)
    const villa = await addLocation(w, "Villa Rosa");
    const linked = await w.wedding.founderClient
      .from("date_scenarios")
      .update({ location_option_id: villa })
      .eq("wedding_id", w.weddingId);
    expect(linked.error).toBeNull();
    await loginAs(page, w.wedding.founder, uniqueIp());
    const countdown = page.getByRole("region", { name: "Conto alla rovescia" });
    await expect(countdown).toContainText("se fosse il");
    await expect(countdown).toContainText(/Mancano 4\d\d giorni/);
    await expect(countdown).toContainText("Villa Rosa");
    await expect(countdown).toContainText(/provvisori/i);

    const empty = await seedWedding({ scenarios: [] });
    const other = await page
      .context()
      .browser()!
      .newContext({ baseURL: page.url(), viewport: page.viewportSize()!, locale: "it-IT" });
    const p2 = await other.newPage();
    await loginAs(p2, empty.wedding.founder, uniqueIp());
    await expect(p2.getByRole("region", { name: "Conto alla rovescia" })).toContainText(
      "Quando vi sposate?",
    );
    await expect(p2.getByRole("link", { name: "Scegli la data" }).first()).toBeVisible();
    await other.close();
  });

  test("a chosen date is definitive: days to the day, its date, nothing provisional", async ({
    page,
  }) => {
    const w = await seedWedding({
      scenarios: [{ kind: "fixed", date_from: romeDate(400), label: "Primavera" }],
    });
    const villa = await addLocation(w, "Villa Rosa");
    const date = await decisionId(w, "date");
    const option = (
      await w.wedding.founderClient
        .from("decision_options")
        .select("id")
        .eq("decision_id", date)
        .single()
    ).data!;
    await w.wedding.founderClient
      .from("date_scenarios")
      .update({ location_option_id: villa })
      .eq("option_id", option.id);
    await w.wedding.founderClient.rpc("choose_option", {
      p_decision_id: date,
      p_option_id: option.id,
    });
    await loginAs(page, w.wedding.founder, uniqueIp());
    const countdown = page.getByRole("region", { name: "Conto alla rovescia" });
    await expect(countdown).toContainText(/Mancano 400 giorni al sì, \p{L}+ \d{1,2} \p{L}+ \d{4}/u);
    await expect(countdown).not.toContainText(/provvisori|se fosse/i);
    await expect(countdown.getByRole("link")).toHaveAttribute("href", "/scelte/date");
  });
});

test.describe("next step (AC27)", () => {
  test("one main step and at most two secondary ones; the open date decision comes first", async ({
    page,
  }) => {
    const w = await seedWedding({
      scenarios: [
        { kind: "fixed", date_from: romeDate(400), label: "Primavera" },
        { kind: "fixed", date_from: romeDate(800), label: "Autunno" },
      ],
      templateTasks: false,
    });
    await addTask(w, { title: "Scaduto uno", due: romeDate(-5) });
    await addTask(w, { title: "Scaduto due", due: romeDate(-6) });
    await addTask(w, { title: "Scaduto tre", due: romeDate(-7) });
    await loginAs(page, w.wedding.founder, uniqueIp());
    const card = page.getByRole("region", { name: "Da fare adesso" });
    await expect(card.getByRole("heading", { level: 2 })).toHaveCount(1);
    await expect(card.getByRole("heading", { level: 2 })).toContainText(/data/i);
    // a decision has no "Fatto": it is done by choosing
    await expect(card.getByRole("button", { name: "Fatto" })).toHaveCount(0);
    await card.getByRole("button", { name: /^Poi: / }).click();
    const more = page.getByRole("dialog").getByRole("listitem");
    await expect(more).toHaveCount(2);
  });

  test("payments due within 14 days are in evidence", async ({ page, isMobile }) => {
    // with a date: without one the computer layout shows the same card as the phone
    const w = await seedWedding({
      budgetCents: 2_000_000,
      scenarios: [{ kind: "fixed", date_from: romeDate(400), label: "Primavera" }],
    });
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
          description: "Menu",
          status: "agreed",
          agreed_cents: 900_000,
          planned_cents: 900_000,
        })
        .select("id")
        .single()
    ).data!.id;
    await w.wedding.founderClient.from("payments").insert([
      {
        wedding_id: w.weddingId,
        item_id: item,
        kind: "deposit",
        amount_cents: 300_000,
        due_date: romeDate(5),
      },
      {
        wedding_id: w.weddingId,
        item_id: item,
        kind: "balance",
        amount_cents: 600_000,
        due_date: romeDate(60),
      },
    ]);
    await loginAs(page, w.wedding.founder, uniqueIp());
    // on a phone their own card; on a computer inside "Soldi"
    const payments = page.getByRole("region", { name: isMobile ? "Pagamenti vicini" : "Soldi" });
    await expect(payments).toContainText("Pagamenti vicini");
    await expect(payments.getByRole("link").filter({ hasText: "Menu" })).toHaveCount(1);
    // the one due in 60 days is not there
    await expect(payments).not.toContainText(/6\.000/);
    await expect(payments).toContainText("Menu");
    await expect(payments).toContainText(/3\.000/);
  });
});

test.describe("welcome and news (AC41)", () => {
  test("the partner's first visit shows the welcome card; 'Ho capito' persists", async ({
    page,
  }) => {
    const w = await seedWedding();
    await loginAs(page, w.partnerB!.user, uniqueIp());
    const welcome = page.getByRole("heading", { name: /ti stavamo aspettando/ });
    await expect(welcome).toBeVisible();
    await page.getByRole("button", { name: "Ho capito" }).click();
    await expect(welcome).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("heading", { name: /ti stavamo aspettando/ })).toHaveCount(0);
    // A never sees it
  });

  test("afterwards 'Novità dall'ultimo accesso' lists what the other partner did", async ({
    page,
    browser,
  }, testInfo) => {
    const w = await seedWedding({ names: { a: "Tito", b: "Jolanda" } });
    await addLocation(w, "Villa Rosa");
    await loginAs(page, w.partnerB!.user, uniqueIp()); // first visit: welcome, "seen" is recorded
    await page.getByRole("button", { name: "Ho capito" }).click();
    // the last visit was long ago (the gap is real database time: move the timestamps)
    sql(
      `update user_wedding_state set last_seen_at = last_seen_at - interval '3 hours', previous_seen_at = coalesce(previous_seen_at, now() - interval '3 hours') - interval '3 hours' where user_id = '${w.partnerB!.user.id}'`,
    );
    // A chooses the location in the meantime
    const location = await decisionId(w, "location");
    const option = (
      await w.wedding.founderClient
        .from("decision_options")
        .select("id")
        .eq("decision_id", location)
        .single()
    ).data!;
    const chosen = await w.wedding.founderClient.rpc("choose_option", {
      p_decision_id: location,
      p_option_id: option.id,
    });
    expect(chosen.error).toBeNull();
    // and B opens the home again
    const b = await newSession(browser, testInfo);
    await loginAs(b.page, w.partnerB!.user, uniqueIp());
    // one row with how many there are; the list is in a sheet
    await b.page.getByRole("button", { name: /^\d+ novità/ }).click();
    const news = b.page.getByRole("dialog", { name: "Novità dall'ultimo accesso" });
    await expect(news).toBeVisible();
    await expect(news).toContainText(/Tito/);
    await expect(news).toContainText(/location/i);
    await b.context.close();
  });
});
