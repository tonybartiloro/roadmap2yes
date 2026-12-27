// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PageHero } from "./PageHero";
import { RsvpFooter } from "./RsvpFooter";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
afterEach(() => cleanup());

describe("the logo of the guest page", () => {
  it("is named once, before the h1, without links; the one at the foot says nothing", () => {
    const { container } = render(
      <>
        <PageHero couple={["Giulia", "Marco"]} dateLabel="sabato" locationLabel="Roma" />
        <RsvpFooter couple={["Giulia", "Marco"]} />
      </>,
    );
    const logos = screen.getAllByRole("img", { name: "roadmap2yes" });
    expect(logos).toHaveLength(1);
    const logo = logos[0]!;
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(logo.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(logo.closest("a")).toBeNull();
    expect(logo.closest("h1")).toBeNull();
    expect(container.querySelectorAll("a")).toHaveLength(0);
    expect(screen.getAllByRole("heading")).toHaveLength(1);
  });
});
