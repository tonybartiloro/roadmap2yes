// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, NO_TEXTS } from "@/features/invites/data";
import type { GuestsSnapshot } from "./data";
import { GuestsScreen } from "./GuestsScreen";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/invitati" }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }), Toaster: () => null }));
vi.mock("./actions", () => ({}));
vi.mock("./seats-actions", () => ({}));
vi.mock("@/features/rsvp/actions", () => ({}));
vi.mock("@/features/invites/actions", () => ({}));
vi.mock("@/features/invites/fonts", () => ({ inviteFonts: { garamond: "serif", italiana: "serif" }, inviteFontClassName: "" }));
vi.mock("@/features/invites/public/player", () => ({
  motionChoice: () => "reduced",
  createInvitePlayer: () => ({ show() {}, play() {}, dispose() {}, freeze() {}, stats: () => null }),
}));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
afterEach(cleanup);

const snapshot: GuestsSnapshot = { guests: [], groups: [], tables: [], schemaLevel: "m2" } as never;
const invites = {
  state: { settings: DEFAULT_SETTINGS, texts: NO_TEXTS, date: null, datePeriod: false, place: null, openLinkIds: [] },
  partnerA: "Jolanda",
  partnerB: "Tito",
} as const;

describe("Inviti next to Persone and Tavoli", () => {
  it("the tab is there with the three blocks", async () => {
    render(<GuestsScreen snapshot={snapshot} partners={{ a: "Jolanda", b: "Tito" }} canWrite invites={invites} />);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Persone", "Tavoli", "Inviti"]);
    await userEvent.click(screen.getByRole("tab", { name: "Inviti" }));
    expect(await screen.findByRole("heading", { name: "Riepilogo" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Aspetto" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Messaggi" })).toBeTruthy();
  });

  it("without the invitation tables there is no tab", () => {
    render(<GuestsScreen snapshot={snapshot} partners={{ a: "Jolanda", b: "Tito" }} canWrite />);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Persone", "Tavoli"]);
  });
});
