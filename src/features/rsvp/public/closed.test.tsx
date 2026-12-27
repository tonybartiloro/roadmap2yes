// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RsvpClosed } from "./RsvpClosed";
import { RsvpClosedGate } from "./RsvpClosedGate";
import { RsvpForm, type RsvpAction } from "./RsvpForm";
import { deadlineDayText } from "./format";
import type { Person } from "./state";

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
const MARIO = person("00000000-0000-4000-8000-000000000001", "Mario", { status: "yes" });
const ANNA = person("00000000-0000-4000-8000-000000000002", "Anna");
const COUPLE: [string, string] = ["Giulia", "Marco"];
const CLOSED_TEXT =
  "Le risposte si sono chiuse il 12 giugno. Per cambiare qualcosa scrivi a chi ti ha invitato.";
const REFUSED_TEXT =
  "Le risposte si sono chiuse il 12 giugno. Quello che hai appena scelto non è stato salvato. Per cambiare qualcosa scrivi a chi ti ha invitato.";

const closed = (refused: boolean) => (
  <RsvpClosed
    couple={COUPLE}
    dateLabel="sabato 3 settembre 2027"
    locationLabel="Villa Aurora, Tivoli"
    people={[MARIO, ANNA]}
    deadlineOn="2027-06-12"
    refused={refused}
  />
);

describe("deadlineDayText", () => {
  it("is the calendar day as written, in Italian, whatever the process time zone", () => {
    expect(deadlineDayText("2027-06-12")).toBe("12 giugno");
    expect(deadlineDayText("2027-03-28")).toBe("28 marzo");
    expect(deadlineDayText("2027-01-01")).toBe("1 gennaio");
    expect(deadlineDayText("nope")).toBe("");
  });
});

describe("RsvpClosed (server render, no JavaScript)", () => {
  it("has no form, no 'Modifica', a read-only summary and the banner before the <h1>", () => {
    const html = renderToString(closed(false));
    expect(html).not.toContain("<form");
    expect(html).not.toContain("<details");
    expect(html).not.toContain("Modifica");
    expect(html).not.toContain("<button");
    expect(html).toContain("Nessuna risposta");
    expect(html).not.toContain("In attesa");
    expect(html).toContain(CLOSED_TEXT);
    expect(html).toContain('role="note"');
    expect(html).not.toContain('role="alert"');
    expect(html.indexOf("rsvp-closed-banner")).toBeLessThan(html.indexOf("<h1"));
  });

  it("never says 'you can answer now' when date or place are still to be confirmed (REV-60)", () => {
    const html = renderToString(
      <RsvpClosed
        couple={COUPLE}
        dateLabel="Data da confermare"
        locationLabel="Luogo da confermare"
        people={[ANNA]}
        deadlineOn="2027-06-12"
        refused={false}
      />,
    );
    expect(html).toContain("Data da confermare");
    expect(html).not.toContain("cambiare quando vuoi");
  });

  it("refused submit: the alert banner is the first element, before the <h1>, focusable", () => {
    const html = renderToString(closed(true));
    expect(html).not.toContain("<form");
    expect(html).toContain('role="alert"');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain(REFUSED_TEXT);
    expect(html.indexOf('role="alert"')).toBeLessThan(html.indexOf("<h1"));
    expect(html.indexOf("<div")).toBeLessThan(html.indexOf('role="alert"'));
    expect(html.slice(0, html.indexOf('role="alert"'))).not.toMatch(/<h1|<p|<ul/);
  });
});

describe("RsvpClosedGate", () => {
  it("a plain load is the note banner (idle state); the form is never rendered", () => {
    const html = renderToString(
      <RsvpClosedGate
        action={async () => ({ status: "idle" })}
        couple={COUPLE}
        dateLabel="x"
        locationLabel="y"
        people={[ANNA]}
        deadlineOn="2027-06-12"
      />,
    );
    expect(html).toContain('role="note"');
    expect(html).not.toContain("<form");
  });
});

describe("RsvpClosed (with JavaScript)", () => {
  it("focuses the banner only after a refused submit", () => {
    render(closed(true));
    expect(document.activeElement).toBe(screen.getByRole("alert"));
    cleanup();
    render(closed(false));
    expect(document.activeElement).toBe(document.body);
  });
});

describe("RsvpForm with a deadline", () => {
  const setup = (action: RsvpAction) =>
    render(
      <RsvpForm
        action={action}
        couple={COUPLE}
        dateLabel="sabato 3 settembre 2027"
        locationLabel="Villa Aurora, Tivoli"
        deadlineOn="2027-06-12"
        people={[ANNA]}
      />,
    );

  it("says 'entro il 12 giugno' with the question, and nothing without a deadline", () => {
    setup(async () => ({ status: "idle" }));
    expect(screen.getByTestId("rsvp-deadline").parentElement!.textContent).toBe(
      "Dicci se ci sei, entro il 12 giugno.",
    );
    cleanup();
    const html = renderToString(
      <RsvpForm
        action={async () => ({ status: "idle" })}
        couple={COUPLE}
        dateLabel="x"
        locationLabel="y"
        people={[ANNA]}
      />,
    );
    expect(html).not.toContain("entro il");
  });

  it("a refused late submit replaces the page with the alert banner, focused, saved answers shown", async () => {
    const user = userEvent.setup();
    setup(async () => ({
      status: "closed",
      people: [{ ...ANNA, status: "no" }],
      deadlineOn: "2027-06-12",
    }));
    await user.click(screen.getByLabelText("Sì, ci sono"));
    await user.click(screen.getByRole("button", { name: "Invia la risposta" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(REFUSED_TEXT);
    await waitFor(() => expect(document.activeElement).toBe(alert));
    expect(screen.queryByRole("button", { name: "Invia la risposta" })).toBeNull();
    expect(document.querySelector("form")).toBeNull();
    expect(screen.getByText("Anna Rossi").closest("li")!.textContent).toContain("Non ci sono");
    const main = alert.parentElement!;
    expect(main.firstElementChild).toBe(alert);
  });
});
