// @vitest-environment jsdom
import { existsSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { HELP_PAGES, HelpLink, type HelpRoute } from "./HelpLink";

afterEach(() => cleanup());

describe("HelpLink", () => {
  it("is a link named Aiuto that opens the guide page of the section", () => {
    render(<HelpLink route="/invitati" />);
    const link = screen.getByRole("link", { name: "Aiuto" });
    expect(link.getAttribute("href")).toBe("/guida/invitati");
  });

  it("opens the Sala page from the Sala view of Invitati", () => {
    render(<HelpLink route="/invitati?vista=sala" />);
    expect(screen.getByRole("link", { name: "Aiuto" }).getAttribute("href")).toBe(
      "/guida/sala-e-posti",
    );
  });

  it("opens the Inviti page from the Inviti tab of Invitati", () => {
    render(<HelpLink route="/invitati?vista=inviti" />);
    expect(screen.getByRole("link", { name: "Aiuto" }).getAttribute("href")).toBe("/guida/inviti");
  });

  it("opens the guide of the photos from the Foto page and from its options page", () => {
    render(<HelpLink route="/invitati/foto" />);
    expect(screen.getByRole("link", { name: "Aiuto" }).getAttribute("href")).toBe(
      "/guida/foto-degli-ospiti",
    );
    cleanup();
    render(<HelpLink route="/altro/foto-ospiti" />);
    expect(screen.getByRole("link", { name: "Aiuto" }).getAttribute("href")).toBe(
      "/guida/foto-degli-ospiti",
    );
  });

  it("keeps the text in the DOM and hides it visually only below 360 px", () => {
    render(<HelpLink route="/budget" />);
    const text = screen.getByText("Aiuto");
    expect(text.className).toContain("max-[359px]:sr-only");
  });

  it("maps every section to a guide page that exists in docs/functional", () => {
    for (const [route, page] of Object.entries(HELP_PAGES) as [HelpRoute, string][]) {
      expect(existsSync(join(process.cwd(), "docs", "functional", `${page}.md`)), route).toBe(true);
    }
  });
});
