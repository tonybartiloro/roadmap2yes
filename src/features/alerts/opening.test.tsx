// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Opening the app and the row of the Home (FEAT-2026-039). */
const spies = vi.hoisted(() => ({
  seen: vi.fn(async () => null),
  close: vi.fn(async () => undefined),
}));
vi.mock("./settings/actions", () => ({ seenAction: spies.seen }));
vi.mock("./subscription", () => ({
  currentSubscription: async () => ({ endpoint: "e" }),
  closeShownAlerts: spies.close,
  readBrowser: () => ({
    userAgent: "Mozilla/5.0 (Linux; Android 14)",
    platform: "Linux armv8l",
    touchPoints: 5,
    standalone: false,
    canPush: true,
    permission: "default",
  }),
}));

import { AlertsSeen } from "./AlertsSeen";
import { AlertsHomeRow } from "./home/AlertsHomeRow";

afterEach(cleanup);

beforeEach(() => {
  window.localStorage.clear();
  spies.seen.mockClear();
  spies.close.mockClear();
});

describe("opening the app", () => {
  it("closes what is on screen and starts the count again, once a minute at most", async () => {
    render(<AlertsSeen />);
    await waitFor(() => expect(spies.seen).toHaveBeenCalledWith("e"));
    expect(spies.close).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((done) => setTimeout(done, 10));
    expect(spies.seen).toHaveBeenCalledTimes(1);
  });
});

describe("the row of the Home", () => {
  it("leads to the page, and the cross closes it for good", async () => {
    const first = render(<AlertsHomeRow />);
    expect((await screen.findByRole("link")).getAttribute("href")).toBe("/altro/avvisi");
    await userEvent.click(screen.getByRole("button", { name: "Chiudi: non mostrare più" }));
    expect(screen.queryByRole("link")).toBeNull();
    first.unmount();
    render(<AlertsHomeRow />);
    await new Promise((done) => setTimeout(done, 10));
    expect(screen.queryByRole("link")).toBeNull();
  });
});
