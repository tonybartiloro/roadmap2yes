import { readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { NAV_ITEMS } from "./AppNav";
import { TRAILS, trailOf, type Trail } from "./trails";

const ROOT = join(process.cwd(), "src/app/(app)");

/** The addresses of the signed-in pages, without the route groups. */
const ROUTES = (readdirSync(ROOT, { recursive: true }) as string[])
  .map((file) => `/${file.replaceAll("\\", "/")}`)
  .filter((file) => file.endsWith("/page.tsx"))
  .map((file) => file.replace(/\/page\.tsx$/, "").replace(/\/\([^/]+\)/g, "") || "/");

const narrowMenu = NAV_ITEMS.filter((item) => item.only !== "wide").map((item) => item.href);
/** A tab of Invitati, not a page below it: its tabs are the way back. */
const TAB_PAGES = ["/invitati/foto"];

test("every page that the phone's menu does not reach says what is above it", () => {
  const inner = ROUTES.filter((r) => !narrowMenu.includes(r) && !TAB_PAGES.includes(r));
  expect(inner.length).toBeGreaterThan(30);
  expect(Object.keys(TRAILS).sort()).toEqual(inner.sort());
});

test.each(Object.entries(TRAILS) as [string, Trail][])(
  "%s: starts from a section, and every step is a real page",
  (route, trail) => {
    expect(narrowMenu).toContain(trail[0]!.href);
    for (const { href } of trail) {
      expect(ROUTES).toContain(href.split("?")[0]);
      expect(href).not.toBe(route);
    }
  },
);

test.each([
  ["/scelte/location", "/scelte/[key]"],
  ["/budget/costi", "/budget/costi"],
  ["/budget/0b9c", "/budget/[id]"],
  ["/budget/fornitori/0b9c", "/budget/fornitori/[id]"],
  ["/altro/foto-ospiti/drive", "/altro/foto-ospiti/drive"],
  ["/altro/testi-email/invito", "/altro/testi-email/[email]"],
  ["/guida", "/guida"],
  ["/guida/budget", "/guida/[...pagina]"],
] as const)("the address %s is the page %s", (address, route) => {
  expect(trailOf(address)).toBe(TRAILS[route]);
});

test.each(["/", "/budget", "/invitati", "/altro", "/invitati/foto"])(
  "%s has nothing above it",
  (address) => {
    expect(trailOf(address)).toBeUndefined();
  },
);
