// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useHydrated } from "./use-hydrated";
import { useSteadyWide } from "./use-steady-wide";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

let wide = true;
const listeners = new Set<() => void>();
vi.stubGlobal("matchMedia", () => ({
  get matches() {
    return wide;
  },
  addEventListener: (_: string, l: () => void) => listeners.add(l),
  removeEventListener: (_: string, l: () => void) => listeners.delete(l),
}));
const resize = (next: boolean) => {
  wide = next;
  act(() => listeners.forEach((l) => l()));
};

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  wide = true;
});

describe("useSteadyWide", () => {
  it("keeps the width while a dialog is open and follows the window after", async () => {
    const { result } = renderHook(() => useSteadyWide());
    const dialog = document.body.appendChild(document.createElement("div"));
    dialog.setAttribute("role", "dialog");

    resize(false);
    expect(result.current).toBe(true);

    dialog.remove();
    await waitFor(() => expect(result.current).toBe(false));
  });
});

describe("useHydrated", () => {
  it("is false on the server and true in the browser", () => {
    const Probe = () => String(useHydrated());
    expect(renderToString(createElement(Probe))).toBe("false");
    expect(renderHook(() => useHydrated()).result.current).toBe(true);
  });
});
