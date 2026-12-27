// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The forms that end the other sessions say which device is in use (FEAT-2026-039). */
const currentSubscription = vi.hoisted(() => vi.fn());
vi.mock("./subscription", () => ({ currentSubscription }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/features/auth/actions", () => ({
  changeCodeAction: vi.fn(),
  changeEmailAction: vi.fn(),
  confirmRecoveryAction: vi.fn(),
}));

import { ChangeCodeForm } from "@/features/auth/AccountForms";
import { RecoveryConfirmForm } from "@/features/auth/RecoveryConfirmForm";

const address = "https://push.example.test/this-device";
const FORMS = [
  ["change of the code", () => <ChangeCodeForm forced={false} subject={{}} />],
  ["recovery of the code", () => <RecoveryConfirmForm tokenHash="t" />],
] as const;

afterEach(cleanup);
beforeEach(() => currentSubscription.mockReset());

describe.each(FORMS)("%s", (_name, view) => {
  it("carries the address of this device when it has alerts", async () => {
    currentSubscription.mockResolvedValue({ endpoint: address });
    const { container } = render(view());
    await waitFor(() =>
      expect(new FormData(container.querySelector("form")!).get("push")).toBe(address),
    );
  });

  it("carries nothing when it has none", async () => {
    currentSubscription.mockResolvedValue(null);
    const { container } = render(view());
    await new Promise((done) => setTimeout(done, 10));
    expect(new FormData(container.querySelector("form")!).has("push")).toBe(false);
  });
});
