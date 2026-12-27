// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RsvpForm, type RsvpAction } from "./RsvpForm";
import { LinkUnavailable } from "./LinkUnavailable";
import { RsvpPersonCard } from "./RsvpPersonCard";
import { coupleTitle, dateText, locationText } from "./format";
import type { Person, PersonValues, RsvpFormState } from "./state";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
afterEach(() => cleanup());

const person = (id: string, first: string, extra: Partial<Person> = {}): Person => ({
  id,
  first_name: first,
  last_name: "Rossi",
  category: "adult",
  status: null,
  diet: [],
  diet_note: null,
  answered_at: null,
  ...extra,
});
const MARIO = person("00000000-0000-4000-8000-000000000001", "Mario");
const ANNA = person("00000000-0000-4000-8000-000000000002", "Anna");
const LUCA = person("00000000-0000-4000-8000-000000000003", "Luca", { category: "child" });

function setup(action: RsvpAction, people: Person[] = [MARIO, ANNA, LUCA]) {
  return render(
    <RsvpForm
      action={action}
      couple={["Giulia", "Marco"]}
      dateLabel="sabato 3 settembre 2027"
      locationLabel="Villa Aurora, Tivoli"
      people={people}
    />,
  );
}
const never: RsvpAction = async () => ({ status: "idle" });
/** One person's line of the summary. */
const line = (name: string) =>
  within(screen.getByTestId("rsvp-summary")).getByText(name).closest("li")!.textContent;

describe("RsvpForm (with JavaScript)", () => {
  it("shows the couple, the privacy note and one card per person with the child tagged", () => {
    setup(never);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Giulia & Marco");
    expect(screen.getByText("Sabato 3 settembre 2027")).toBeTruthy();
    expect(screen.getByRole("group", { name: /Luca Rossi · Bambino/ })).toBeTruthy();
    expect(screen.getByText(/Le risposte le vedono solo Giulia e Marco/)).toBeTruthy();
    expect(screen.getByText(/Manca qualcuno/)).toBeTruthy();
    expect(screen.getByText("Dicci chi di voi viene.")).toBeTruthy();
  });

  it("'Vengono tutti' answers yes for everyone, the counter follows, preferences appear only after yes", async () => {
    const user = userEvent.setup();
    setup(never);
    expect(screen.getByText("Hai scelto per 0 di 3 persone")).toBeTruthy();
    expect(screen.queryByText("Vegetariano")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Vengono tutti" }));
    expect(screen.getByText("Hai scelto per 3 di 3 persone")).toBeTruthy();
    expect(screen.getAllByLabelText("Vegetariano")).toHaveLength(3);
    // No hides and clears the preferences (BR11).
    const luca = screen.getByRole("group", { name: /Luca Rossi/ });
    await user.click(luca.querySelectorAll<HTMLInputElement>("input[value=no]")[0]!);
    expect(screen.getAllByLabelText("Vegetariano")).toHaveLength(2);
  });

  it("submits through the action, then shows the saved state with the thanks and 'Modifica'", async () => {
    const user = userEvent.setup();
    const saved: RsvpFormState = {
      status: "saved",
      people: [
        { ...MARIO, status: "yes", diet: ["vegetarian"], answered_at: "2027-03-10T10:00:00+00:00" },
        { ...ANNA, status: "no", answered_at: "2027-03-10T10:00:00+00:00" },
        LUCA,
      ],
      changed: [ANNA.id],
    };
    const action = vi.fn<RsvpAction>(async () => saved);
    setup(action);
    await user.click(screen.getAllByLabelText("Sì, ci sono")[0]!);
    await user.click(screen.getByRole("button", { name: "Invia le risposte" }));
    await waitFor(() =>
      expect(screen.getByText("Grazie! Abbiamo ricevuto le risposte")).toBeTruthy(),
    );
    expect(action).toHaveBeenCalledTimes(1);
    const sent = action.mock.calls[0]![1];
    expect(sent.getAll("p")).toHaveLength(3);
    expect(sent.get(`status:${MARIO.id}`)).toBe("yes");
    expect(line("Mario Rossi")).toContain("Mario Rossi: Ci sono, Vegetariano");
    expect(line("Luca Rossi")).toContain("In attesa");
    expect(screen.getByTestId("rsvp-changed").textContent).toBe(
      "Le risposte di Anna Rossi erano già cambiate: ecco quelle salvate.",
    );
    expect(screen.getByText("Modifica")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByTestId("rsvp-summary"));
  });

  it("keeps the choices and shows the message when the server says no", async () => {
    const user = userEvent.setup();
    setup(async () => ({ status: "error", kind: "blocked", values: {} }));
    await user.click(screen.getAllByLabelText("Sì, ci sono")[1]!);
    await user.click(screen.getByRole("button", { name: "Invia le risposte" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Troppi tentativi: riprova tra 15 minuti",
    );
    expect((screen.getAllByLabelText("Sì, ci sono")[1] as HTMLInputElement).checked).toBe(true);
  });

  it("catches a network error, keeps the choices and re-enables the button", async () => {
    const user = userEvent.setup();
    setup(async () => {
      throw new Error("offline");
    });
    await user.click(screen.getAllByLabelText("No, non posso")[0]!);
    await user.click(screen.getByRole("button", { name: "Invia le risposte" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Non sono riuscito a salvare. Controlla la connessione e riprova.",
    );
    expect((screen.getAllByLabelText("No, non posso")[0] as HTMLInputElement).checked).toBe(true);
    expect(
      (screen.getByRole("button", { name: "Invia le risposte" }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("replaces the whole page, names included, when the link stops working", async () => {
    const user = userEvent.setup();
    setup(async () => ({ status: "unavailable" }));
    await user.click(screen.getAllByLabelText("Sì, ci sono")[0]!);
    await user.click(screen.getByRole("button", { name: "Invia le risposte" }));
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe(
      "Questo link non funziona più",
    );
    expect(document.body.textContent).not.toMatch(/Giulia|Marco|Mario/);
  });

  it("opens on the summary with 'Modifica' when answers exist, and says 'Dicci se ci sei' for one person", () => {
    setup(never, [{ ...MARIO, status: "no", answered_at: "2027-03-10T10:00:00+00:00" }]);
    expect(screen.queryByText("Grazie! Abbiamo ricevuto le risposte")).toBeNull();
    expect(screen.getByText("Modifica").tagName).toBe("SUMMARY");
    expect(screen.getByText("Dicci se ci sei.")).toBeTruthy();
    expect(screen.queryByText("Vengono tutti")).toBeNull();
  });

  it("stores nothing on the device", async () => {
    const user = userEvent.setup();
    const set = vi.spyOn(Storage.prototype, "setItem");
    setup(never);
    await user.click(screen.getAllByLabelText("Sì, ci sono")[0]!);
    expect(set).not.toHaveBeenCalled();
    expect(document.cookie).toBe("");
  });
});

describe("RsvpForm: review fixes", () => {
  const SAVED_AT = "2027-03-10T10:00:00.123456+00:00";

  it("keeps the saved snapshot after a failed re-submit: no false 'already changed', summary stays (REV-19)", async () => {
    const user = userEvent.setup();
    const results: RsvpFormState[] = [
      {
        status: "saved",
        people: [{ ...MARIO, status: "yes", answered_at: SAVED_AT }],
        changed: [],
      },
      { status: "error", kind: "blocked", values: {} },
      { status: "saved", people: [{ ...MARIO, status: "no", answered_at: SAVED_AT }], changed: [] },
    ];
    const action = vi.fn<RsvpAction>(async () => results.shift()!);
    setup(action, [MARIO]);
    await user.click(screen.getByLabelText("Sì, ci sono"));
    await user.click(screen.getByRole("button", { name: "Invia la risposta" }));
    await screen.findByText("Grazie! Abbiamo ricevuto le risposte");
    // Modifica, change the answer, hit the limit.
    await user.click(screen.getByText("Modifica"));
    await user.click(screen.getByLabelText("No, non posso"));
    await user.click(screen.getByRole("button", { name: "Invia la risposta" }));
    await screen.findByText("Troppi tentativi: riprova tra 15 minuti");
    expect(line("Mario Rossi")).toContain("Ci sono");
    // The retry reports what the page showed: the guest's own save, not the page-load state.
    await user.click(screen.getByRole("button", { name: "Invia la risposta" }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(3));
    expect(action.mock.calls[2]![1].get(`seen:${MARIO.id}`)).toBe(SAVED_AT);
    expect(screen.queryByTestId("rsvp-changed")).toBeNull();
  });

  it("has no dangling aria-controls, and the note field is kept out of browser memory (REV-20, REV-118)", () => {
    const { container } = setup(never, [MARIO]);
    expect(container.querySelector("[aria-controls]")).toBeNull();
    expect(container.querySelector("form")?.getAttribute("autocomplete")).toBe("off");
    const note = container.querySelector<HTMLInputElement>("input[name^='note:']");
    expect(note).toBeNull();
    return userEvent
      .setup()
      .click(screen.getByLabelText("Sì, ci sono"))
      .then(() => {
        const field = container.querySelector<HTMLInputElement>("input[name^='note:']")!;
        expect(field.getAttribute("autocomplete")).toBe("off");
        expect(field.getAttribute("spellcheck")).toBe("false");
        expect(field.getAttribute("autocapitalize")).toBe("off");
      });
  });

  it("moves the focus to the heading when the neutral view replaces the page (REV-22)", async () => {
    const user = userEvent.setup();
    setup(async () => ({ status: "unavailable" }), [MARIO]);
    await user.click(screen.getByLabelText("Sì, ci sono"));
    await user.click(screen.getByRole("button", { name: "Invia la risposta" }));
    const heading = await screen.findByRole("heading", { level: 1 });
    expect(document.activeElement).toBe(heading);
  });
});

describe("RsvpForm (server render, no JavaScript)", () => {
  it("renders native radios, always-visible preferences labelled 'Solo se vieni', no JS-only controls", () => {
    const html = renderToString(
      <RsvpForm
        action={never}
        couple={["Giulia", "Marco"]}
        dateLabel="Data da confermare"
        locationLabel="Luogo da confermare"
        people={[MARIO, ANNA]}
      />,
    );
    expect(html).toContain('type="radio"');
    expect(html).toContain("Solo se vieni");
    expect(html).toContain("Vegetariano");
    expect(html).toContain("Puoi rispondere adesso e cambiare quando vuoi.");
    expect(html).not.toContain("Vengono tutti");
    expect(html).not.toContain("Hai scelto per");
  });

  it("puts the summary and the form in a <details> whose summary is 'Modifica'", () => {
    const html = renderToString(
      <RsvpForm
        action={never}
        couple={["Giulia", "Marco"]}
        dateLabel="x"
        locationLabel="y"
        people={[{ ...MARIO, status: "yes", answered_at: "2027-03-10T10:00:00+00:00" }, ANNA]}
      />,
    );
    expect(html).toMatch(/<details[^>]*>\s*<summary[^>]*>Modifica<svg[^>]*aria-hidden="true"/);
    expect(html).toMatch(/Mario Rossi<span class="sr-only">: <\/span>/);
  });
});

describe("RsvpPersonCard: party-only wording (FEAT-2026-012 D3)", () => {
  const VALUE: PersonValues = { status: null, diet: [], note: "" };
  const card = (p: Person, linkHasParty: boolean) => (
    <RsvpPersonCard
      person={p}
      value={VALUE}
      enhanced={false}
      coupleLabel="Giulia e Marco"
      linkHasParty={linkHasParty}
      onChange={() => undefined}
    />
  );
  const PARTY = person("00000000-0000-4000-8000-000000000009", "Sara", { party_only: true });

  it("a mixed link: party people get the three lines, the others 'Invito: tutto'", () => {
    const html = renderToString(
      <>
        {card(PARTY, true)}
        {card(MARIO, true)}
      </>,
    );
    expect(html).toContain("Invito: solo al party");
    expect(html).toContain("Ti aspettano al party.");
    expect(html).toContain("Ora e luogo te li dicono gli sposi.");
    expect(html.match(/Invito: tutto/g)).toHaveLength(1);
  });

  it("RsvpForm wires it: a mixed link shows the copy, a link without party shows none", () => {
    setup(never, [PARTY, MARIO]);
    expect(screen.getByText("Invito: solo al party")).toBeTruthy();
    expect(screen.getByText("Invito: tutto")).toBeTruthy();
    cleanup();
    setup(never);
    expect(screen.queryByText(/Invito/)).toBeNull();
  });

  it("an all-party link says nothing about lunch, dinner or ceremony", () => {
    const html = renderToString(card(PARTY, true));
    expect(html).not.toContain("Invito: tutto");
    expect(html).not.toMatch(/pranzo|cena|cerimonia|ricevimento/i);
  });

  it("a link without party people renders exactly as before", () => {
    expect(renderToString(card(MARIO, false))).toBe(
      renderToString(card({ ...MARIO, party_only: false }, false)),
    );
    expect(renderToString(card(MARIO, false))).not.toMatch(/Invito|party/);
  });
});

describe("LinkUnavailable and format", () => {
  it("is the neutral text with no button or link", () => {
    render(<LinkUnavailable />);
    expect(screen.getByText("Se pensi sia un errore, scrivi a chi ti ha invitato.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("formats date, location and title with the 'da confermare' fallbacks", () => {
    expect(dateText("2027-09-04")).toBe("sabato 4 settembre 2027");
    expect(dateText(null)).toBe("Data da confermare");
    expect(locationText({ name: "Villa Aurora", comune: "Tivoli" })).toBe("Villa Aurora, Tivoli");
    expect(locationText({ name: "Villa Aurora", comune: null })).toBe("Villa Aurora");
    expect(locationText(null)).toBe("Luogo da confermare");
    expect(coupleTitle(["A", null])).toBe("A si sposa");
    expect(coupleTitle([null, null])).toBe("Un matrimonio");
  });
});

describe("answers given before the scripts are ready (FEAT-2026-021)", () => {
  it("are adopted: the choice, the preferences and the note; a No drops its preferences", async () => {
    const ui = (
      <RsvpForm
        action={never}
        couple={["Giulia", "Marco"]}
        dateLabel="sabato 3 settembre 2027"
        locationLabel="Villa Aurora, Tivoli"
        people={[MARIO, ANNA, LUCA]}
      />
    );
    const container = document.body.appendChild(document.createElement("div"));
    container.innerHTML = renderToString(ui);
    const field = (name: string, value?: string) =>
      container.querySelector<HTMLInputElement>(
        `[name="${name}"]${value ? `[value="${value}"]` : ""}`,
      )!;
    field(`status:${MARIO.id}`, "yes").checked = true;
    field(`diet:${MARIO.id}`, "vegetarian").checked = true;
    field(`note:${MARIO.id}`).value = "Nota finta";
    field(`status:${ANNA.id}`, "no").checked = true;
    field(`note:${ANNA.id}`).value = "da scartare";
    let root!: ReturnType<typeof hydrateRoot>;
    await act(async () => {
      root = hydrateRoot(container, ui);
    });
    expect(screen.getByText("Hai scelto per 2 di 3 persone")).toBeTruthy();
    expect(field(`status:${MARIO.id}`, "yes").checked).toBe(true);
    expect(field(`diet:${MARIO.id}`, "vegetarian").checked).toBe(true);
    expect(field(`note:${MARIO.id}`).value).toBe("Nota finta");
    expect(field(`status:${ANNA.id}`, "no").checked).toBe(true);
    await userEvent.setup().click(field(`status:${ANNA.id}`, "yes"));
    expect(field(`note:${ANNA.id}`).value).toBe("");
    act(() => root.unmount());
    container.remove();
  });
});
