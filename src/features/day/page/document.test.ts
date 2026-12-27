// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTheme } from "@/themes/approved";
import type { DayData } from "./data";
import { renderDay } from "./document";
import { DAY_SCRIPT } from "./script";

const NOW = new Date("2027-09-03T19:35:00+02:00");
const EVIL = `<img src=x onerror="alert(1)">`;

const data: DayData = {
  userId: "u",
  couple: "Jolanda & Tito",
  date: "2027-09-03",
  dateState: "chosen",
  place: { name: "Villa dei Cipressi", town: "Fiesole" },
  address: "Via dei Cipressi 1",
  moments: {
    status: "ok",
    data: [
      { starts: "16:00", title: "Cerimonia", audience: "all", place: null, note: null },
      { starts: "18:30", title: "Aperitivo", audience: "all", place: "Limonaia", note: EVIL },
      { starts: "20:00", title: "Cena", audience: "party", place: null, note: null },
    ],
  },
  suppliers: {
    status: "ok",
    data: [
      { id: "s1", category: "Fiori", name: EVIL, contactName: null, phone: "333 1234567" },
      { id: "s2", category: "", name: "Scatti", contactName: null, phone: null },
    ],
  },
  guests: {
    status: "ok",
    data: {
      tables: [{ id: "t", name: "Tavolo 3", spouses: false }],
      people: [
        { name: "Zia Pina", tableId: "t", seat: 5, spouse: false, partyOnly: false, answer: "yes" },
        {
          name: "Niccolò",
          tableId: null,
          seat: null,
          spouse: false,
          partyOnly: true,
          answer: "pending",
        },
      ],
    },
  },
  complete: true,
};

const html = (changes: Partial<DayData> = {}) =>
  renderDay({
    data: { ...data, ...changes },
    now: NOW,
    theme: getTheme("velluto"),
    fonts: { heading: "AAAA", headingExt: "", body: "BBBB", bodyExt: "" },
  });

function show(changes: Partial<DayData> = {}) {
  const parsed = new DOMParser().parseFromString(html(changes), "text/html");
  document.body.innerHTML = parsed.body.innerHTML;
  document.querySelectorAll("script").forEach((s) => s.remove());
  new Function(DAY_SCRIPT)();
}

const visible = (selector: string) =>
  [...document.querySelectorAll<HTMLElement>(selector)].filter((el) => !el.hidden);
const adesso = () => visible(".now > div")[0]!.textContent;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => vi.useRealTimers());

describe("the document", () => {
  it("carries no id of the app (REV-9)", () => {
    const page = html();
    expect(page).not.toMatch(/fornitori\/s[12]/);
    expect(page).toContain('href="/budget/fornitori"');
    expect(page).toContain('href="/?app=1"');
  });

  it("is complete in itself: no file of the app, nothing of the couple inside the scripts", () => {
    const page = html();
    expect(page).not.toContain("/_next/");
    expect(page).not.toMatch(/<script[^>]+src=/);
    expect(page).not.toContain(EVIL);
    expect(page).toContain("&lt;img src=x");
    for (const script of page.match(/<script>[\s\S]*?<\/script>/g)!) {
      expect(script).not.toMatch(/Jolanda|Zia Pina|1234567/);
    }
    expect(page).toContain('data-theme="velluto"');
    expect(page).toContain("data:font/woff2;base64,AAAA");
    expect(page).toContain('font-family:"R2Y Body";font-weight:300 900');
    expect(page).toContain("data:font/woff2;base64,BBBB");
    // the logo, and what matters now before the tools
    expect(page).toContain('aria-label="roadmap2yes, home"><svg');
    expect(page.indexOf('class="card now"')).toBeLessThan(page.indexOf('class="buttons"'));
  });

  it("says each empty or unread part on its own", () => {
    show({
      moments: { status: "ok", data: [] },
      suppliers: { status: "failed" },
      guests: { status: "hidden" },
      date: null,
      dateState: "none",
    });
    expect(document.body.textContent).toContain("Scegliete la data");
    expect(document.body.textContent).toContain("Nessun momento scritto.");
    expect(document.body.textContent).toContain("Non è stato possibile leggere questa parte.");
    expect(document.querySelector("#tavoli")).toBeNull();
    expect(document.querySelector('a[href="#tavoli"]')).toBeNull();
  });

  it("marks a provisional date", () => {
    show({ dateState: "provisional" });
    expect(document.body.textContent).toContain("Data provvisoria");
    expect(document.querySelector("[data-past-from]")).toBeNull();
  });
});

describe("the script", () => {
  it("rewrites nothing that did not change, and speaks only when the moment changes (REV-7)", async () => {
    show();
    const writes: MutationRecord[] = [];
    const seen = new MutationObserver((records) => writes.push(...records));
    seen.observe(document.body, { childList: true, characterData: true, subtree: true });
    vi.advanceTimersByTime(45_000);
    await Promise.resolve();
    expect(writes.filter((r) => !(r.target as Element).closest?.("#eta"))).toEqual([]);
    const live = [...document.querySelectorAll("[aria-live]")];
    expect(live.map((el) => el.id)).toEqual(["detto"]);
    expect(live[0]!.textContent).toBe("");
    vi.advanceTimersByTime(30 * 60_000);
    expect(live[0]!.textContent).toBe("Cena");
    seen.disconnect();
  });

  it("says which moment is the running one, not by colour only (REV-11)", () => {
    show();
    const current = () =>
      [...document.querySelectorAll('[aria-current="step"] h3')].map((h) => h.textContent);
    expect(current()).toEqual(["Aperitivo"]);
    vi.advanceTimersByTime(3600_000);
    expect(current().join()).toContain("Cena");
  });

  it("follows the clock: now and next, what is over, the age of the data", () => {
    show();
    expect(adesso()).toContain("Aperitivo");
    expect(adesso()).toContain("Fra 25 minuti");
    expect(document.querySelector(".moment.past h3")!.textContent).toBe("Cerimonia");
    expect(document.querySelector("#eta")!.textContent).toBe("Dati delle 19.35, adesso");
    vi.advanceTimersByTime(3 * 3600_000);
    expect(adesso()).toContain("Cena");
    expect(document.querySelectorAll(".moment.past")).toHaveLength(2);
    expect(document.querySelector("#eta")!.textContent).toBe("Dati delle 19.35, 3 ore fa");
    expect(document.querySelector("#eta")!.classList.contains("stale")).toBe(false);
  });

  it("highlights data older than a day, with its date", () => {
    show();
    vi.advanceTimersByTime(50 * 3600_000);
    expect(adesso()).toContain("Il giorno è passato");
    expect(document.querySelector("#eta")!.textContent).toBe(
      "Dati del 3 settembre alle 19.35, 2 giorni fa",
    );
    expect(document.querySelector("#eta")!.classList.contains("stale")).toBe(true);
  });

  it("finds a person without accents or order of the words", () => {
    show();
    const search = document.querySelector<HTMLInputElement>("#cerca")!;
    const type = (value: string) => {
      search.value = value;
      search.dispatchEvent(new Event("input"));
      return [...document.querySelectorAll("#trovati li")].map((li) => li.textContent);
    };
    expect(type("pina zia")).toEqual(["Zia PinaTavolo 3, posto 5"]);
    expect(type("niccolo")).toEqual(["NiccolòSolo al party, senza posto (in attesa)"]);
    expect(type("nessuno")).toEqual([]);
    expect(document.querySelector("#quanti")!.textContent).toBe("Nessuno con questo nome");
    expect(document.querySelector<HTMLElement>("#elenco")!.hidden).toBe(true);
    type("");
    expect(document.querySelector<HTMLElement>("#elenco")!.hidden).toBe(false);
  });

  it("changes light and dark for this page only, and remembers it", () => {
    show();
    const button = document.querySelector<HTMLButtonElement>("#modo")!;
    button.click();
    expect(document.documentElement.getAttribute("data-mode")).toBe("dark");
    expect(button.textContent).toBe("Chiaro");
    expect(localStorage.getItem("r2y-giorno-mode")).toBe("dark");
    expect(localStorage.getItem("r2y-mode")).toBeNull();
    // no screen lock in this browser: no button for it
    expect(document.querySelector<HTMLElement>("#sveglia")!.hidden).toBe(true);
  });
});
