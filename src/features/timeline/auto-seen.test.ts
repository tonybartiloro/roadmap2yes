// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { useAutoSeen } from "./auto-seen";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

const hook = (ids: string[], scope = "u1") =>
  renderHook((props: { ids: string[] }) => useAutoSeen(scope, props.ids), {
    initialProps: { ids },
  });

describe("useAutoSeen (FEAT-2026-036)", () => {
  it("counts every closed task until read, then only the new ones", () => {
    const { result, rerender } = hook(["a", "b"]);
    expect(result.current.unseen).toEqual(["a", "b"]);
    act(() => result.current.markSeen());
    expect(result.current.unseen).toEqual([]);
    rerender({ ids: ["a", "b", "c"] });
    expect(result.current.unseen).toEqual(["c"]);
  });

  it("forgets a task no longer closed: closed again, it is news again", () => {
    const { result, rerender } = hook(["a", "b"]);
    act(() => result.current.markSeen());
    rerender({ ids: ["b"] });
    rerender({ ids: ["a", "b"] });
    expect(result.current.unseen).toEqual(["a"]);
  });

  it("is shared by the pages of the same person, not by another one", () => {
    const first = hook(["a"]);
    act(() => first.result.current.markSeen());
    expect(hook(["a"]).result.current.unseen).toEqual([]);
    expect(hook(["a"], "u2").result.current.unseen).toEqual(["a"]);
  });

  it("starts over from an unreadable value", () => {
    window.localStorage.setItem("r2y-auto-seen:u1", "not json");
    expect(hook(["a"]).result.current.unseen).toEqual(["a"]);
  });

  it("draws nothing on the server", () => {
    const Count = () => createElement("p", null, useAutoSeen("u1", ["a"]).unseen.length);
    expect(renderToString(createElement(Count))).toBe("<p>0</p>");
  });
});
