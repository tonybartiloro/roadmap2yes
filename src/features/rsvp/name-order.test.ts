import { describe, expect, it } from "vitest";
import type { GroupView, GuestView } from "@/features/guests/data";
import { DEFAULT_SETTINGS, NO_TEXTS, type InvitesData } from "@/features/invites/data";
import { previewOptions } from "@/features/invites/couple/summary";
import { planSend } from "./invite-send";
import { buildPageInvitation } from "./public/invitation";
import type { RsvpPageData } from "./public-rpc";
import { recipientsOf, type RsvpSnapshot } from "./view";

/**
 * REV2-4: the couple put the child first ("Sofia, Marta e Luca"). One order of names on every surface:
 * the guest page, the tab's preview, the sheet's preview, the message and the row.
 */
const ORDER = ["sofia", "marta", "luca"];
const FAMILY: [string, string, GuestView["category"]][] = [
  ["marta", "Marta", "adult"],
  ["luca", "Luca", "adult"],
  ["sofia", "Sofia", "child"],
];
const guests = FAMILY.map(
  ([id, firstName, category]) =>
    ({ id, firstName, lastName: "Esempio", category, groupId: "g1", deletedAt: null, version: 1 }) as GuestView,
);
const groups = [{ id: "g1", name: "Gruppo", deletedAt: null, version: 1, rsvpMode: "together" } as GroupView];
const division: Pick<RsvpSnapshot, "splits" | "peopleOrder"> = { splits: [], peopleOrder: ORDER };
const WANTED = "Sofia, Marta e Luca";

describe("one order of names on every surface (REV2-4)", () => {
  it("a child put first by the couple is first on the row, the sheets, the message and the page", () => {
    const [recipient] = recipientsOf(guests, groups, division);
    expect(recipient!.memberIds).toEqual(ORDER);
    expect(recipient!.name).toBe("Gruppo");

    const [option] = previewOptions([recipient!], guests, "wedding");
    expect(option!.label).toBe(WANTED);

    const data: InvitesData = {
      settings: DEFAULT_SETTINGS,
      texts: NO_TEXTS,
      date: "2027-06-12",
      datePeriod: false,
      place: "Villa dei Cipressi, Fiesole",
      openLinkIds: [],
    };
    const plan = planSend(
      { data, partnerA: "Jolanda", partnerB: "Tito", guests: FAMILY.map(([id, firstName, category]) => ({ id, firstName, category })) },
      recipient!.memberIds,
    );
    expect(plan.kind === "invite" && plan.content.namesText).toBe(WANTED);
    expect(plan.kind === "invite" && plan.chat).toContain(WANTED);

    const page: RsvpPageData = {
      couple: ["Jolanda", "Tito"],
      date: "2027-06-12",
      location: { name: "Villa dei Cipressi", comune: "Fiesole" },
      deadline: null,
      gifts: null,
      people: FAMILY.map(([id, first_name, category]) => ({
        id,
        first_name,
        last_name: null,
        category,
        status: null,
        diet: [],
        diet_note: null,
        answered_at: null,
      })),
      invitation: {
        first: 1,
        people: ORDER,
        wedding: { style: "ceralacca", palette: 1, phrase: null, time: null },
        party: null,
      },
    };
    const shown = buildPageInvitation(page, { invito: undefined, esito: null, now: new Date("2027-05-01T10:00:00Z") });
    expect(shown!.invitations[0].namesText).toBe(WANTED);
  });
});
