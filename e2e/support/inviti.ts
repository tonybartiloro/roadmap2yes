import type { Browser, BrowserContext, Locator, Page, Request, TestInfo } from "@playwright/test";
import {
  addGuest,
  addGuestGroup,
  addRsvpLink,
  chooseDate,
  chooseLocation,
  romeDate,
  seedWedding,
  type SeededLink,
  type SeededWedding,
} from "./seed";
import { expect, newSession, uniqueIp } from "./fixtures";

/**
 * Helpers of the invitation specs (FEAT-2026-026, T14). Invented data only: the couple is Jolanda and Tito, the guests
 * are Anna, Luca, Marta, Paolo, Sofia, Leo and Nina, mails `@example.test`.
 */

export const COUPLE = { a: "Jolanda", b: "Tito" } as const;
export const FAMILY = ["Anna", "Luca", "Marta", "Paolo", "Sofia", "Leo", "Nina"] as const;

export type InvitedFamily = {
  w: SeededWedding;
  groupId: string;
  ids: string[];
  names: string[];
  link: SeededLink;
};

/** The route `/rsvp/<token>` of a link as a guest opens it: its own fake address, so no limiter is shared. */
export async function openAsGuest(
  page: Page,
  path: string,
  query = "",
  waitUntil: "load" | "commit" | "domcontentloaded" = "load",
) {
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": uniqueIp() });
  await page.goto(path + query, { waitUntil });
}

export const layerOf = (page: Page) => page.locator("[data-invite-layer]");
/** The layer is in the page and React owns it (never act before this: the early script is the only one there). */
export const hydratedLayer = async (page: Page) => {
  const layer = layerOf(page);
  await expect(layer).toHaveAttribute("data-hydrated", "true");
  return layer;
};

/** A wedding with the couple's names, a chosen date and place, one group of `names` and its link. */
export async function seedInvited(
  options: {
    names?: readonly string[];
    categories?: Record<string, "adult" | "child" | "infant">;
    partyOnly?: readonly string[];
    /** `true` = the link opens the invitation (an invitation sent); `false` = a link of before, today's page. */
    sent?: boolean;
    date?: boolean;
    /** The dates in play (`YYYY-MM-DD`), the first one chosen: for `moveDate` to another one later. */
    dates?: readonly [string, ...string[]];
    place?: boolean;
    groupName?: string;
    withPartnerB?: boolean;
  } = {},
): Promise<InvitedFamily> {
  const names = [...(options.names ?? ["Anna", "Luca", "Sofia"])];
  const dates = options.dates ?? [romeDate(200)];
  const w = await seedWedding({
    templateTasks: false,
    names: { a: COUPLE.a, b: COUPLE.b },
    scenarios:
      options.date === false
        ? []
        : dates.map((date_from) => ({ kind: "fixed", date_from, label: "Prova" })),
    ...(options.withPartnerB === undefined ? {} : { withPartnerB: options.withPartnerB }),
  });
  if (options.date !== false) await chooseDate(w, dates[0]);
  if (options.place !== false) await chooseLocation(w, "Villa Aurora", "Siena");
  const groupId = await addGuestGroup(w, options.groupName ?? "Famiglia Esempio");
  const ids: string[] = [];
  for (const name of names) {
    ids.push(
      await addGuest(w, {
        firstName: name,
        lastName: "Esempio",
        groupId,
        category: options.categories?.[name] ?? "adult",
        email: `${name.toLowerCase().replaceAll(" ", ".")}@example.test`,
      }),
    );
  }
  if (options.partyOnly?.length) {
    const party = ids.filter((_, i) => options.partyOnly!.includes(names[i]!));
    const marked = await w.wedding.founderClient
      .from("guests")
      .update({ party_only: true })
      .in("id", party);
    if (marked.error) throw new Error(`seed: party only: ${marked.error.message}`);
  }
  const link = await addRsvpLink(w, { groupId });
  if (options.sent !== false) await sendInvite(w, link);
  return { w, groupId, ids, names, link };
}

/** "Manda l'invito" at the database: the link now opens the invitation (the couple's own call, never the service key). */
export async function sendInvite(w: SeededWedding, link: SeededLink): Promise<void> {
  const marked = await w.wedding.founderClient.rpc("rsvp_mark_shared", {
    p_link_id: link.linkId,
    p_invite: true,
  } as never);
  if (marked.error) throw new Error(`seed: send invite: ${marked.error.message}`);
}

/**
 * For `test.use`, in the specs that open the link sheet or the queue but do not test the animation: the preview stays
 * the still card. Without a graphics card (CI) preparing the scene holds the page's only thread for about 5 s, and
 * everything the test waits for comes after it. The animated preview is proved in `inviti.*.spec.ts`.
 */
export const STILL_PREVIEW = { contextOptions: { reducedMotion: "reduce" } } as const;

/** The recipient's title in the queue "Invia i link"; the preview below it has a title of the same level. */
export const queueTitle = (queue: Locator) =>
  queue.getByRole("heading", { level: 3 }).filter({ hasNotText: /^Anteprima per / });

/** For `page.addInitScript`: a browser without Web Share (desktop Chromium, an old WebView), whatever this one has. */
export const withoutShare = () => {
  try {
    delete (Navigator.prototype as unknown as { share?: unknown }).share;
  } catch {}
  try {
    delete (navigator as unknown as { share?: unknown }).share;
  } catch {}
};

/** "Manda solo il messaggio" where there is no Web Share: an address of WhatsApp. The text that leaves with it. */
export async function whatsappTextOf(root: Locator): Promise<string> {
  const href = (await root
    .getByRole("link", { name: "Manda solo il messaggio" })
    .getAttribute("href"))!;
  expect(href.startsWith("https://wa.me/?text=")).toBe(true);
  return decodeURIComponent(href.slice("https://wa.me/?text=".length));
}

/**
 * A send that does not go through (share closed, copy refused). The mark leaves with the tap and is taken back right
 * after (by the id of its copy), and meanwhile the sheet ignores other taps. Resolves when the mark was taken back and
 * the sheet is free: the list is asked for again only then. After this, "not sent" in the database is final.
 */
export async function cancelledSend(page: Page, tap: () => Promise<void>): Promise<void> {
  let takenBack = false;
  const here = (r: Request) => new URL(r.url()).pathname === "/invitati";
  page.on("response", (r) => {
    const request = r.request();
    if (request.method() === "POST" && here(request) && request.postData()?.includes('"sentId"')) {
      takenBack = true;
    }
  });
  const free = page.waitForRequest((r) => takenBack && r.method() === "GET" && here(r));
  await tap();
  await free;
}

/** Style, colours, times of the couple, through their own RPC. Reads the version first. */
export async function chooseLook(
  w: SeededWedding,
  fields: Record<string, string | number | null>,
): Promise<void> {
  const db = w.wedding.founderClient;
  const read = await db
    .from("invite_settings")
    .select("version")
    .eq("wedding_id", w.weddingId)
    .maybeSingle();
  const saved = await db.rpc("invite_settings_save", {
    p_expected_version: read.data?.version ?? 0,
    p_fields: fields as never,
  });
  if (saved.error) throw new Error(`seed: invite settings: ${saved.error.message}`);
}

/** Every request of a page, as `METHOD url`, for the assertions on what the browser asks for. */
export function recordRequests(page: Page): {
  urls: string[];
  outside: (origin: string) => string[];
} {
  const urls: string[] = [];
  page.on("request", (r) => urls.push(r.url()));
  return {
    urls,
    outside: (origin) =>
      urls.filter((u) => !u.startsWith(origin) && !/^(data|blob|about):/.test(u)),
  };
}

/** Errors the browser would show: page errors, console errors, failed requests, 5xx. */
export function watchProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console: ${m.text()}`);
  });
  page.on("response", (r) => {
    if (r.status() >= 500) problems.push(`${r.status()} ${new URL(r.url()).pathname}`);
  });
  page.on("requestfailed", (r) => {
    const failure = r.failure()?.errorText ?? "";
    // the browser cancels a request when the page goes away or a route is aborted on purpose
    if (!/ABORTED/i.test(failure)) problems.push(`failed ${new URL(r.url()).pathname} ${failure}`);
  });
  return problems;
}

/** The guest on a second, clean browser context (no cookies of the couple), same device as the project. */
export async function guestSession(
  browser: Browser,
  testInfo: TestInfo,
): Promise<{ context: BrowserContext; page: Page }> {
  const session = await newSession(browser, testInfo);
  await session.context.setExtraHTTPHeaders({ "x-forwarded-for": uniqueIp() });
  return session;
}

/**
 * Opens a link with the page's own scripts held back (a slow phone), lets `act` use the server HTML, then releases
 * them. Resolves when the layer is in the page, or the page is back to the answers (when `act` left it).
 */
export async function beforeInviteHydration(
  page: Page,
  path: string,
  act: () => Promise<void>,
): Promise<void> {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  const chunks = /\/_next\/static\/chunks\/.*\.js(\?.*)?$/;
  await page.route(chunks, async (route) => {
    await held;
    await route.continue();
  });
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": uniqueIp() });
  await page.goto(path, { waitUntil: "commit" });
  await layerOf(page).waitFor({ state: "attached" });
  // there from the first paint; "Apri" only comes with the envelope (or when the loading gives up)
  await expect(layerOf(page).getByRole("link", { name: "Salta" })).toBeVisible();
  await act();
  release();
  await page.waitForFunction(
    () => {
      const layer = document.querySelector("[data-invite-layer]");
      const left = !layer || layer.getAttribute("data-hydrated") === "true";
      const root = document.querySelector("[data-invite-page]");
      return left && root !== null && Object.keys(root).some((k) => k.startsWith("__react"));
    },
    undefined,
    { timeout: 30_000 },
  );
  await page.unroute(chunks);
}

/** The bounding boxes of every control that can be tapped inside `root`: none smaller than 44 px (design 6). */
export async function smallTargets(page: Page, root: string, minimum = 44): Promise<string[]> {
  return page.evaluate(
    ({ root, minimum }) => {
      const found: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>(
        `${root} button, ${root} a[href], ${root} input:not([type=hidden]), ${root} select, ${root} [role=radio], ${root} [role=checkbox]`,
      )) {
        if (!el.checkVisibility()) continue;
        // a radio inside a label is tapped through its label
        const box = (el.closest("label") ?? el).getBoundingClientRect();
        if (box.width === 0 || box.height === 0) continue;
        if (el.classList.contains("sr-only")) continue;
        if (box.height < minimum - 0.5 || box.width < minimum - 0.5) {
          found.push(
            `${el.tagName.toLowerCase()} "${(el.textContent ?? "").trim().slice(0, 30)}" ${Math.round(box.width)}x${Math.round(box.height)}`,
          );
        }
      }
      return found;
    },
    { root, minimum },
  );
}

/** No sideways scroll at this width. */
export async function noSidewaysScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, "the page scrolls sideways").toBeLessThanOrEqual(0);
}
