// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Breadcrumbs } from "./Breadcrumbs";
import { TRAILS } from "./trails";

afterEach(cleanup);

const nav = () => screen.getByRole("navigation", { name: "Pagine sopra questa" });

test("the arrow goes up one page, the names go to every page above", () => {
  render(<Breadcrumbs trail={TRAILS["/budget/fornitori/[id]"]} />);
  const links = within(nav()).getAllByRole("link");
  expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
    // a phone, then a computer, where the list of the suppliers is beside this one
    ["Indietro: Fornitori", "/budget/fornitori"],
    ["Indietro: Soldi", "/budget"],
    ["Soldi", "/budget"],
    ["Fornitori", "/budget/fornitori"],
  ]);
});

test("the section is called as in the menu of each width", () => {
  render(<Breadcrumbs trail={TRAILS["/altro/aspetto"]} />);
  const name = within(nav()).getAllByRole("link")[1]!;
  expect([...name.children].map((span) => [span.textContent, span.className])).toEqual([
    ["Altro", "lg:hidden"],
    ["Opzioni", "hidden lg:inline"],
  ]);
});

test("a page with its own entry in the computer's menu has the row only below 1024 px", () => {
  const { rerender } = render(<Breadcrumbs trail={TRAILS["/regali"]} />);
  expect(nav().className).toContain("lg:hidden");
  rerender(<Breadcrumbs trail={TRAILS["/regali/anteprima"]} />);
  expect(nav().className).not.toContain("lg:hidden");
});

test("only one arrow at each width", () => {
  render(<Breadcrumbs trail={TRAILS["/budget/fornitori/[id]"]} />);
  const [narrow, wide] = within(nav()).getAllByRole("link");
  expect(narrow!.className.split(" ")).toContain("lg:hidden");
  expect(wide!.className.split(" ")).toEqual(expect.arrayContaining(["hidden", "lg:inline-flex"]));
  expect(wide!.className.split(" ")).not.toContain("inline-flex");
});

test("no page above, no row", () => {
  render(<Breadcrumbs trail={[]} />);
  expect(screen.queryByRole("navigation")).toBeNull();
});
