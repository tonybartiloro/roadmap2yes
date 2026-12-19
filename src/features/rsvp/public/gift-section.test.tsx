// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GiftSection, GiftTopLink, type GiftAction } from "./GiftSection";
import { RsvpClosedGate } from "./RsvpClosedGate";
import { RsvpForm } from "./RsvpForm";
import { UnavailableBoundary } from "./UnavailableBoundary";
import type { GiftFormState, PublicGiftItem, PublicGifts } from "./gifts";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
afterEach(() => cleanup());

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const item = (n: number, extra: Partial<PublicGiftItem> = {}): PublicGiftItem => ({
  id: ID(n),
  kind: "item",
  name: `Frullatore ${n}`,
  price_cents: 12000,
  state: "available",
  url: "https://www.example.com/p/1",
  ...extra,
});
const gifts = (items: PublicGiftItem[], limit = false): PublicGifts => ({
  limit_reached: limit,
  items,
});
const COUPLE: [string, string] = ["Anna", "Luca"];
const text = (testId: string) => screen.getByTestId(testId).textContent;
const idle: GiftAction = vi.fn(async () => ({ status: "idle" }) as GiftFormState);

const section = (g: PublicGifts | null, over: Partial<Parameters<typeof GiftSection>[0]> = {}) => (
  <GiftSection
    action={idle}
    couple={COUPLE}
    gifts={g}
    esito={null}
    closed={false}
    warnUnsaved
    {...over}
  />
);
const person = {
  id: ID(9),
  first_name: "Mario",
  last_name: "Rossi",
  category: "adult" as const,
  status: null,
  diet: [],
  diet_note: null,
  answered_at: null,
};
const form = (after: React.ReactNode, topLink?: React.ReactNode) => (
  <RsvpForm
    action={async () => ({ status: "idle" })}
    couple={COUPLE}
    dateLabel="sabato"
    locationLabel="Villa"
    people={[person]}
    after={after}
    topLink={topLink}
  />
);

describe("GiftSection placement", () => {
  it("sits after the RSVP form, outside it, with the link on top", () => {
    const html = renderToString(form(section(gifts([item(1)])), <GiftTopLink />));
    expect(html.indexOf("Vai alla lista nozze")).toBeLessThan(html.indexOf("<form"));
    expect(html.indexOf('id="lista-nozze"')).toBeGreaterThan(
      html.lastIndexOf("</form>", html.indexOf('id="lista-nozze"')),
    );
    const before = html.slice(0, html.indexOf('id="lista-nozze"'));
    expect((before.match(/<form/g) ?? []).length).toBe((before.match(/<\/form>/g) ?? []).length);
    expect(html.indexOf('id="lista-nozze"')).toBeLessThan(html.indexOf("<footer"));
  });

  it("stays under the closed page with the banner first", () => {
    const html = renderToString(
      <RsvpClosedGate
        action={async () => ({ status: "idle" })}
        couple={COUPLE}
        dateLabel="sabato"
        locationLabel="Villa"
        people={[person]}
        deadlineOn="2027-06-12"
        topLink={<GiftTopLink />}
        after={section(gifts([item(1)]), { closed: true, warnUnsaved: false })}
      />,
    );
    expect(html.indexOf("rsvp-closed-banner")).toBeLessThan(html.indexOf("<h1"));
    expect(html.indexOf("Vai alla lista nozze")).toBeLessThan(html.indexOf('id="lista-nozze"'));
    expect(html).toContain("Le risposte si sono chiuse, ma puoi ancora scegliere un regalo.");
    expect(html).not.toContain("<noscript");
  });

  it("is absent with no list and no esito", () => {
    expect(renderToString(section(null))).toBe("");
  });
});

describe("GiftSection copy and states", () => {
  it("says who sees the choices, with the fallback 'gli sposi'", () => {
    const g = gifts([item(1)]);
    expect(renderToString(section(g))).toContain("solo Anna e Luca,");
    expect(renderToString(section(g, { couple: ["Anna", null] }))).toContain("solo gli sposi,");
  });

  it("warns about unsaved answers only inside noscript", () => {
    const html = renderToString(section(gifts([item(1)])));
    expect(html).toMatch(/<noscript>.*Hai risposte non salvate\?.*<\/noscript>/);
  });

  it("labels the commands with the item name and hides price 0 and taken shop links", () => {
    const g = gifts([
      item(1, { price_cents: 0 }),
      item(2, { state: "mine" }),
      item(3, { state: "taken" }),
      item(4, { kind: "fund", price_cents: null, state: "open", name: "Cena", url: null }),
    ]);
    const html = renderToString(section(g));
    expect(html).toContain('aria-label="Lo regalo io: Frullatore 1"');
    expect(html).toContain('aria-label="Non lo regalo più: Frullatore 2"');
    expect(html).toContain('aria-label="Partecipo alla quota: Cena"');
    expect(html).toContain("Regalo</p>");
    expect(html).toContain("Già presi (1)");
    expect(html).toContain("Hai scelto 1 regalo su 5");
    expect(html.match(/Vedi su example\.com/g)?.length).toBe(2);
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it("at the limit disables with aria-disabled and shows the reason", () => {
    render(section(gifts([item(1)], true)));
    const button = screen.getByRole("button", { name: "Lo regalo io: Frullatore 1" });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect((button as HTMLButtonElement).disabled).toBe(false);
    const reason = screen.getByText("Puoi prenotare al massimo 5 regali");
    expect(button.getAttribute("aria-describedby")).toBe(reason.id);
  });

  it("keeps status and alert regions mounted, boxed only when filled", () => {
    const empty = render(section(gifts([item(1)])));
    expect(empty.getByTestId("gift-status").classList.contains("border")).toBe(false);
    expect(empty.getByTestId("gift-alert").classList.contains("border")).toBe(false);
    cleanup();
    render(section(gifts([item(1)]), { esito: "limite" }));
    expect(screen.getByTestId("gift-alert").classList.contains("border")).toBe(true);
    expect(text("gift-alert")).toContain("Puoi prenotare al massimo 5");
    expect(text("gift-status")).toBe("");
  });

  it("floats the outcome box in a zero-height sticky wrapper (no layout shift, no blank gap)", () => {
    render(section(gifts([item(1, { state: "mine" })]), { esito: "preso" }));
    const wrapper = screen.getByTestId("gift-outcome");
    expect(wrapper.classList.contains("sticky")).toBe(true);
    expect(wrapper.classList.contains("h-0")).toBe(true);
    const status = screen.getByTestId("gift-status");
    expect(status.classList.contains("absolute")).toBe(true);
    expect(status.className).not.toContain("min-h");
    expect(wrapper.contains(screen.getByTestId("gift-alert"))).toBe(true);
  });

  it("gives the blocked button the outline look, without opacity", () => {
    render(section({ ...gifts([item(1)]), limit_reached: true }));
    const button = screen.getByRole("button", { name: /Lo regalo io/ });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.className).toContain("border-input");
    expect(button.className.split(" ")).not.toContain("opacity-50");
  });

  it("opens 'Già presi' for preso-da-altri only", () => {
    const g = gifts([item(1), item(2, { state: "taken" })]);
    expect(renderToString(section(g, { esito: "preso-da-altri" }))).toMatch(
      /<details[^>]* open=""/,
    );
    expect(renderToString(section(g))).not.toMatch(/<details[^>]* open/);
  });

  it("says everything is taken", () => {
    const html = renderToString(section(gifts([item(1, { state: "taken" })])));
    expect(html).toContain("Tutto già preso. Grazie!");
  });

  it("stays mounted with only the message after spenta/sparita, with no items or commands", () => {
    render(section(null, { esito: "spenta" }));
    expect(screen.getByRole("heading", { name: "Lista nozze", level: 2 })).toBeTruthy();
    expect(text("gift-alert")).toBe("La lista non è più visibile.");
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText(/Le tue scelte/)).toBeNull();
  });

  it("exposes data-hydrated once hydrated", async () => {
    render(section(gifts([item(1)])));
    await waitFor(() =>
      expect(screen.getByTestId("gift-section").getAttribute("data-hydrated")).toBe("true"),
    );
  });
});

describe("GiftSection outcome box (WCAG 2.4.11)", () => {
  const BOX = 90;
  async function choose(rowTop: number) {
    const rects = vi
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: Element) {
        const at = (top: number, height: number) =>
          ({ top, bottom: top + height, height }) as DOMRect;
        if (this.getAttribute("data-testid") === "gift-status") return at(0, BOX);
        if (this.id === `voce-${ID(2)}`) return at(rowTop, 180);
        return at(0, 0);
      });
    const scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    const action: GiftAction = vi.fn(
      async (): Promise<GiftFormState> => ({
        status: "result",
        esito: "preso",
        itemId: ID(2),
        gifts: gifts([item(1), item(2, { state: "mine" })]),
      }),
    );
    render(section(gifts([item(1), item(2)]), { action }));
    await userEvent.click(screen.getByRole("button", { name: "Lo regalo io: Frullatore 2" }));
    await waitFor(() => expect(text("gift-status")).toContain("Fatto"));
    rects.mockRestore();
    return scrollBy;
  }
  afterEach(() => vi.restoreAllMocks());

  it("scrolls a focused row that sits under the box to just below it", async () => {
    const scrollBy = await choose(60);
    expect(scrollBy).toHaveBeenCalledWith({ top: 60 - BOX - 8 });
  });

  it("leaves a row that is already below the box alone", async () => {
    const scrollBy = await choose(200);
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("keeps the live regions' roles", () => {
    render(section(gifts([item(1)])));
    const status = screen.getByTestId("gift-status");
    expect(status.getAttribute("role")).toBe("status");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(screen.getByTestId("gift-alert").getAttribute("role")).toBe("alert");
  });
});

describe("GiftSection with JavaScript", () => {
  it("shows the result, keeps the order and focuses the item", async () => {
    const g1 = gifts([item(1), item(2)]);
    const g2 = gifts([item(1), item(2, { state: "mine" })]);
    const action: GiftAction = vi.fn(async (): Promise<GiftFormState> => ({
      status: "result",
      esito: "preso",
      itemId: ID(2),
      gifts: g2,
    }));
    render(section(g1, { action }));
    await userEvent.click(screen.getByRole("button", { name: "Lo regalo io: Frullatore 2" }));
    await waitFor(() => expect(text("gift-status")).toContain("Fatto: lo regali tu."));
    expect(text("gift-status")).toContain("Hai scelto 1 regalo su 5.");
    const rows = screen.getAllByRole("listitem");
    // Item 2 is now "mine" and would sort first: it must stay second.
    expect(rows[0]!.textContent).toContain("Frullatore 1");
    expect(rows[1]!.textContent).toContain("Frullatore 2");
    expect(rows[1]!.textContent).toContain("Lo regali tu");
    expect(document.activeElement).toBe(document.getElementById(`voce-${ID(2)}`));
    const sent = vi.mocked(action).mock.calls[0]![1];
    expect(sent.get("op")).toBe("reserve");
    expect(sent.get("kind")).toBe("item");
    expect(sent.get("js")).toBe("1");
  });

  it("sends the kind the page showed: `fund` for a Quota (REV-37)", async () => {
    const action: GiftAction = vi.fn(async (): Promise<GiftFormState> => ({ status: "idle" }) as GiftFormState);
    render(section(gifts([item(1), item(4, { kind: "fund", price_cents: null, state: "open", name: "Cena", url: null })]), { action }));
    await userEvent.click(screen.getByRole("button", { name: "Partecipo alla quota: Cena" }));
    await waitFor(() => expect(action).toHaveBeenCalled());
    const sent = vi.mocked(action).mock.calls[0]![1];
    expect(sent.get("kind")).toBe("fund");
    expect(sent.get("op")).toBe("reserve");
  });

  it("keeps a row that was taken by someone else where it was, outside the details", async () => {
    const action: GiftAction = vi.fn(async (): Promise<GiftFormState> => ({
      status: "result",
      esito: "preso-da-altri",
      itemId: ID(2),
      gifts: gifts([item(1), item(2, { state: "taken" })]),
    }));
    render(section(gifts([item(1), item(2)]), { action }));
    await userEvent.click(screen.getByRole("button", { name: "Lo regalo io: Frullatore 2" }));
    await waitFor(() => expect(text("gift-alert")).toContain("Qualcun altro"));
    const row = document.getElementById(`voce-${ID(2)}`)!;
    expect(row.textContent).toContain("Già preso");
    expect(row.closest("details")).toBeNull();
    expect(screen.getAllByRole("listitem")[1]).toBe(row);
  });

  it("ignores a click at the limit and a second tap while a request is pending", async () => {
    const limited = vi.fn(async (): Promise<GiftFormState> => ({ status: "idle" }));
    render(section(gifts([item(1)], true), { action: limited }));
    await userEvent.click(screen.getByRole("button", { name: "Lo regalo io: Frullatore 1" }));
    expect(limited).not.toHaveBeenCalled();
    cleanup();

    let release: () => void = () => {};
    const slow = vi.fn(
      () =>
        new Promise<GiftFormState>((resolve) => {
          release = () => resolve({ status: "idle" });
        }),
    );
    render(section(gifts([item(1), item(2)]), { action: slow }));
    await userEvent.click(screen.getByRole("button", { name: "Lo regalo io: Frullatore 1" }));
    await userEvent.click(screen.getByRole("button", { name: "Lo regalo io: Frullatore 2" }));
    expect(slow).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() =>
      expect(
        screen
          .getByRole("button", { name: "Lo regalo io: Frullatore 1" })
          .getAttribute("aria-disabled"),
      ).toBeNull(),
    );
  });

  it("keeps this visit's choices and shows the closed intro when the form turns closed", async () => {
    const choose: GiftAction = vi.fn(async (): Promise<GiftFormState> => ({
      status: "result",
      esito: "preso",
      itemId: ID(1),
      gifts: gifts([item(1, { state: "mine" }), item(2)]),
    }));
    render(
      <RsvpForm
        action={async () => ({ status: "closed", deadlineOn: "2027-06-12", people: [] })}
        couple={COUPLE}
        dateLabel="sabato"
        locationLabel="Villa"
        people={[person]}
        after={section(gifts([item(1), item(2)]), { action: choose })}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Lo regalo io: Frullatore 1" }));
    await waitFor(() => expect(text("gift-status")).toContain("Fatto: lo regali tu."));
    expect(screen.queryByText(/Le risposte si sono chiuse, ma/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Invia le risposte" }));
    await waitFor(() => expect(screen.getByTestId("rsvp-closed-banner")).toBeTruthy());
    expect(text("gift-status")).toContain("Fatto: lo regali tu.");
    expect(document.getElementById(`voce-${ID(1)}`)!.textContent).toContain("Lo regali tu");
    expect(text("gift-section")).toContain("Le risposte si sono chiuse, ma puoi ancora");
  });

  it("moves the focus to the title for a retry and empties the section on list_off", async () => {
    const action: GiftAction = vi.fn(async (): Promise<GiftFormState> => ({
      status: "result",
      esito: "spenta",
      itemId: ID(1),
      gifts: null,
    }));
    render(section(gifts([item(1)]), { action }));
    await userEvent.click(screen.getByRole("button", { name: /Lo regalo io/ }));
    await waitFor(() => expect(text("gift-alert")).toBe("La lista non è più visibile."));
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 2 }));
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("replaces the whole page with the neutral content when the link is dead", async () => {
    const action: GiftAction = vi.fn(async (): Promise<GiftFormState> => ({
      status: "unavailable",
    }));
    render(
      <UnavailableBoundary>{form(section(gifts([item(1)]), { action }))}</UnavailableBoundary>,
    );
    await userEvent.click(screen.getByRole("button", { name: /Lo regalo io/ }));
    await waitFor(() => expect(screen.getByTestId("rsvp-unavailable")).toBeTruthy());
    expect(screen.queryByTestId("gift-section")).toBeNull();
  });
});
