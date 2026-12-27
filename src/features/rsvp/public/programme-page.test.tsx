// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { PublicProgramme } from "./programme";
import { RsvpForm, type RsvpAction } from "./RsvpForm";
import type { Person, RsvpFormState } from "./state";

/** FEAT-2026-037: the programme on the open answers page. */
afterEach(cleanup);

const ANNA: Person = {
  id: "00000000-0000-4000-8000-000000000002",
  first_name: "Anna",
  last_name: "Rossi",
  category: "adult",
  status: null,
  diet: [],
  diet_note: null,
  answered_at: null,
};
const YES: Person = { ...ANNA, status: "yes", answered_at: "2027-03-10T10:00:00+00:00" };
const NO: Person = { ...YES, status: "no" };

const programme = (title: string): PublicProgramme => ({
  moments: [{ starts: "16:30", title, place: null, note: null, for: null }],
});

const saved = (people: Person[], extra: { programme?: PublicProgramme | null } = {}) =>
  ({ status: "saved", people, changed: [], ...extra }) satisfies RsvpFormState;

function setup(
  answers: RsvpFormState[],
  options: { people?: Person[]; onLoad?: PublicProgramme; dateLabel?: string } = {},
) {
  const queue = [...answers];
  const action: RsvpAction = async () => queue.shift()!;
  return render(
    <RsvpForm
      action={action}
      couple={["Jolanda", "Tito"]}
      dateLabel={options.dateLabel ?? "sabato 12 giugno 2027"}
      locationLabel="Tenuta di Castelvecchio, Fiesole"
      people={options.people ?? [ANNA]}
      {...(options.onLoad ? { programme: options.onLoad } : {})}
      after={<div data-testid="after" />}
    />,
  );
}

async function send(status: "Sì, ci sono" | "Non posso") {
  const user = userEvent.setup();
  const edit = screen.queryByText("Modifica");
  if (edit) await user.click(edit);
  await user.click(screen.getByLabelText(new RegExp(status === "Sì, ci sono" ? "^Sì" : "^No")));
  await user.click(screen.getByRole("button", { name: /^Invia l[ae] rispost[ae]$/ }));
}

const section = () => screen.queryByRole("region", { name: "Il programma" });

describe("the programme after the answers (AC6)", () => {
  it("appears after the save, before what follows, with the line in the thanks box", async () => {
    setup([saved([YES], { programme: programme("Cerimonia") })]);
    expect(section()).toBeNull();
    await send("Sì, ci sono");
    await waitFor(() => expect(section()).not.toBeNull());
    expect(section()!.compareDocumentPosition(screen.getByTestId("after"))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    const link = screen.getByRole("link", { name: "Qui sotto trovi il programma." });
    expect(link.getAttribute("href")).toBe("#programma");
    // The focus stays on the thanks, as before.
    expect(document.activeElement).toBe(screen.getByTestId("rsvp-summary"));
  });

  it("a yes changed to no takes it away", async () => {
    setup([saved([NO], { programme: null })], {
      people: [YES],
      onLoad: programme("Cerimonia"),
    });
    expect(section()).not.toBeNull();
    await send("Non posso");
    await waitFor(() => expect(screen.getByText(/Grazie!/)).toBeTruthy());
    expect(section()).toBeNull();
    expect(screen.queryByText("Qui sotto trovi il programma.")).toBeNull();
  });

  it("not read on a new save: the page keeps what it had, the newest one", async () => {
    setup([saved([YES], { programme: programme("Cena") }), saved([YES])], {
      people: [YES],
      onLoad: programme("Cerimonia"),
    });
    await send("Sì, ci sono");
    await waitFor(() => expect(screen.getByText("Cena")).toBeTruthy());
    await send("Sì, ci sono");
    await waitFor(() => expect(screen.getByText(/Grazie!/)).toBeTruthy());
    expect(screen.getByText("Cena")).toBeTruthy();
    expect(screen.queryByText("Cerimonia")).toBeNull();
  });

  it("not read and the yes are no longer the same people: nothing is drawn (BR3)", async () => {
    const MARIO: Person = { ...YES, id: "mario", first_name: "Mario", party_only: true };
    // Anna takes her yes back, Mario keeps his: the old union must not stay.
    setup([saved([NO, MARIO])], { people: [YES, MARIO], onLoad: programme("Cerimonia") });
    expect(section()).not.toBeNull();
    const user = userEvent.setup();
    await user.click(screen.getByText("Modifica"));
    await user.click(screen.getByRole("button", { name: "Invia le risposte" }));
    await waitFor(() => expect(screen.getByText(/Grazie!/)).toBeTruthy());
    expect(section()).toBeNull();
    expect(screen.queryByText("Cerimonia")).toBeNull();
  });

  it("answers closed while the page was open: what was there stays, below the read-only view", async () => {
    setup([{ status: "closed", people: [YES], deadlineOn: "2027-05-01" }], {
      people: [YES],
      onLoad: programme("Cerimonia"),
    });
    await send("Sì, ci sono");
    await waitFor(() => expect(screen.getByTestId("rsvp-closed-banner")).toBeTruthy());
    expect(section()).not.toBeNull();
  });

  it("no date chosen: no day line (BR4)", () => {
    setup([], {
      people: [YES],
      onLoad: programme("Cerimonia"),
      dateLabel: "Data da confermare",
    });
    expect(section()!.textContent).not.toContain("Data da confermare");
  });
});
