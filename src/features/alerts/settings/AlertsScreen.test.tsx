// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Browser } from "../device";

/** The states of the page "Avvisi sul telefono" (FEAT-2026-039), with a pretend browser and pretend actions. */
const spies = vi.hoisted(() => ({
  browser: {} as Browser,
  subscription: null as null | { endpoint: string },
  subscribe: vi.fn(),
  forget: vi.fn(),
  seen: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
  names: vi.fn(),
  test: vi.fn(),
}));
vi.mock("../subscription", async (original) => ({
  ...(await original<typeof import("../subscription")>()),
  readBrowser: () => spies.browser,
  currentSubscription: async () => spies.subscription,
  subscribeHere: spies.subscribe,
  forgetAlerts: spies.forget,
}));
vi.mock("./actions", () => ({
  seenAction: spies.seen,
  saveDeviceAction: spies.save,
  removeDeviceAction: spies.remove,
  setNamesAction: spies.names,
  testAlertAction: spies.test,
}));

import { AlertsScreen } from "./AlertsScreen";
import type { Device } from "./data";

const ANDROID: Browser = {
  userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8)",
  platform: "Linux armv8l",
  touchPoints: 5,
  standalone: false,
  canPush: true,
  permission: "granted",
};
const IPHONE: Browser = {
  ...ANDROID,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X)",
  platform: "iPhone",
};

const device = (id: string, extra: Partial<Device> = {}): Device => ({
  id,
  kind: "Android",
  showNames: false,
  refused: false,
  since: "2026-12-27T10:00:00Z",
  ...extra,
});

const view = (devices: Device[] = []) =>
  render(<AlertsScreen publicKey="BFAKE" devices={devices} />);
const card = () => screen.getByRole("region", { name: "Su questo telefono" });
const state = (value: string) =>
  waitFor(() => expect(card().getAttribute("data-state")).toBe(value));

afterEach(cleanup);

beforeEach(() => {
  window.localStorage.clear();
  spies.browser = ANDROID;
  spies.subscription = null;
  for (const spy of [spies.forget, spies.names, spies.remove]) spy.mockReset();
  spies.remove.mockResolvedValue(true);
  spies.forget.mockResolvedValue(undefined);
  spies.seen.mockReset().mockResolvedValue({ id: null });
  spies.save.mockReset().mockResolvedValue({ ok: true, id: "new", showNames: false });
  spies.subscribe.mockReset().mockResolvedValue({ endpoint: "e", p256dh: "p", auth: "a" });
  spies.test.mockReset().mockResolvedValue("sent");
  vi.stubGlobal("Notification", { requestPermission: async () => "granted" });
});

describe("what the page shows", () => {
  it.each([
    ["denied", { ...ANDROID, permission: "denied" as const }, "Gli avvisi sono bloccati"],
    ["unsupported", { ...ANDROID, canPush: false }, "Provate con una versione recente"],
    ["install", { ...IPHONE, canPush: false }, "Si fa una volta, in tre passi."],
    ["old", { ...IPHONE, userAgent: IPHONE.userAgent.replace("18_4", "16_1") }, "iOS 16.4"],
    ["ready", ANDROID, "Vi verrà chiesto il permesso"],
  ])("%s", async (name, browser, text) => {
    spies.browser = browser;
    view();
    await state(name);
    expect(card().textContent).toContain(text);
  });

  it("a subscription that vanished reads as broken; an unreachable server as unknown", async () => {
    window.localStorage.setItem("r2y-avvisi", "old");
    view([device("old")]);
    await state("broken");
  });

  it("cannot check: says so", async () => {
    window.localStorage.setItem("r2y-avvisi", "old");
    spies.subscription = { endpoint: "e" };
    spies.seen.mockResolvedValue(null);
    view([device("old")]);
    await state("unknown");
  });
});

describe("switching on again (REV-1, REV-6)", () => {
  it.each([
    [
      "the service refuses it",
      () => {
        spies.subscription = { endpoint: "e" };
        spies.seen.mockResolvedValue({ id: "old" });
      },
    ],
    ["the browser lost its subscription", () => window.localStorage.setItem("r2y-avvisi", "old")],
  ])("%s: the old row goes, and the place is kept", async (_, arrange) => {
    arrange();
    view([device("old", { refused: true })]);
    await state("broken");
    await userEvent.click(screen.getByRole("button", { name: "Riaccendi" }));
    await state("on");
    expect(spies.remove).toHaveBeenCalledWith("old");
    expect(window.localStorage.getItem("r2y-avvisi")).toBe("new");
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Su questo telefono" }),
    );
  });

  it("the same row saved again is not removed", async () => {
    window.localStorage.setItem("r2y-avvisi", "new");
    view();
    await state("broken");
    await userEvent.click(screen.getByRole("button", { name: "Riaccendi" }));
    await state("on");
    expect(spies.remove).not.toHaveBeenCalled();
  });
});

describe("removal and errors", () => {
  it("each button says which device it removes, and focus stays on the page", async () => {
    spies.subscription = { endpoint: "e" };
    spies.seen.mockResolvedValue({ id: "a" });
    view([device("a"), device("b"), device("c")]);
    await state("on");
    const labels = screen
      .getAllByRole("button", { name: /^Togli/ })
      .map((b) => b.getAttribute("aria-label"));
    expect(labels).toEqual([
      "Togli Telefono Android (questo dispositivo), acceso dal 27 dicembre",
      "Togli Telefono Android, acceso dal 27 dicembre",
      "Togli Telefono Android, acceso dal 27 dicembre, n. 2",
    ]);
    await userEvent.click(screen.getByRole("button", { name: labels[1]! }));
    expect(spies.remove).toHaveBeenCalledWith("b");
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Su questo telefono" }),
    );
    expect(spies.forget).not.toHaveBeenCalled();
  });

  it("removing this one switches the browser off too", async () => {
    spies.subscription = { endpoint: "e" };
    spies.seen.mockResolvedValue({ id: "a" });
    view([device("a")]);
    await state("on");
    await userEvent.click(screen.getByRole("switch", { name: "Avvisami su questo telefono" }));
    await state("ready");
    expect(spies.forget).toHaveBeenCalled();
  });

  it("says when something did not work", async () => {
    spies.save.mockResolvedValue({ ok: false });
    view();
    await state("ready");
    await userEvent.click(screen.getByRole("switch", { name: "Avvisami su questo telefono" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Non è stato possibile");
    expect(spies.forget).toHaveBeenCalled();
  });

  it("a test that the service refuses turns the page to broken", async () => {
    spies.subscription = { endpoint: "e" };
    spies.seen.mockResolvedValue({ id: "a" });
    spies.test.mockResolvedValue("refused");
    view([device("a")]);
    await state("on");
    await userEvent.click(screen.getByRole("button", { name: "Manda un avviso di prova" }));
    await state("broken");
    expect(within(card()).getByRole("status").textContent).toContain("non lo ha accettato");
  });
});
