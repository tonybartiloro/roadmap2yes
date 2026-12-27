/**
 * QA T6 (FEAT-2026-005 PR1, project `time`, serial): the "Invia i link" entry once the links have
 * expired (chosen date + 1 year), against the moved clock (cookie `r2y-test-now`, E2E_CLOCK=1).
 *
 *  - AC13 / R-04 AC12  expired: the entry is off and says why
 */
import { loginAs } from "./support/auth";
import { setNow } from "./support/clock";
import { expect, test, uniqueIp } from "./support/fixtures";
import { addGuest, addRsvpLink, chooseDate, seedWedding } from "./support/seed";

test.describe.configure({ mode: "serial", timeout: 90_000 });

test("after the links expire (date + 1 year) the queue entry is off and says why (AC13, R-04 AC12)", async ({
  page,
  context,
  baseURL,
}) => {
  const w = await seedWedding({
    templateTasks: false,
    names: { a: "Tito", b: "Jolanda" },
    scenarios: [{ kind: "fixed", date_from: "2027-09-03", label: "Settembre" }],
  });
  const mario = await addGuest(w, { firstName: "Mario", lastName: "Verdi" });
  await addRsvpLink(w, { guestId: mario }); // the link first, the date after (as rsvp.time.spec.ts)
  await chooseDate(w, "2027-09-03");
  await loginAs(page, w.wedding.founder, uniqueIp());
  await setNow(context, baseURL!, "2028-09-03T22:30:00Z"); // 00:30 in Rome on 4 September 2028: expired
  await page.goto("/invitati");
  await expect(page.getByRole("heading", { level: 1, name: "Invitati" })).toBeVisible();
  await page.getByRole("button", { name: "Altro", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: /^Invia i link/ })).toBeDisabled();
  await expect(
    dialog.getByText("I link sono scaduti: sposta la data per riattivarli.").first(),
  ).toBeVisible();
});
