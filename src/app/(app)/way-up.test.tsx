// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import type { ComponentType } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import AccountLoading from "./altro/account/loading";
import PhotoOptionsError from "./altro/foto-ospiti/error";
import PhotoOptionsLoading from "./altro/foto-ospiti/loading";
import EmailTextsError from "./altro/testi-email/error";
import BudgetError from "./budget/error";
import SuppliersError from "./budget/fornitori/error";
import SuppliersLoading from "./budget/fornitori/loading";
import GuideError from "./guida/error";
import GuideLoading from "./guida/loading";
import GuestsError from "./invitati/error";
import GiftsLoading from "./regali/loading";
import ScelteError from "./scelte/error";
import ScelteLoading from "./scelte/loading";

const at = vi.hoisted(() => ({ path: "/", query: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => at.path,
  useSearchParams: () => new URLSearchParams(at.query),
  useRouter: () => ({ refresh: () => {} }),
}));

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  at.query = "";
});

const row = () => screen.queryByRole("navigation", { name: "Pagine sopra questa" });
const names = () =>
  within(row()!)
    .getAllByRole("listitem")
    .map((item) => within(item).getByRole("link").getAttribute("href"));

const failed = (Page: ComponentType<{ error: Error; retry: () => void }>) =>
  function Failed() {
    return <Page error={new Error("x")} retry={() => {}} />;
  };

test.each<[string, string, ComponentType, string[]]>([
  ["loading", "/scelte/location", ScelteLoading, ["/altro", "/scelte"]],
  ["loading", "/scelte", ScelteLoading, ["/altro"]],
  ["loading", "/altro/foto-ospiti/drive", PhotoOptionsLoading, ["/altro", "/altro/foto-ospiti"]],
  ["loading", "/budget/fornitori/1", SuppliersLoading, ["/budget", "/budget/fornitori"]],
  ["loading", "/guida", GuideLoading, ["/altro"]],
  ["loading", "/guida/budget", GuideLoading, ["/altro", "/guida"]],
  ["loading", "/regali/anteprima", GiftsLoading, ["/altro", "/regali"]],
  ["error", "/guida", failed(GuideError), ["/altro"]],
  ["error", "/scelte/location", failed(ScelteError), ["/altro", "/scelte"]],
  ["error", "/budget/fornitori/1", failed(SuppliersError), ["/budget", "/budget/fornitori"]],
  ["error", "/budget/1", failed(BudgetError), ["/budget"]],
  ["error", "/invitati/foto/scarica", failed(GuestsError), ["/invitati", "/invitati/foto"]],
  [
    "error",
    "/altro/foto-ospiti/prova",
    failed(PhotoOptionsError),
    ["/altro", "/altro/foto-ospiti"],
  ],
  ["error", "/altro/testi-email/invito", failed(EmailTextsError), ["/altro", "/altro/testi-email"]],
])("%s of %s: the way up is the one of that page", (_state, path, Page, expected) => {
  at.path = path;
  render(<Page />);
  expect(names()).toEqual(expected);
});

test("a section that fails has no row", () => {
  at.path = "/budget";
  const Page = failed(BudgetError);
  render(<Page />);
  expect(row()).toBeNull();
});

test("the forced code change offers no way out while it loads", () => {
  at.path = "/altro/account";
  const { unmount } = render(<AccountLoading />);
  expect(names()).toEqual(["/altro"]);
  unmount();
  at.query = "obbligatorio=1";
  render(<AccountLoading />);
  expect(row()).toBeNull();
});
