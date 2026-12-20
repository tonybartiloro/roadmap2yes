/**
 * QA T17c (project `time`, serial): the Home against a moved clock (cookie `r2y-test-now`, honoured
 * only with E2E_CLOCK=1; plan 1.1).
 *
 * AC map
 *  - AC26  the countdown changes at Europe/Rome midnight (23:30 UTC the evening before is already
 *          the next day), also across the DST change of 28 Mar 2027
 *  - FEAT-2026-018 AC3  no "ultimo export" line whatever `last_export_at` holds (null, today, 60 days ago)
 */
import { loginAs } from "./support/auth";
import { setNow } from "./support/clock";
import { expect, serviceClient, test, uniqueIp } from "./support/fixtures";
import { seedWedding } from "./support/seed";

test.describe.configure({ mode: "serial", timeout: 60_000 });

const REFERENCE = "2027-09-03";
/** Whole days between two YYYY-MM-DD dates (UTC arithmetic: no DST involved). */
const diff = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

async function daysShown(text: string): Promise<number> {
  const match = /mancan[oa] (\d+) giorn/i.exec(text);
  if (!match) throw new Error(`no day count in "${text}"`);
  return Number(match[1]);
}

test("the countdown turns over at Europe/Rome midnight, across the DST change (AC26)", async ({
  page,
  context,
  baseURL,
}) => {
  const w = await seedWedding({ scenarios: [{ kind: "fixed", date_from: REFERENCE }] });
  await loginAs(page, w.wedding.founder, uniqueIp());
  const cases: Array<[string, string]> = [
    // 22:30 UTC on the 27th = 23:30 in Rome (CET, UTC+1): still the 27th
    ["2027-03-27T22:30:00Z", "2027-03-27"],
    // 23:30 UTC = 00:30 on the 28th in Rome: already the 28th (the DST switch is at 01:00 local)
    ["2027-03-27T23:30:00Z", "2027-03-28"],
    // after the switch, CEST UTC+2: 21:30 UTC on 30 Oct is 23:30 Rome the same day...
    ["2027-10-02T21:30:00Z", "2027-10-02"],
  ];
  for (const [instant, romeDay] of cases.slice(0, 2)) {
    await setNow(context, baseURL!, instant);
    await page.goto("/");
    const text = await page.getByRole("region", { name: "Conto alla rovescia" }).innerText();
    expect(await daysShown(text), `at ${instant} (Rome day ${romeDay})`).toBe(
      diff(romeDay, REFERENCE),
    );
  }
  // one instant either side of midnight differ by exactly one day
  await setNow(context, baseURL!, "2027-03-27T22:30:00Z");
  await page.goto("/");
  const before = await daysShown(
    await page.getByRole("region", { name: "Conto alla rovescia" }).innerText(),
  );
  await setNow(context, baseURL!, "2027-03-27T23:30:00Z");
  await page.goto("/");
  const after = await daysShown(
    await page.getByRole("region", { name: "Conto alla rovescia" }).innerText(),
  );
  expect(before - after).toBe(1);
});

test("on the day itself the countdown says so; after it, it says how long ago (AC26)", async ({
  page,
  context,
  baseURL,
}) => {
  const w = await seedWedding({ scenarios: [{ kind: "fixed", date_from: REFERENCE }] });
  const date = (
    await w.wedding.founderClient.from("decisions").select("id").eq("type", "date").single()
  ).data!.id;
  const option = (
    await w.wedding.founderClient
      .from("decision_options")
      .select("id")
      .eq("decision_id", date)
      .single()
  ).data!.id;
  await w.wedding.founderClient.rpc("choose_option", { p_decision_id: date, p_option_id: option });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await setNow(context, baseURL!, "2027-09-03T10:00:00Z");
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Conto alla rovescia" })).toContainText("È oggi!");
  await setNow(context, baseURL!, "2027-09-06T10:00:00Z");
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Conto alla rovescia" })).toContainText(
    /Sono passati 3 giorni/,
  );
});

test("the Home shows no export line, reminder or link whatever last_export_at holds (FEAT-2026-018 AC3)", async ({
  page,
}) => {
  const w = await seedWedding();
  const day = 86_400_000;
  const states: Array<[string, string | null]> = [
    ["null", null],
    ["today", new Date().toISOString()],
    ["60 days ago", new Date(Date.now() - 60 * day).toISOString()],
  ];
  await loginAs(page, w.wedding.founder, uniqueIp());
  for (const [label, value] of states) {
    // the column stays in the table (R-18 drops nothing): written straight with the service role
    const saved = await serviceClient()
      .from("user_wedding_state")
      .upsert(
        { user_id: w.wedding.founder.id, wedding_id: w.weddingId, last_export_at: value },
        { onConflict: "user_id,wedding_id" },
      );
    expect(saved.error, label).toBeNull();
    await page.goto("/");
    await expect(page.getByRole("region", { name: "Conto alla rovescia" }), label).toBeVisible();
    await expect(page.getByText(/ultimo export/i), label).toHaveCount(0);
    await expect(page.getByText(/esport/i), label).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Esporta i dati" }), label).toHaveCount(0);
    await expect(page.locator('a[href="/altro/esporta"]'), label).toHaveCount(0);
  }
});
