// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { setReadingAgain } from "./return-read";
import { useAsOpened } from "./use-as-opened";

afterEach(() => {
  cleanup();
  setReadingAgain(false);
});

const opened = () =>
  renderHook(({ version }) => useAsOpened(version), { initialProps: { version: 1 } });

describe("useAsOpened", () => {
  it("follows the page in ordinary times: what was just saved shows as soon as it arrives", () => {
    const sheet = opened();
    sheet.rerender({ version: 2 });
    expect(sheet.result.current[0]).toBe(2);
  });

  it("opened while the app reads the page again, keeps what it showed until it writes", () => {
    setReadingAgain(true);
    const sheet = opened();
    setReadingAgain(false);
    sheet.rerender({ version: 2 });
    expect(sheet.result.current[0]).toBe(1);
    act(() => sheet.result.current[1]());
    expect(sheet.result.current[0]).toBe(2);
  });
});
