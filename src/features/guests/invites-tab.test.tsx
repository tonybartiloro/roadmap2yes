// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
const actions = vi.hoisted(() => ({ saveText: vi.fn(), saveSettings: vi.fn(), reload: vi.fn() }));
vi.mock("@/features/invites/actions", () => ({
  saveTextAction: actions.saveText,
  saveSettingsAction: actions.saveSettings,
  reloadInvitesAction: actions.reload,
}));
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

  it("after a save, Persone and back shows the saved text, and the next save names the new version", async () => {
    actions.saveText.mockImplementation(async ({ value, version }: { value: string; version: number }) => ({
      ok: true,
      value,
      version: version + 1,
    }));
    render(<GuestsScreen snapshot={snapshot} partners={{ a: "Jolanda", b: "Tito" }} canWrite invites={invites} />);
    await userEvent.click(screen.getByRole("tab", { name: "Inviti" }));
    const phrase = async () => (await screen.findByLabelText("Frase dell'invito")) as HTMLTextAreaElement;
    fireEvent.change(await phrase(), { target: { value: "Vi aspettiamo a Fiesole" } });
    await userEvent.click(screen.getByRole("button", { name: "Salva la frase" }));
    await userEvent.click(screen.getByRole("tab", { name: "Persone" }));
    await userEvent.click(screen.getByRole("tab", { name: "Inviti" }));
    expect((await phrase()).value).toBe("Vi aspettiamo a Fiesole");
    fireEvent.change(await phrase(), { target: { value: "Vi aspettiamo tutti" } });
    await userEvent.click(screen.getByRole("button", { name: "Salva la frase" }));
    expect(actions.saveText.mock.calls.map(([call]) => call.version)).toEqual([0, 1]);
  });

  it("asked by the address (the tile of Home), the tab is the first one shown; without the tables it is Persone", () => {
    const common = { snapshot, partners: { a: "Jolanda", b: "Tito" }, canWrite: true, openInvites: true };
    const chosen = () => screen.getByRole("tab", { selected: true }).textContent;
    const { unmount } = render(<GuestsScreen {...common} invites={invites} />);
    expect(chosen()).toBe("Inviti");
    unmount();
    render(<GuestsScreen {...common} />);
    expect(chosen()).toBe("Persone");
  });

  it("the address follows the tab: `?vista=inviti` goes away, and Inviti opens also from the room (FEAT-2026-033)", async () => {
    window.history.replaceState(null, "", "/invitati?vista=inviti");
    const common = { snapshot, partners: { a: "Jolanda", b: "Tito" }, canWrite: true, invites };
    const chosen = () => screen.getByRole("tab", { selected: true }).textContent;
    const { unmount } = render(<GuestsScreen {...common} openInvites />);
    await userEvent.click(screen.getByRole("tab", { name: "Tavoli" }));
    expect(chosen()).toBe("Tavoli");
    expect(window.location.search).toBe("");
    unmount();

    window.history.replaceState(null, "", "/invitati?vista=sala");
    render(<GuestsScreen {...common} initialVista="sala" />);
    expect(chosen()).toBe("Tavoli");
    await userEvent.click(screen.getByRole("tab", { name: "Inviti" }));
    expect(chosen()).toBe("Inviti");
    expect(window.location.search).toBe("");
    window.history.replaceState(null, "", "/invitati");
  });

  it("without the invitation tables there is no tab", () => {
    render(<GuestsScreen snapshot={snapshot} partners={{ a: "Jolanda", b: "Tito" }} canWrite />);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Persone", "Tavoli"]);
  });
});
