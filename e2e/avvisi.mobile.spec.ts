/**
 * The phone alerts (FEAT-2026-039, ADR-0022) in Chromium. The subscription of the browser is pretended (no push
 * service is ever reached), the server's send is written to a file (`support/push-divert.cjs`) and then handed
 * to the real service worker, as the push service would. Invented data only.
 */
import { readFileSync } from "node:fs";
import type { BrowserContext, Page } from "@playwright/test";
import { sql } from "../tests/acceptance/support/sql";
import { pretendBrowser } from "../tests/support/push-stand-in";
import { loginAs, signOut } from "./support/auth";
import { axeFindings, describeFindings } from "./support/axe";
import { expect, test, uniqueIp } from "./support/fixtures";
import { seedGiorno } from "./support/giorno";
import { sayYes } from "./support/programma";
import { addGuest, addRsvpLink, type SeededWedding } from "./support/seed";

// the full Chromium: the headless shell refuses notifications whatever is granted
test.use({ channel: "chromium" });
test.describe.configure({ timeout: 150_000 });

let wedding: SeededWedding;
let phone: ReturnType<typeof pretendBrowser>;

/** The browser says it is subscribed with our keys; nothing is asked of any push service. */
async function pretendPush(context: BrowserContext) {
  await context.grantPermissions(["notifications"]);
  await context.addInitScript(
    ({ endpoint, p256dh, auth }) => {
      const bytes = (value: number[]) => new Uint8Array(value).buffer;
      const subscription = {
        endpoint,
        options: {},
        getKey: (name: string) => bytes(name === "p256dh" ? p256dh : auth),
        unsubscribe: async () => {
          localStorage.removeItem("e2e-subscribed");
          return true;
        },
      };
      const current = async () => (localStorage.getItem("e2e-subscribed") ? subscription : null);
      PushManager.prototype.getSubscription = current as never;
      PushManager.prototype.subscribe = async () => {
        localStorage.setItem("e2e-subscribed", "1");
        return subscription as never;
      };
    },
    { endpoint: phone.endpoint, p256dh: [...phone.p256dh], auth: [...phone.auth] },
  );
}

test.beforeEach(async ({ context }) => {
  phone = pretendBrowser(
    test.info().title.includes("never answers") ? `silent-${Date.now()}` : undefined,
  );
  wedding = (await seedGiorno()).w;
  await pretendPush(context);
});

test.afterEach(() => {
  sql(`delete from public.push_devices where wedding_id = '${wedding.weddingId}'`);
});

/** This wedding's devices, as their owner reads them (the secret key has no grant on the table). */
const devices = async () =>
  (await wedding.wedding.founderClient.from("push_devices").select("show_names")).data;

/** The texts the server has sent to this phone, decrypted. */
function sent(): string[] {
  let lines: string[] = [];
  try {
    lines = readFileSync(process.env.E2E_PUSH_OUT!, "utf8").split("\n").filter(Boolean);
  } catch {
    // nothing sent yet
  }
  return lines
    .map((line) => JSON.parse(line) as { url: string; body: string })
    .filter((one) => one.url === phone.endpoint)
    .map((one) => phone.read(Buffer.from(one.body, "base64")));
}

async function switchOn(page: Page) {
  await page.goto("/altro/avvisi");
  const toggle = page.getByRole("switch", { name: "Avvisami su questo telefono" });
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(page.getByRole("button", { name: "Manda un avviso di prova" })).toBeVisible();
}

type WorkerScope = {
  registration: ServiceWorkerRegistration;
  clients: { matchAll: () => Promise<unknown[]>; openWindow: (url: string) => Promise<null> };
  dispatchEvent: (event: Event) => void;
  asked?: { title: string; options: NotificationOptions }[];
  show: ServiceWorkerRegistration["showNotification"];
};

/**
 * Hands a message to the service worker like a push service does, and reads what the worker asked to show.
 * Not the browser's list: full Chromium drops now and then a notification it has just accepted
 * (`showNotification` resolves, `getNotifications` stays empty, also from a page and with no push at all).
 */
async function deliver(page: Page, data: string): Promise<string[]> {
  const [worker] = page.context().serviceWorkers();
  await worker!.evaluate(() => {
    const scope = self as unknown as WorkerScope;
    if (!scope.asked) {
      scope.show = scope.registration.showNotification.bind(scope.registration);
      scope.registration.showNotification = (title, options) => {
        scope.asked!.push({ title, options: options! });
        return scope.show(title, options);
      };
    }
    scope.asked = [];
  });
  const cdp = await page.context().newCDPSession(page);
  const registration = new Promise<string>((done) => {
    cdp.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
      const mine = registrations.find((one) => !one.isDeleted);
      if (mine) done(mine.registrationId);
    });
  });
  await cdp.send("ServiceWorker.enable");
  await cdp.send("ServiceWorker.deliverPushMessage", {
    origin: new URL(page.url()).origin,
    registrationId: await registration,
    data,
  });
  const titles = () =>
    worker!.evaluate(() => (self as unknown as WorkerScope).asked!.map((one) => one.title));
  await expect.poll(titles).toHaveLength(1);
  await cdp.detach();
  return titles();
}

/** A tap on the alert just delivered: where it leads, and whether it was closed. */
async function tap(page: Page) {
  const [worker] = page.context().serviceWorkers();
  return worker!.evaluate(async () => {
    const scope = self as unknown as WorkerScope;
    const { title, options } = scope.asked![0]!;
    let notification: Notification | undefined;
    // the event needs a real notification: shown again if the browser dropped it (see `deliver`)
    for (let i = 0; !notification && i < 20; i += 1) {
      await scope.show(title, options);
      [notification] = await scope.registration.getNotifications();
    }
    let address = "";
    let closed = false;
    const close = notification!.close.bind(notification);
    notification!.close = () => ((closed = true), close());
    scope.clients.matchAll = async () => [];
    scope.clients.openWindow = async (url) => ((address = url), null);
    const Click = (self as unknown as Record<string, new (t: string, i: object) => Event>)[
      "NotificationEvent"
    ]!;
    scope.dispatchEvent(new Click("notificationclick", { notification }));
    await new Promise((done) => setTimeout(done, 200));
    return { address, closed };
  });
}

async function guestAnswers(page: Page, firstName: string) {
  const guest = await addGuest(wedding, { firstName, lastName: "Finto" });
  const link = await addRsvpLink(wedding, { guestId: guest });
  const visitor = await page.context().browser()!.newContext();
  const other = await visitor.newPage();
  await other.setExtraHTTPHeaders({ "x-forwarded-for": uniqueIp() });
  await other.goto(`${new URL(page.url()).origin}/rsvp/${link.token}`);
  const from = Date.now();
  await sayYes(other, [guest]);
  const took = Date.now() - from;
  await visitor.close();
  return took;
}

test("switch on, a guest answers, the phone says it; tap; names; test alert; Esci", async ({
  page,
}) => {
  await loginAs(page, wedding.wedding.founder, uniqueIp());
  await switchOn(page);
  const found = await axeFindings(page);
  expect(found, describeFindings(found)).toEqual([]);

  // the answer: one alert, discreet
  await guestAnswers(page, "Nina");
  await expect.poll(sent, { timeout: 60_000 }).toHaveLength(1);
  expect(sent()[0]).not.toContain("Nina");
  expect(await deliver(page, sent()[0]!)).toEqual(["È arrivata una risposta"]);

  // a tap opens the answers (the system's notification cannot be clicked: the worker gets the event)
  expect(await tap(page)).toEqual({
    address: `${new URL(page.url()).origin}/invitati`,
    closed: true,
  });

  // with the names on: who answered (and the count starts again after the app was opened)
  await page.reload();
  const names = page.getByRole("switch", { name: "Scrivi chi ha risposto" });
  await names.click();
  await expect(names).toBeChecked();
  await expect(page.getByText("Famiglia Rossi e altri 2: 6 sì, 1 no")).toBeVisible();
  await expect.poll(devices).toEqual([{ show_names: true }]);
  await guestAnswers(page, "Ada");
  await expect.poll(sent, { timeout: 60_000 }).toHaveLength(2);
  expect(sent()[1]).toContain("Ada Finto: 1 sì");

  await page.getByRole("button", { name: "Manda un avviso di prova" }).click();
  await expect(page.getByText("Mandato: dovrebbe arrivare tra pochi secondi.")).toBeVisible();
  expect(await deliver(page, sent()[2]!)).toEqual(["Avviso di prova: gli avvisi funzionano"]);

  await page.goto("/altro");
  await signOut(page);
  await expect.poll(devices).toEqual([]);
  await expect
    .poll(() =>
      page.evaluate(async () => [
        localStorage.getItem("e2e-subscribed"),
        (await navigator.serviceWorker.getRegistrations()).length,
      ]),
    )
    .toEqual([null, 0]);
});

test("a push service that never answers does not slow the guest down", async ({ page }) => {
  await loginAs(page, wedding.wedding.founder, uniqueIp());
  await switchOn(page);
  // the send of this phone is written and never answered (`support/push-divert.cjs`)
  expect(await guestAnswers(page, "Nina")).toBeLessThan(5_000);
  await expect.poll(sent, { timeout: 60_000 }).toHaveLength(1);
});

test("switching off one of the two leaves the other its service worker", async ({ page }) => {
  await loginAs(page, wedding.wedding.founder, uniqueIp());
  await switchOn(page);
  const workers = () =>
    page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);
  await page.goto("/altro/giorno");
  const copy = page.getByRole("switch", { name: "Tieni una copia per quando non c'è rete" });
  await copy.click();
  await expect(page.getByText(/^Salvata oggi alle \d\d\.\d\d$/)).toBeVisible({ timeout: 30_000 });
  // the copy goes, the alerts stay
  await copy.click();
  await expect(copy).not.toBeChecked();
  await expect.poll(workers).toBe(1);

  // and the other way round
  await copy.click();
  await expect(page.getByText(/^Salvata oggi alle \d\d\.\d\d$/)).toBeVisible({ timeout: 30_000 });
  await page.goto("/altro/avvisi");
  const alerts = page.getByRole("switch", { name: "Avvisami su questo telefono" });
  await expect(alerts).toBeChecked();
  await alerts.click();
  await expect(alerts).not.toBeChecked();
  await expect.poll(workers).toBe(1);
});
