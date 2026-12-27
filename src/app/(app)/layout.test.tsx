// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AppLayout from "./layout";

const names = vi.hoisted(() => ({ value: "Jolanda & Tito" as string | null }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/regali",
  useRouter: () => ({ prefetch: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/email", () => ({ loadEmailState: async () => "unknown" }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/components/nav-visibility", () => ({
  navVisibility: async () => ({ guests: false, gifts: true }),
}));
vi.mock("@/components/couple-names", () => ({ loadCoupleNames: async () => names.value }));

afterEach(() => cleanup());

const show = async () => render(await AppLayout({ children: <p>pagina</p> }));

describe("AppLayout", () => {
  it("has a phone banner with one link to Home named once, and no heading", async () => {
    await show();
    const banner = screen.getByRole("banner");
    const link = within(banner).getByRole("link", { name: "roadmap2yes, home" });
    expect(link.getAttribute("href")).toBe("/");
    expect(within(banner).queryAllByRole("img")).toHaveLength(0);
    expect(screen.queryAllByRole("heading")).toHaveLength(0);
  });

  it("logo row: primary colour, 44 px, not sticky, phone only, not printed, gone under the Home pill", async () => {
    await show();
    const banner = screen.getByRole("banner");
    const link = within(banner).getByRole("link");
    expect(link.className).toContain("text-primary");
    expect(link.className).toContain("h-11");
    expect(banner.className).toContain("md:hidden");
    expect(banner.className).toContain("print:hidden");
    expect(banner.className).toContain("pt-[calc(env(safe-area-inset-top)+6px)]");
    expect(banner.className).toContain("group-has-[[data-brand-pill]]/shell:hidden");
    expect(banner.className).not.toMatch(/sticky|fixed/);
  });

  it("hands the permissions and the names to the menu, and keeps the content clear of the bar", async () => {
    await show();
    const nav = screen.getByRole("navigation", { name: "Principale" });
    expect(nav.hasAttribute("data-app-nav")).toBe(true);
    expect(within(nav).getByText("Jolanda & Tito")).toBeTruthy();
    expect(within(nav).queryByRole("link", { name: "Invitati" })).toBeNull();
    expect(screen.getByRole("main").className).toContain("pb-[calc(var(--bar-space)+0.75rem)]");
    expect(screen.getByRole("link", { name: "Vai al contenuto" }).getAttribute("href")).toBe(
      "#contenuto",
    );
  });
});
