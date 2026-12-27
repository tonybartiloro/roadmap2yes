// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useReturnRefresh } from "./use-return-refresh";

const refresh = vi.fn();
const router = { refresh };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
// `readAgain` asks the app whether it answers before reading again (its own tests): here it answers.
vi.mock("./lost-write", () => ({ readAgain: (run: () => void) => run() }));

let state: DocumentVisibilityState = "visible";
const turn = (to: DocumentVisibilityState) => {
  state = to;
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  state = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => state);
  refresh.mockReset();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("useReturnRefresh", () => {
  it("reads again on the way back from the background, once", () => {
    renderHook(() => useReturnRefresh());
    turn("visible");
    expect(refresh).not.toHaveBeenCalled();
    turn("hidden");
    expect(refresh).not.toHaveBeenCalled();
    turn("visible");
    turn("visible");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("reads again when the browser shows a page it had kept", () => {
    renderHook(() => useReturnRefresh());
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: false }));
    expect(refresh).not.toHaveBeenCalled();
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("stops listening when the menu goes", () => {
    renderHook(() => useReturnRefresh()).unmount();
    turn("hidden");
    turn("visible");
    expect(refresh).not.toHaveBeenCalled();
  });
});
