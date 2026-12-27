// @vitest-environment jsdom
import { useRef, useState } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NO_FILTERS, type GuestFilters } from "@/domain/guests";
import { FilterChips, FiltersSheet } from "@/features/guests/FiltersSheet";
import { DietSummary } from "./DietSummary";
import { deadlineRowText, PresenceCard } from "./PresenceCard";
import type { DietSummary as DietData, PresenceCounts } from "./summary";

afterEach(cleanup);

const counts = (over: Partial<PresenceCounts> = {}): PresenceCounts => ({
  yes: 30,
  no: 0,
  pending: 12,
  yesAdults: 24,
  yesChildren: 1,
  yesInfants: 5,
  yesParty: 0,
  seats: 25,
  ...over,
});

describe("PresenceCard", () => {
  it("names toggles from the visible text, 0 is text, details use singulars", () => {
    render(<PresenceCard counts={counts()} hasLinks presence={null} onPresenceChange={() => {}} />);
    expect(screen.getByRole("heading", { name: "Presenze" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "30 sì, mostra solo loro" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "12 in attesa, mostra solo loro" })).toBeTruthy();
    // WCAG 2.5.3: the visible text (number, space, word) is what the name starts with.
    for (const name of ["30 sì", "12 in attesa"]) {
      const button = screen.getByRole("button", { name: new RegExp(`^${name}`) });
      expect(button.textContent).toBe(name);
    }
    expect(screen.queryByRole("button", { name: /^0 no/ })).toBeNull();
    expect(screen.getByTestId("presence-no").textContent).toBe("0 no");
    expect(screen.getByText(/24 adulti/).textContent).toContain("24 adulti");
    // the parts are separate so that a line never starts or ends with "·": read the whole line
    expect(screen.getByText(/24 adulti/).closest("p")?.textContent).toContain("24 adulti · 1 bambino · ");
    expect(screen.getByText(/25 posti/)).toBeTruthy();
    expect(screen.queryByText("Non hai ancora mandato nessun link")).toBeNull();
  });

  it("with party-only people says 'di cui N solo al party' and 'Posti a tavola' (AC5)", () => {
    render(
      <PresenceCard
        counts={counts({ yesParty: 8, seats: 22 })}
        hasLinks
        presence={null}
        onPresenceChange={() => {}}
      />,
    );
    expect(screen.getByTestId("presence-party").textContent).toBe("Sì 30, di cui 8 solo al party");
    expect(screen.getByText(/Posti a tavola 22/)).toBeTruthy();
    expect(screen.queryByText(/posti$/)).toBeNull();
    // the toggle keeps its visible text, the detail stays on all the Sì
    expect(screen.getByRole("button", { name: /^30 sì/ }).textContent).toBe("30 sì");
    expect(screen.getByText(/24 adulti/)).toBeTruthy();
  });

  it("with 0 party-only people the card is as before (AC5)", () => {
    render(<PresenceCard counts={counts()} hasLinks presence={null} onPresenceChange={() => {}} />);
    expect(screen.queryByTestId("presence-party")).toBeNull();
    expect(screen.queryByText(/party/)).toBeNull();
    expect(screen.queryByText(/Posti a tavola/)).toBeNull();
    expect(screen.getByText(/25 posti/)).toBeTruthy();
  });

  it("is a single-choice filter: replaces, and toggles off the active one", async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <PresenceCard
        counts={counts({ no: 5 })}
        hasLinks
        presence="yes"
        onPresenceChange={onChange}
      />,
    );
    expect(screen.getByRole("button", { name: /^30 sì/ }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    await userEvent.click(screen.getByRole("button", { name: /^5 no/ }));
    expect(onChange).toHaveBeenLastCalledWith("no");
    await userEvent.click(screen.getByRole("button", { name: /^30 sì/ }));
    expect(onChange).toHaveBeenLastCalledWith(null);
    rerender(
      <PresenceCard counts={counts()} hasLinks presence={null} onPresenceChange={onChange} />,
    );
    expect(screen.getByRole("button", { name: /^30 sì/ }).getAttribute("aria-pressed")).toBe(
      "false",
    );
  });

  it("shows 'Ancora nessun sì' instead of the details with no yes", () => {
    render(
      <PresenceCard
        counts={counts({ yes: 0, yesAdults: 0, yesChildren: 0, yesInfants: 0, seats: 0 })}
        hasLinks
        presence={null}
        onPresenceChange={() => {}}
      />,
    );
    expect(screen.getByText("Ancora nessun sì")).toBeTruthy();
    expect(screen.queryByText(/adulti/)).toBeNull();
  });

  it("without links asks to send them; read-only has no button", async () => {
    const onSend = vi.fn();
    const { rerender } = render(
      <PresenceCard
        counts={counts()}
        hasLinks={false}
        presence={null}
        onPresenceChange={() => {}}
        onSendLinks={onSend}
      />,
    );
    expect(screen.getByText("Non hai ancora mandato nessun link")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Invia i link" }));
    expect(onSend).toHaveBeenCalledOnce();
    rerender(
      <PresenceCard
        counts={counts()}
        hasLinks={false}
        presence={null}
        onPresenceChange={() => {}}
      />,
    );
    expect(screen.getByText("Non hai ancora mandato nessun link")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Invia i link" })).toBeNull();
  });
});

const diet = (over: Partial<DietData> = {}): DietData => ({
  yesCount: 30,
  withPrefs: 3,
  byDiet: [
    {
      value: "vegetarian",
      label: "Vegetariano",
      names: ["Anna Rossi", "Luca Rossi"],
      party: [false, false],
      partyCount: 0,
    },
    { value: "vegan", label: "Vegano", names: [], party: [], partyCount: 0 },
    {
      value: "gluten_free",
      label: "Senza glutine",
      names: ["Anna Rossi"],
      party: [false],
      partyCount: 0,
    },
    { value: "lactose_free", label: "Senza lattosio", names: [], party: [], partyCount: 0 },
  ],
  notes: [{ name: "Marta Bianchi", text: "Allergia alle noci" }],
  ...over,
});

describe("DietSummary", () => {
  it("is closed by default and opens with its rows, notes and reminder", async () => {
    render(<DietSummary summary={diet()} onShowInList={() => {}} />);
    const toggle = screen.getByRole("button", { name: "Riepilogo alimentare" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    // Closed = not rendered (health data of third parties stays out of the DOM).
    expect(screen.queryByTestId("diet-summary")).toBeNull();
    await userEvent.click(toggle);
    expect(screen.getByText("3 persone su 30 con preferenze")).toBeTruthy();
    expect(screen.getByText("Vegano · 0")).toBeTruthy();
    expect(screen.getByText("Allergie o altro · 1")).toBeTruthy();
    expect(screen.getByText("Marta Bianchi: Allergia alle noci")).toBeTruthy();
    expect(screen.getByText(/Le note degli invitati sono a parte/)).toBeTruthy();
    const veg = screen.getByRole("button", { name: "Vegetariano · 2" });
    expect(veg.getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(veg);
    const list = screen.getAllByRole("list")[0]!;
    expect(within(list).getByText("Luca Rossi")).toBeTruthy();
  });

  it("shows '(2 al party)' and the badge next to party names; 0 party stays as before (DES-23)", async () => {
    const withParty = diet({
      byDiet: [
        {
          value: "vegetarian",
          label: "Vegetariano",
          names: ["Anna Rossi", "Luca Rossi", "Gina Rossi"],
          party: [false, true, true],
          partyCount: 2,
        },
        { value: "vegan", label: "Vegano", names: [], party: [], partyCount: 0 },
      ],
    });
    const { unmount } = render(<DietSummary summary={withParty} onShowInList={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Riepilogo alimentare" }));
    const row = screen.getByRole("button", { name: "Vegetariano · 3 (2 al party)" });
    await userEvent.click(row);
    expect(screen.getByText("Luca Rossi · solo al party")).toBeTruthy();
    expect(screen.getByText("Anna Rossi")).toBeTruthy();
    expect(screen.getByText("Vegano · 0")).toBeTruthy();
    unmount();
    const noted = diet({ notes: [{ name: "Gina Rossi", text: "noci", party: true }] });
    const second = render(<DietSummary summary={noted} onShowInList={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Riepilogo alimentare" }));
    expect(screen.getByText("Gina Rossi · solo al party: noci")).toBeTruthy();
    second.unmount();
    render(<DietSummary summary={diet()} onShowInList={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Riepilogo alimentare" }));
    expect(screen.queryByText(/al party/)).toBeNull();
  });

  it("'Mostra nell'elenco' calls back and keeps the summary open", async () => {
    const onShow = vi.fn();
    render(<DietSummary summary={diet()} onShowInList={onShow} />);
    await userEvent.click(screen.getByRole("button", { name: "Riepilogo alimentare" }));
    await userEvent.click(screen.getByRole("button", { name: "Mostra nell'elenco" }));
    expect(onShow).toHaveBeenCalledOnce();
    expect(
      screen.getByRole("button", { name: "Riepilogo alimentare" }).getAttribute("aria-expanded"),
    ).toBe("true");
  });

  it("after 'Mostra nell'elenco' a line takes its place and keeps the focus (REV-38)", async () => {
    function Harness() {
      const [on, setOn] = useState(false);
      return <DietSummary summary={diet()} onShowInList={() => setOn(true)} inList={on} />;
    }
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Riepilogo alimentare" }));
    await userEvent.click(screen.getByRole("button", { name: "Mostra nell'elenco" }));
    const line = screen.getByText("Nell'elenco vedi solo loro");
    expect(document.activeElement).toBe(line);
    expect(document.activeElement).not.toBe(document.body);
  });

  it("hides 'Mostra nell'elenco' when the filter is already on", async () => {
    render(<DietSummary summary={diet()} onShowInList={() => {}} inList />);
    await userEvent.click(screen.getByRole("button", { name: "Riepilogo alimentare" }));
    expect(screen.getByText("3 persone su 30 con preferenze")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mostra nell'elenco" })).toBeNull();
  });

  it("empty states have no button", async () => {
    const { rerender } = render(
      <DietSummary
        summary={diet({ yesCount: 0, withPrefs: 0, notes: [] })}
        onShowInList={() => {}}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Riepilogo alimentare" }));
    expect(screen.getByText("Ancora nessun sì")).toBeTruthy();
    rerender(
      <DietSummary
        summary={diet({ yesCount: 4, withPrefs: 0, notes: [] })}
        onShowInList={() => {}}
      />,
    );
    expect(screen.getByText("Nessuna preferenza indicata")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mostra nell'elenco" })).toBeNull();
  });
});

function FiltersHarness({ rsvp }: { rsvp: boolean }) {
  const [filters, setFilters] = useState<GuestFilters>(NO_FILTERS);
  const trigger = useRef<HTMLButtonElement>(null);
  const partners = { a: "Tito", b: "Jolanda" };
  return (
    <>
      <FilterChips
        filters={filters}
        groups={[]}
        partners={partners}
        onChange={setFilters}
        returnFocus={trigger}
      />
      <FiltersSheet
        triggerRef={trigger}
        filters={filters}
        onChange={setFilters}
        groups={[]}
        partners={partners}
        matchCount={3}
        rsvp={rsvp}
      />
    </>
  );
}

describe("FiltersSheet 'Risposte'", () => {
  it("is absent without RSVP data", async () => {
    render(<FiltersHarness rsvp={false} />);
    await userEvent.click(screen.getByTestId("filters-button"));
    expect(screen.queryByText("Risposte")).toBeNull();
  });

  it("sets presence, diet and link filters as removable chips counted in 'Filtri'", async () => {
    render(<FiltersHarness rsvp />);
    await userEvent.click(screen.getByTestId("filters-button"));
    expect(screen.getByRole("heading", { name: "Risposte" })).toBeTruthy();
    expect(screen.getByText("Solo persone che vengono.")).toBeTruthy();
    const presence = screen.getByRole("radiogroup", { name: "Presenza" });
    await userEvent.click(within(presence).getByRole("radio", { name: "Sì" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Con preferenze alimentari" }));
    const link = screen.getByRole("radiogroup", { name: "Link" });
    await userEvent.click(within(link).getByRole("radio", { name: "Da condividere" }));
    await userEvent.click(screen.getByRole("button", { name: /Mostra 3 persone/ }));
    const chips = screen.getByTestId("filter-chips");
    expect(within(chips).getByRole("button", { name: "Rimuovi filtro Presenza: Sì" })).toBeTruthy();
    expect(
      within(chips).getByRole("button", { name: "Rimuovi filtro Con preferenze alimentari" }),
    ).toBeTruthy();
    expect(
      within(chips).getByRole("button", { name: "Rimuovi filtro Link: Da condividere" }),
    ).toBeTruthy();
    expect(screen.getByTestId("filters-button").textContent).toContain("(3)");
    await userEvent.click(
      within(chips).getByRole("button", { name: "Rimuovi filtro Presenza: Sì" }),
    );
    expect(screen.queryByRole("button", { name: "Rimuovi filtro Presenza: Sì" })).toBeNull();
    expect(screen.getByTestId("filters-button").textContent).toContain("(2)");
  });

  it("moves focus to the next chip after a removal, then to 'Filtri' (DES-101)", async () => {
    render(<FiltersHarness rsvp />);
    await userEvent.click(screen.getByTestId("filters-button"));
    const presence = screen.getByRole("radiogroup", { name: "Presenza" });
    await userEvent.click(within(presence).getByRole("radio", { name: "Sì" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Con preferenze alimentari" }));
    await userEvent.click(screen.getByRole("button", { name: /Mostra 3 persone/ }));
    await userEvent.click(screen.getByRole("button", { name: "Rimuovi filtro Presenza: Sì" }));
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Rimuovi filtro Con preferenze alimentari" }),
    );
    await userEvent.click(screen.getByRole("button", { name: /Rimuovi filtro Con preferenze/ }));
    expect(document.activeElement).toBe(screen.getByTestId("filters-button"));
  });
});

describe("deadlineRowText after date + 30 (FEAT-2026-039)", () => {
  const snapshot = { weddingDate: "2027-09-03", deadlineClosed: true };

  it("says the answers closed, with no deadline chosen and nothing to set", () => {
    expect(deadlineRowText({ ...snapshot, responsesUntil: null }, "2027-10-04", true)).toEqual({
      text: "Risposte chiuse 30 giorni dopo il matrimonio",
      action: null,
    });
  });

  it("names date + 30 for a later deadline", () => {
    expect(
      deadlineRowText({ ...snapshot, responsesUntil: "2027-12-01" }, "2027-10-04", true)?.text,
    ).toBe("Risposte chiuse il 3 ott");
  });
});

describe("deadlineRowText articles (DES-110)", () => {
  const row = (until: string, closed = false) =>
    deadlineRowText(
      { responsesUntil: until, weddingDate: null, deadlineClosed: closed },
      "2027-01-01",
      true,
    )?.text;
  it("says l'8 / all'8 and l'11 / all'11, and il / al for the other days", () => {
    expect(row("2027-12-08")).toBe("Risposte aperte fino all'8 dic");
    expect(row("2027-12-11")).toBe("Risposte aperte fino all'11 dic");
    expect(row("2027-12-12")).toBe("Risposte aperte fino al 12 dic");
    expect(row("2027-12-08", true)).toBe("Risposte chiuse l'8 dic");
    expect(row("2027-12-11", true)).toBe("Risposte chiuse l'11 dic");
    expect(row("2027-12-12", true)).toBe("Risposte chiuse il 12 dic");
  });
});
