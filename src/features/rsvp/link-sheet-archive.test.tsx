// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, NO_TEXTS } from "@/features/invites/data";
import { LinkSheet } from "./LinkSheet";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("./actions", () => ({
  getLinkUrlAction: async () => ({ ok: true, data: { url: "https://example.test/rsvp/abc" } }),
}));
vi.mock("@/features/invites/couple/InvitePreview", () => ({ InvitePreview: () => null }));
vi.mock("@/features/invites/couple/SendInviteSheet", () => ({
  SendInviteSheet: ({ archive }: { archive?: React.ReactNode }) => <div data-testid="send">{archive}</div>,
}));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
afterEach(cleanup);

it("Manda l'invito opened from the sheet of the link has Inviti mandati too", async () => {
  render(
    <LinkSheet
      recipient={{ kind: "guest", id: "a", name: "Anna Prova", memberIds: ["a"] }}
      link={{ id: "l1", groupId: null, guestId: "a", working: true, revokedAt: null, sharedAt: null, inviteAt: null, createdAt: "2027-01-01T00:00:00Z" }}
      state={{ kind: "to_share" }}
      expiresOn={null}
      dateChosen
      firstNames={["Anna"]}
      couple={["Jolanda", "Tito"]}
      canWrite
      invite={{
        data: { settings: DEFAULT_SETTINGS, texts: NO_TEXTS, date: "2027-06-12", datePeriod: false, place: null, openLinkIds: [] },
        partnerA: "Jolanda",
        partnerB: "Tito",
        guests: [{ id: "a", firstName: "Anna", category: "adult" }],
      }}
      archive={<p>Inviti mandati</p>}
      onOpenChange={vi.fn()}
    />,
  );
  expect(screen.queryByText("Inviti mandati")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Manda l'invito" }));
  expect((await screen.findByTestId("send")).textContent).toBe("Inviti mandati");
});
