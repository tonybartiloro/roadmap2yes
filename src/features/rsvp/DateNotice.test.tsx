// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
const dismiss = vi.hoisted(() => vi.fn());
vi.mock("./actions", () => ({ dismissDateNoticeAction: dismiss }));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

import { DateNotice } from "./DateNotice";

afterEach(cleanup);

describe("DateNotice with no answer (REV-1)", () => {
  it("reads the screen again only once the app answers", async () => {
    dismiss.mockRejectedValue(new TypeError("Failed to fetch"));
    let answers: (response: Response) => void = () => {};
    const probe = vi.fn(() => new Promise<Response>((resolve) => (answers = resolve)));
    vi.stubGlobal("fetch", probe);
    render(<DateNotice count={2} chosenAt="2027-01-01T10:00:00Z" canWrite />);
    await userEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(probe).toHaveBeenCalled());
    expect(nav.refresh).not.toHaveBeenCalled();
    answers(new Response(null, { status: 200 }));
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledOnce());
  });
});
