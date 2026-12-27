// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PageLinks, WeddingPageInfo } from "@/domain/page/contract";
import type { RsvpPageData, RsvpPerson } from "../public-rpc";
import { GuestPageView } from "./GuestPageView";

/** FEAT-2026-039: the guest page as the couple's parts, the link's people and the answers make it. */
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
afterEach(cleanup);

const person = (first_name: string, over: Partial<RsvpPerson> = {}): RsvpPerson => ({
  id: first_name,
  first_name,
  last_name: "",
  category: "adult",
  status: "yes",
  diet: [],
  diet_note: null,
  answered_at: "2027-03-10T10:00:00+00:00",
  ...over,
});

const data = (over: Partial<RsvpPageData> = {}): RsvpPageData => ({
  couple: ["Jolanda", "Tito"],
  date: "2027-06-12",
  location: { name: "Villa dei Cipressi", comune: "Fiesole" },
  people: [person("Marta"), person("Luca")],
  deadline: null,
  gifts: null,
  invitation: null,
  ...over,
});

const INFO: WeddingPageInfo = {
  cover: { stamp: "a1b2c3d4", w: 2000, h: 1333 },
  place: {
    address: "Via delle Querce 12, Fiesole",
    note: "Si parcheggia sul viale.",
    lat: null,
    lon: null,
    map: null,
  },
  story: { text: "Primo.\n\nSecondo.", photo: null },
  dress: { text: "Elegante.", colours: [{ name: "Salvia", hex: "#8fa07c" }] },
};
const LINKS: PageLinks = {
  image: (slot, size, stamp) => `/immagine/${slot}-${size}-${stamp}.jpg`,
  calendar: (event) => `/calendario?per=${event}`,
};

async function view(
  page: RsvpPageData,
  extra: { info?: WeddingPageInfo | null; links?: PageLinks | null } = {},
) {
  return GuestPageView({
    page,
    invito: undefined,
    esito: null,
    now: new Date("2027-03-10T10:00:00Z"),
    answer: async () => ({ status: "idle" }),
    gift: null,
    ...extra,
  });
}

const pills = () =>
  within(screen.getByRole("navigation", { name: "In questa pagina" }))
    .getAllByRole("link")
    .map((link) => link.textContent);

describe("the guest page", () => {
  it("draws the parts switched on, with a jump link for each and the answers first in the code", async () => {
    const { container } = render(await view(data(), { info: INFO, links: LINKS }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Jolanda & Tito");
    for (const name of ["Il luogo", "La nostra storia", "Come vestirsi"])
      expect(screen.getByRole("region", { name })).toBeTruthy();
    expect(pills()).toEqual(["Risposte", "Luogo", "Storia", "Vestiti"]);
    const html = container.innerHTML;
    expect(html.indexOf('id="risposte"')).toBeLessThan(html.indexOf('id="luogo"'));
    expect(screen.getByRole("link", { name: "Come arrivare" }).getAttribute("href")).toBe("#luogo");
    expect(screen.getByRole("link", { name: /calendario/i }).getAttribute("href")).toBe(
      "/calendario?per=wedding",
    );
    const cover = screen.getByTestId("page-cover");
    expect(cover.getAttribute("srcset")).toBe(
      "/immagine/cover-small-a1b2c3d4.jpg 1200w, /immagine/cover-large-a1b2c3d4.jpg 2000w",
    );
    const waze = screen.getByRole("link", { name: /^Waze/ });
    expect(waze.getAttribute("rel")).toBe("noreferrer");
    expect(waze.getAttribute("href")).toContain("?q=Via%20delle%20Querce");
  });

  it("after the day has no calendar and awaits nobody; 'Come arrivare' stays", async () => {
    const people = [person("Paolo", { party_only: true })];
    render(await view(data({ people, date: "2027-03-09" }), { info: INFO, links: LINKS }));
    expect(screen.queryByRole("link", { name: /calendario/i })).toBeNull();
    expect(screen.queryByText(/aspettiamo al party/)).toBeNull();
    expect(screen.getByRole("link", { name: "Come arrivare" })).toBeTruthy();
    cleanup();
    // on the day itself everything is still there
    render(await view(data({ people, date: "2027-03-10" }), { info: INFO, links: LINKS }));
    expect(screen.getByRole("link", { name: /calendario/i })).toBeTruthy();
    expect(screen.getByText("Ti aspettiamo al party")).toBeTruthy();
  });

  it.each([
    [
      "mixed",
      [person("Marta", { status: null }), person("Paolo", { party_only: true, status: null })],
    ],
    ["party only", [person("Paolo", { party_only: true, status: null })]],
  ])("after the day no card of a %s link awaits anybody", async (_, people) => {
    const unanswered = people.map((p) => ({ ...p, answered_at: null }));
    render(await view(data({ people: unanswered, date: "2027-03-10" })));
    expect(screen.getByText("Ora e luogo te li dicono gli sposi.")).toBeTruthy();
    cleanup();
    render(await view(data({ people: unanswered, date: "2027-03-09" })));
    expect(screen.getByTestId("rsvp-invite-Paolo").textContent).toMatch(/^Invito/);
    expect(document.body.textContent).not.toMatch(/Ti aspettano|Ora e luogo|aspettiamo al party/);
  });

  it("with nothing switched on has no section, no link to one and no calendar: still a whole page", async () => {
    render(await view(data()));
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByRole("link", { name: /Come arrivare|calendario/i })).toBeNull();
    expect(screen.queryByTestId("page-cover")).toBeNull();
    expect(screen.getByText("Villa dei Cipressi, Fiesole")).toBeTruthy();
    expect(screen.getByText("Tenete questo link: tutto quello che serve sta qui.")).toBeTruthy();
  });

  it("before anybody answers the form comes first: no jump links", async () => {
    const people = [person("Marta", { status: null, answered_at: null })];
    render(await view(data({ people }), { info: INFO, links: LINKS }));
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.getByRole("button", { name: "Invia la risposta" })).toBeTruthy();
  });

  const invitation = {
    first: 1 as const,
    people: ["Marta", "Paolo"],
    wedding: { time: "16:30", style: "classico", palette: null, phrase: null, music: null },
    party: { time: "22:30", style: "festa", palette: null, phrase: null, music: null },
  };

  it("party guests only: the party's time and calendar, 'Vi aspettiamo al party', never 'solo' (rule 5)", async () => {
    const people = [person("Paolo", { party_only: true }), person("Sofia", { party_only: true })];
    const out = renderToString(
      await view(data({ people, invitation: invitation as never }), { info: INFO, links: LINKS }),
    ).replaceAll("<!-- -->", "");
    expect(out).toContain("Vi aspettiamo al party");
    expect(out).toContain("Sabato 12 giugno 2027, dalle 22.30");
    expect(out).toContain("/calendario?per=party");
    expect(out).toContain("per organizzare la festa");
    expect(out).not.toMatch(/16\.30|solo al party|per=wedding|il matrimonio;/);
    expect(out).toContain("Invito al party");
  });

  it("a mixed link: the wedding's header, plus one line and a calendar for who is at the party (rule 6)", async () => {
    const people = [person("Marta"), person("Paolo", { party_only: true })];
    render(await view(data({ people, invitation: invitation as never }), { links: LINKS }));
    expect(screen.getByText("Sabato 12 giugno 2027, ore 16.30")).toBeTruthy();
    expect(screen.getByTestId("party-extra").textContent).toBe(
      "Per Paolo: il party, dalle 22.30Calendario del party",
    );
    expect(screen.getByRole("link", { name: "Calendario del party" }).getAttribute("href")).toBe(
      "/calendario?per=party",
    );
  });

  it("no date, no calendar; no links, no photo and no calendar", async () => {
    render(await view(data({ date: null }), { links: LINKS }));
    expect(screen.getByText("Data da confermare")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /calendario/i })).toBeNull();
    cleanup();
    render(await view(data(), { info: INFO }));
    expect(screen.queryByTestId("page-cover")).toBeNull();
    expect(screen.queryByRole("link", { name: /calendario/i })).toBeNull();
  });

  it("closed: the banner first, the answers read-only, the parts still there", async () => {
    render(await view(data({ deadline: { on: "2027-03-01", closed: true } }), { info: INFO }));
    expect(screen.getByRole("note")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Invia/ })).toBeNull();
    expect(screen.getByRole("region", { name: "Il luogo" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Le vostre risposte" })).toBeTruthy();
    await userEvent.setup().click(screen.getByRole("link", { name: "Luogo" }));
  });
});
