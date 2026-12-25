/**
 * FEAT-2026-036 (T6): the tasks that are done by themselves, end to end. Runs on the phone and on the
 * computer project. Invented data only.
 *
 *  - AC1  a true fact closes the task at the next page; one "Previsto" item opens it again (AC4)
 *  - AC2  the reason in the row and in the detail, with its link; no "Fatto il"
 *  - AC3  "Riapri" and the checkbox reopen for good, for both partners; "Annulla" is not a reopening
 *  - AC5  the notice in Percorso and Home until read; only new tasks bring it back
 *  - AC6  Home counts the task as done
 *  - AC9  320 px to 1680 px, light and dark: nothing sideways, aligned, axe clean
 *  - AC8  who may only read sees the same state and cannot reopen
 *
 * No role reads only the tasks: the last one is lent to `planner` for one test (`support/reader.ts`).
 *
 * `R2Y_SHOTS=<dir>` also saves a screenshot of each state, to look at them.
 */
import { mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import { sql } from "../tests/acceptance/support/sql";
import { loginAs } from "./support/auth";
import { animationsDone, axeFindings, describeFindings } from "./support/axe";
import { createUser, expect, newSession, serviceClient, test, uniqueIp } from "./support/fixtures";
import { openAllGroups, openTask } from "./support/percorso";
import { withPlannerReads } from "./support/reader";
import {
  addGiftItem,
  addGuest,
  addGuestGroup,
  addGuestTable,
  addLocation,
  addRsvpLink,
  agreedItem,
  bringLocation,
  budgetCategoryId,
  chooseDate,
  chooseLocationOption,
  romeDate,
  saveSupplier,
  seatGuests,
  seedWedding,
  submitRsvp,
  type SeededWedding,
} from "./support/seed";
import { toast } from "./support/toast";

test.describe.configure({ timeout: 120_000 });

const SHOTS = process.env["R2Y_SHOTS"];

async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await animationsDone(page);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

const row = (page: Page, title: string) => page.getByTestId("task-row").filter({ hasText: title });
const notice = (page: Page) => page.getByTestId("auto-done-notice");
const homeRow = (page: Page) =>
  page.getByRole("link", { name: /si (è chiuso da solo|sono chiusi da soli)/ });

/** The status a row is drawn with, whatever group it is in (closed groups included). */
async function expectStatus(page: Page, title: string, status: "todo" | "done"): Promise<void> {
  await openAllGroups(page);
  for (const more of await page.locator("[data-testid$='-show-all']").all()) await more.click();
  if (status === "done") {
    await expect(page.getByTestId("group-fatti").getByTestId("task-row").first()).toBeVisible();
  }
  await expect(row(page, title).first()).toHaveAttribute("data-status", status);
}

/** The card something is written in. */
const cardOf = (of: Locator) =>
  of.locator("xpath=ancestor-or-self::*[contains(@class, 'bg-card')][last()]");

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function choose(page: Page, type: "date" | "location"): Promise<void> {
  await page.goto(`/scelte/${type}`);
  await page
    .getByRole("button", { name: type === "date" ? "Scegli questa data" : "Scegli", exact: true })
    .click();
  await page.getByRole("button", { name: "Conferma la scelta" }).click();
  await expect(page.getByTestId("decision-status")).toHaveText("Presa");
}

test("choose date and location: notice, reason, 'Riapri' for good, for both (AC1-AC6)", async ({
  page,
  browser,
}, testInfo) => {
  const w = await seedWedding({
    scenarios: [{ kind: "fixed", date_from: romeDate(400), label: "Settembre" }],
  });
  await addLocation(w, "Villa Finta");
  await loginAs(page, w.wedding.founder, uniqueIp());

  // nothing true yet: no notice
  await page.goto("/percorso");
  await expectStatus(page, "Scegliere data e location", "todo");
  await expect(notice(page)).toHaveCount(0);

  await choose(page, "date");
  await page.goto("/percorso");
  await expectStatus(page, "Scegliere data e location", "todo"); // one piece still missing
  await choose(page, "location");

  // Home: the row, and the count has it
  await page.goto("/");
  await expect(homeRow(page)).toContainText("1 compito si è chiuso da solo");
  await expect(homeRow(page)).toContainText("Nel Percorso trovate quale e perché");
  await expect(page.getByText(/Attività: 1 fatta su \d+/)).toHaveCount(1);
  await shot(page, `percorso-path-${testInfo.project.name}-home`);
  await homeRow(page).click();
  await page.waitForURL(/\/percorso/);

  await expect(notice(page)).toContainText("1 compito risulta già fatto.");
  await openAllGroups(page);
  await notice(page).getByRole("button", { name: "Vedi quali" }).click();
  await expect(notice(page)).toHaveCount(0);
  const closed = page
    .getByTestId("group-fatti")
    .getByTestId("task-row")
    .filter({ hasText: "Scegliere data e location" });
  await expect(closed).toBeInViewport();
  await expect(closed.getByTestId("task-auto-reason")).toHaveText(
    "Fatto: avete scelto la data e la location",
  );
  await expect(closed.getByTestId("task-checkbox")).toBeChecked();

  const detail = await openTask(page, "Scegliere data e location");
  await expect(detail.getByTestId("task-auto-done")).toContainText(
    "Fatto: avete scelto la data e la location.",
  );
  await expect(detail.getByTestId("task-auto-done")).toContainText(
    "Lo ha segnato l'app. Se lo riaprite, non si chiuderà più da solo.",
  );
  await expect(detail.getByRole("link", { name: "Vai a Data e location" })).toHaveAttribute(
    "href",
    "/scelte",
  );
  await expect(detail).not.toContainText("Fatto il");
  await detail.getByRole("button", { name: "Riapri" }).click();
  await expectStatus(page, "Scegliere data e location", "todo");

  await page.reload();
  await expectStatus(page, "Scegliere data e location", "todo");
  await expect(page.getByTestId("group-fatti").getByText("Scegliere data e location")).toHaveCount(
    0,
  );
  await expect(notice(page)).toHaveCount(0);
  await page.goto("/");
  await expect(page.getByText(/Attività: 0 fatte su \d+/)).toHaveCount(1);
  await expect(homeRow(page)).toHaveCount(0);

  // a new fact later: the notice comes back for that task only; "Ho capito" is remembered
  const total = await w.wedding.founderClient
    .from("budget_versions")
    .insert({ wedding_id: w.weddingId, total_cents: 2_000_000, reason: "Budget iniziale" });
  expect(total.error).toBeNull();
  await page.goto("/percorso");
  await expect(notice(page)).toContainText("1 compito risulta già fatto.");
  await openAllGroups(page); // waits for a live page
  await notice(page).getByRole("button", { name: "Ho capito" }).click();
  await expect(notice(page)).toHaveCount(0);
  await page.reload();
  await openAllGroups(page);
  await expect(notice(page)).toHaveCount(0);

  // the partner, on their own device: still open there, and the budget is new to them
  const b = await newSession(browser, testInfo);
  await loginAs(b.page, w.partnerB!.user, uniqueIp());
  await b.page.goto("/percorso");
  await expect(notice(b.page)).toContainText("1 compito risulta già fatto.");
  await expectStatus(b.page, "Scegliere data e location", "todo");
  await expectStatus(b.page, "Fissare il budget iniziale", "done");
  await b.context.close();
});

test("'Annulla' is not a reopening; a fact can go away and come back; the checkbox reopens (AC1, AC3, AC4)", async ({
  page,
}) => {
  // a date: without one most tasks of the catalogue are not listed
  const w = await seedWedding({
    scenarios: [{ kind: "fixed", date_from: romeDate(400), label: "Settembre" }],
  });
  await loginAs(page, w.wedding.founder, uniqueIp());
  await page.goto("/percorso");
  const title = "Scegliere le fedi";

  await expectStatus(page, title, "todo");
  await row(page, title).first().getByTestId("task-checkbox").click();
  await toast(page, "Compito completato.").getByRole("button", { name: "Annulla" }).click();
  await expectStatus(page, title, "todo");

  await saveSupplier(w, { name: "Gioielleria Finta" }, await agreedItem(w, "fedi", "Fedi", 90_000));
  await page.reload();
  await expectStatus(page, title, "done");
  await expect(row(page, title).getByTestId("task-auto-reason")).toHaveText(
    "Fatto: avete un accordo per le fedi",
  );

  // one item still "Previsto": open again, and closed again once it is gone
  const planned = await w.wedding.founderClient
    .from("budget_items")
    .insert({
      wedding_id: w.weddingId,
      category_id: await budgetCategoryId(w, "fedi"),
      description: "Incisione",
      planned_cents: 5_000,
      status: "planned",
    })
    .select("id")
    .single();
  expect(planned.error).toBeNull();
  await page.reload();
  await expectStatus(page, title, "todo");
  const gone = await w.wedding.founderClient
    .from("budget_items")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", planned.data!.id);
  expect(gone.error).toBeNull();
  await page.reload();
  await expectStatus(page, title, "done");

  await row(page, title).getByTestId("task-checkbox").click();
  await expectStatus(page, title, "todo");
  await page.reload();
  await expectStatus(page, title, "todo");
});

test("who may only read sees the same state and reason, and cannot reopen (AC8)", async ({
  page,
}) => {
  const w = await seedWedding({
    scenarios: [{ kind: "fixed", date_from: romeDate(400), label: "Settembre" }],
  });
  await chooseDate(w);
  await chooseLocationOption(w, await addLocation(w, "Villa Finta"));
  await withPlannerReads(
    async () => {
      sql(
        "insert into private.role_permissions (role, area, action)" +
          " values ('planner','tasks','read') on conflict do nothing",
      );
      const reader = await createUser();
      const joined = await serviceClient()
        .from("memberships")
        .insert({ wedding_id: w.weddingId, user_id: reader.id, role: "planner" });
      expect(joined.error).toBeNull();
      await loginAs(page, reader, uniqueIp());
      await page.goto("/percorso");
      const title = "Scegliere data e location";
      await expectStatus(page, title, "done");
      await expect(row(page, title).getByTestId("task-auto-reason")).toHaveText(
        "Fatto: avete scelto la data e la location",
      );
      await row(page, title).getByTestId("task-checkbox").click();
      // refused by the database; what the app says today is the dialog of a conflict (qa-1, QA-2)
      await page.getByRole("alertdialog").getByRole("button", { name: "Annulla" }).click();
      await page.reload();
      await expectStatus(page, title, "done");
    },
    { decisions: true },
  );
  const kept = await serviceClient()
    .from("tasks")
    .select("keep_open, version")
    .eq("wedding_id", w.weddingId)
    .eq("template_key", "scegli-data-e-location")
    .single();
  expect(kept.data).toEqual({ keep_open: false, version: 1 });
});

// ------------------------------------------------------------------------------------- layout

const LONG_AUTO =
  "Scegliere le fedi con l'incisione dentro e decidere chi le porta all'altare il giorno della cerimonia";
const LONG_HAND =
  "Chiamare la fiorista per l'appuntamento e portare le fotografie degli addobbi che ci sono piaciuti";

/** Every one of the 12 facts true, plus a long title of each kind. */
async function seedEverything(): Promise<SeededWedding> {
  const w = await seedWedding({
    scenarios: [{ kind: "fixed", date_from: romeDate(400), label: "Settembre" }],
    budgetCents: 2_500_000,
  });
  await chooseDate(w);
  const villa = await addLocation(w, "Villa Finta");
  await chooseLocationOption(w, villa);
  const item = await bringLocation(w, villa, "Villa Finta", 800_000);
  sql(
    `update public.budget_items set status='agreed', agreed_cents=800000 where id='${item}';` +
      ` insert into public.payments (wedding_id, item_id, kind, amount_cents, paid)` +
      ` values ('${w.weddingId}', '${item}', 'deposit', 200000, true)`,
  );

  const family = await addGuestGroup(w, "Famiglia Esempio");
  const people = [
    await addGuest(w, { firstName: "Ada", lastName: "Esempio", groupId: family }),
    await addGuest(w, { firstName: "Bruno", lastName: "Esempio", groupId: family }),
  ];
  const link = await addRsvpLink(w, { groupId: family }, { shared: true });
  const now = new Date().toISOString();
  sql(
    `update public.rsvp_links set shared_at='${now}', invite_at='${now}',` +
      ` invite_marks=array['${now}'::timestamptz] where id='${link.linkId}'`,
  );
  await submitRsvp(
    link,
    people.map((id) => ({ id, status: "yes" as const })),
  );
  await seatGuests(w, people, await addGuestTable(w, `Tavolo ${randomUUID().slice(0, 4)}`));
  await addGiftItem(w, { name: "Tostapane finto" });
  for (const key of ["musica", "fiori-allestimento", "fedi"]) {
    await saveSupplier(
      w,
      { name: `Fornitore finto ${key}` },
      await agreedItem(w, key, key, 50_000),
    );
  }

  // the 12th: generated only for who did not know the rite at onboarding, and set it later
  sql(
    `insert into public.tasks (wedding_id, template_key, template_version, source, title, category)` +
      ` values ('${w.weddingId}', 'scegli-il-rito', 1, 'template', 'Scegliere il rito', 'organizzazione')`,
  );
  const db = w.wedding.founderClient;
  const renamed = await db
    .from("tasks")
    .update({ title: LONG_AUTO })
    .eq("wedding_id", w.weddingId)
    .eq("template_key", "scegli-fedi");
  expect(renamed.error).toBeNull();
  const hand = await db
    .from("tasks")
    .insert({ wedding_id: w.weddingId, title: LONG_HAND })
    .select("id")
    .single();
  expect(hand.error).toBeNull();
  const marked = await db.from("tasks").update({ status: "done" }).eq("id", hand.data!.id);
  expect(marked.error).toBeNull();
  return w;
}

/** The boxes of the rows of "Fatti": every column on one vertical, the initials centred. */
async function alignment(page: Page) {
  return page.getByTestId("group-fatti").evaluate((group) =>
    [...group.querySelectorAll('[data-testid="task-row"]')].map((li) => {
      const box = (el: Element) => el.getBoundingClientRect();
      const check = box(li.querySelector('[data-testid="task-checkbox"]')!);
      const title = box(li.querySelector('[data-testid="task-title"]')!);
      const second = box(li.querySelector('[data-testid="task-title"] + div')!);
      const who = li.lastElementChild!;
      const whoBox = box(who);
      const rowBox = box(li);
      return {
        auto: li.querySelector('[data-testid="task-auto-reason"]') !== null,
        checkX: Math.round(check.x),
        titleX: Math.round(title.x),
        secondX: Math.round(second.x),
        whoRight: Math.round(whoBox.right),
        whoOff: Math.abs(whoBox.y + whoBox.height / 2 - (rowBox.y + rowBox.height / 2)),
        textRight: Math.round(Math.max(title.right, second.right)),
        whoLeft: Math.round(whoBox.left),
      };
    }),
  );
}

async function expectAligned(page: Page, where: string): Promise<void> {
  const rows = await alignment(page);
  expect(rows.filter((r) => r.auto).length, `${where}: closed by the app`).toBe(12);
  // closed by the app first
  expect(
    rows.slice(0, 12).every((r) => r.auto),
    `${where}: order`,
  ).toBe(true);
  for (const column of ["checkX", "titleX", "secondX", "whoRight"] as const) {
    expect(new Set(rows.map((r) => r[column])).size, `${where}: ${column}`).toBe(1);
  }
  expect(rows[0]!.secondX, `${where}: reason under the title`).toBe(rows[0]!.titleX);
  for (const r of rows) {
    expect(r.whoOff, `${where}: initials centred`).toBeLessThanOrEqual(1);
    expect(r.textRight, `${where}: text left of the initials`).toBeLessThanOrEqual(r.whoLeft);
  }
}

async function axe(page: Page, where: string): Promise<void> {
  await animationsDone(page);
  const findings = await axeFindings(page);
  expect(findings, `${where}\n${describeFindings(findings)}`).toEqual([]);
}

test("12 closed tasks and long titles: widths, light and dark, alignment, axe (AC2, AC9)", async ({
  page,
}, testInfo) => {
  test.setTimeout(300_000);
  const w = await seedEverything();
  await loginAs(page, w.wedding.founder, uniqueIp());
  const phone = testInfo.project.name === "mobile";
  const widths = phone ? [320, 360, 390] : [1024, 1280, 1680];

  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    for (const width of widths) {
      const at = `${width}-${scheme}`;
      await page.setViewportSize({ width, height: phone ? 740 : 900 });
      // the notice comes back: nothing read on this device
      await page.goto("/percorso");
      await page.evaluate(() => window.localStorage.clear());

      await page.goto("/");
      await expect(homeRow(page)).toContainText("12 compiti si sono chiusi da soli");
      expect(await overflow(page), `home ${at}`).toBeLessThanOrEqual(0);
      const homeBoxes = await homeRow(page).evaluate((link) => {
        const box = (el: Element) => el.getBoundingClientRect();
        const icon = link.querySelector("svg")!;
        const range = document.createRange();
        range.selectNodeContents(link);
        const texts = [...link.querySelectorAll("*")].filter(
          (el) => !el.closest("svg") && el.childElementCount === 0 && el.textContent!.trim(),
        );
        return {
          iconRight: box(icon).right,
          iconMid: box(icon).y + box(icon).height / 2,
          textLeft: Math.min(...texts.map((el) => box(el).left)),
          textTop: Math.min(...texts.map((el) => box(el).top)),
          textBottom: Math.max(...texts.map((el) => box(el).bottom)),
          left: Math.round(box(link).left),
          right: Math.round(box(link).right),
        };
      });
      expect(homeBoxes.iconRight, `home ${at}: icon beside the text`).toBeLessThanOrEqual(
        homeBoxes.textLeft,
      );
      expect(homeBoxes.iconMid).toBeGreaterThan(homeBoxes.textTop);
      expect(homeBoxes.iconMid).toBeLessThan(homeBoxes.textBottom);
      // the other boxes stream in: the row is judged among them, and is as wide as they are together
      await expect(page.locator('[data-slot="skeleton"]')).toHaveCount(0);
      const card = (await cardOf(page.getByText("Da fare adesso", { exact: true })).boundingBox())!;
      if (phone) {
        expect([homeBoxes.left, homeBoxes.right], `home ${at}: width of the row`).toEqual([
          Math.round(card.x),
          Math.round(card.x + card.width),
        ]);
      } else {
        expect(homeBoxes.right, `home ${at}: right edge of the row`).toBe(
          Math.round(card.x + card.width),
        );
      }
      await homeRow(page).scrollIntoViewIfNeeded();
      if (phone) await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await shot(page, `home-${at}`);
      await axe(page, `home ${at}`);

      await page.goto("/percorso");
      await expect(notice(page)).toContainText("12 compiti risultano già fatti.");
      await openAllGroups(page);
      expect(await overflow(page), `percorso ${at}`).toBeLessThanOrEqual(0);
      const sides = async (of: Locator) => {
        const box = (await of.boundingBox())!;
        return [Math.round(box.x), Math.round(box.x + box.width)];
      };
      expect(await sides(notice(page)), `notice ${at}: width`).toEqual(
        await sides(cardOf(page.getByTestId("reference-status").filter({ visible: true }))),
      );
      await page.evaluate(() => window.scrollTo(0, 0)); // opening the groups scrolled down
      await shot(page, `notice-${at}`);
      await axe(page, `percorso, notice ${at}`);

      await notice(page).getByRole("button", { name: "Vedi quali" }).click();
      await expect(notice(page)).toHaveCount(0);
      await expect(page.getByTestId("task-auto-reason")).toHaveCount(12);
      await expectAligned(page, at);
      expect(await overflow(page), `fatti ${at}`).toBeLessThanOrEqual(0);
      await shot(page, `fatti-${at}`);
      await axe(page, `percorso, fatti ${at}`);

      const detail = await openTask(page, "Confermare la location");
      await expect(detail.getByTestId("task-auto-done")).toContainText(
        "Fatto: la location è concordata e la caparra è pagata.",
      );
      expect(await overflow(page), `detail ${at}`).toBeLessThanOrEqual(0);
      if (SHOTS) {
        await animationsDone(page);
        await page.screenshot({ path: `${SHOTS}/detail-${at}.png` });
      }
      await axe(page, `percorso, detail ${at}`);
    }
  }
});

test("one task only, no date, no guests: singular notice, narrowest and widest (AC5, AC9)", async ({
  page,
}, testInfo) => {
  // "Non lo so ancora" at onboarding, the rite written later in Settings
  const w = await seedWedding({ rite: "unknown" });
  const rite = await w.wedding.founderClient
    .from("weddings")
    .update({ rite: "civile" })
    .eq("id", w.weddingId);
  expect(rite.error).toBeNull();
  await loginAs(page, w.wedding.founder, uniqueIp());
  const phone = testInfo.project.name === "mobile";
  const width = phone ? 320 : 1680;
  await page.setViewportSize({ width, height: phone ? 700 : 900 });
  await page.goto("/");
  await expect(homeRow(page)).toContainText("1 compito si è chiuso da solo");
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await shot(page, `empty-home-${width}`);
  await axe(page, "home, one task");
  await page.goto("/percorso");
  await expect(notice(page)).toContainText(
    "1 compito risulta già fatto. Lo dicono le altre pagine dell'app. Se non è così, riapritelo: non si chiuderà più da solo.",
  );
  await openAllGroups(page);
  await shot(page, `empty-notice-${width}`);
  await notice(page).getByRole("button", { name: "Vedi quali" }).click();
  await expect(row(page, "Scegliere il rito")).toBeInViewport();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await shot(page, `empty-fatti-${width}`);
  await axe(page, "percorso, one task");
});
