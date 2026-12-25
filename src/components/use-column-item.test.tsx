// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useColumnItem } from "./use-column-item";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

const [a, b, c] = [{ id: "a" }, { id: "b" }, { id: "c" }];
const all = [a, b, c];

interface Props {
  live: { id: string }[];
  order: { id: string }[];
  filter: unknown;
}

const column = (initial: Partial<Props> = {}) => {
  const props: Props = { live: all, order: all, filter: "tutti", ...initial };
  const hook = renderHook((p: Props) => useColumnItem(p), { initialProps: props });
  const set = (next: Partial<Props>) => hook.rerender(Object.assign(props, next) && { ...props });
  return { ...hook, set };
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useColumnItem", () => {
  it("shows the first as drawn, then the chosen one; new data alone changes nothing", () => {
    const { result, set } = column({ order: [b, a, c] });
    expect(result.current.current).toBe(b);

    act(() => result.current.choose("c"));
    set({ live: [...all], order: [a, b, c] });
    expect(result.current.current?.id).toBe("c");
  });

  it("follows the user's filter, unless the item is pinned", () => {
    const { result, set } = column();
    set({ filter: "miei", order: [b] });
    expect(result.current.current?.id).toBe("b");

    act(() => result.current.pin("b"));
    set({ filter: "altri", order: [c] });
    expect(result.current.current?.id).toBe("b");
  });

  it("gives the place of a removed item to the next one, deaf to clicks for a moment", () => {
    vi.useFakeTimers();
    const { result, set } = column();
    act(() => result.current.choose("b"));

    set({ live: [a, c], order: [a, c] });
    expect(result.current.current?.id).toBe("c");
    expect(result.current.settling).toBe(true);

    act(() => vi.advanceTimersByTime(800));
    expect(result.current.settling).toBe(false);
  });

  it("keeps the one shown until a chosen item arrives, and is empty with an empty list", () => {
    const { result, set } = column();
    act(() => result.current.choose("d"));
    expect(result.current.current?.id).toBe("a");

    set({ live: [...all, { id: "d" }] });
    expect(result.current.current?.id).toBe("d");

    set({ live: [], order: [] });
    expect(result.current.current).toBeNull();
  });

  it("accepts a function as the filter", () => {
    const filter = () => true;
    const { result } = column({ filter });
    expect(result.current.current).toBe(a);
  });
});
