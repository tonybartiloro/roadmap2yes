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

/** A sheet or a half-written form keeps the values it was opened with: reading again waits (REV-1). */
describe("useReturnRefresh while something is being changed", () => {
  const away = () => {
    turn("hidden");
    turn("visible");
  };
  const put = (html: string) => {
    const holder = document.createElement("div");
    holder.innerHTML = html;
    document.body.append(holder);
    return holder;
  };
  const settle = () => new Promise((done) => setTimeout(done, 0));
  afterEach(() => document.body.replaceChildren());

  it.each(["dialog", "alertdialog"])("waits for the %s to close, then reads", async (role) => {
    renderHook(() => useReturnRefresh());
    const open = put(`<div role="${role}">…</div>`);
    away();
    await settle();
    expect(refresh).not.toHaveBeenCalled();
    open.remove();
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a field written in", `<form><input type="text" /></form>`, "input"],
    ["a text outside a form", `<textarea></textarea>`, "textarea"],
    [
      "a choice made in a form",
      `<form><button type="button" aria-checked="true">Sì</button></form>`,
      "button",
    ],
  ])("waits while %s is on screen", async (_what, html, selector) => {
    renderHook(() => useReturnRefresh());
    const holder = put(html);
    const field = holder.querySelector(selector)!;
    if (selector === "button") field.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    else field.dispatchEvent(new Event("input", { bubbles: true }));
    away();
    await settle();
    expect(refresh).not.toHaveBeenCalled();
    holder.remove();
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  const typed = (holder: HTMLElement, selector: string, event = "input") =>
    holder.querySelector(selector)!.dispatchEvent(new Event(event, { bubbles: true }));

  it("does not wait for a field whose form says it has nothing unsaved (REV-9)", () => {
    renderHook(() => useReturnRefresh());
    const holder = put(`<form><textarea></textarea></form>`);
    typed(holder, "textarea");
    holder.querySelector("form")!.setAttribute("data-saved", "true");
    away();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("reads as soon as what it waited for is saved (REV-9)", async () => {
    renderHook(() => useReturnRefresh());
    const holder = put(`<form><textarea></textarea></form>`);
    typed(holder, "textarea");
    away();
    await settle();
    expect(refresh).not.toHaveBeenCalled();
    holder.querySelector("form")!.setAttribute("data-saved", "true");
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a filter", `<select><option>Jolanda</option></select>`, "select"],
    ["a file chosen", `<input type="file" />`, "input"],
  ])("does not wait for %s outside a form (REV-9)", (_what, html, selector) => {
    renderHook(() => useReturnRefresh());
    typed(put(html), selector, "change");
    away();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("does not wait for a search box or a tick outside a form", async () => {
    renderHook(() => useReturnRefresh());
    const holder = put(`<input type="search" /><input type="checkbox" />`);
    holder
      .querySelectorAll("input")
      .forEach((one) => one.dispatchEvent(new Event("input", { bubbles: true })));
    away();
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
