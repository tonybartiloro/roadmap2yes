// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OfflineBanner } from "@/components/OfflineBanner";

const at = vi.hoisted(() => ({ path: "/home" }));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.mock("next/navigation", () => ({ usePathname: () => at.path }));
vi.mock("@/lib/hooks/use-online", () => ({ useOnline: () => false }));
afterEach(cleanup);

describe("OfflineBanner", () => {
  it("is not shown on the guests' pages, which have their own words", () => {
    at.path = "/foto/abc";
    render(<OfflineBanner />);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it.each(["/home", "/altro/foto-ospiti", "/invitati/foto"])("is shown on %s", (path) => {
    at.path = path;
    render(<OfflineBanner />);
    expect(screen.getByRole("status")).toBeTruthy();
  });
});
