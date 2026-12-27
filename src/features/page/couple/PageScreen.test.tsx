// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAP_LAYERS, type MapDrawing } from "@/domain/page/contract";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn(), warning: vi.fn() }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
  usePathname: () => "/invitati/pagina",
}));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("./actions", () => ({
  drawMapAction: vi.fn(),
  removePhotoAction: vi.fn(),
  saveDressAction: vi.fn(),
  savePhotoAction: vi.fn(),
  savePlaceAction: vi.fn(),
  saveStoryAction: vi.fn(),
  searchPlaceAction: vi.fn(),
  showPartAction: vi.fn(),
}));
vi.mock("./photo", () => ({ preparePhoto: vi.fn() }));
vi.stubGlobal("URL", Object.assign(URL, { revokeObjectURL: vi.fn() }));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

import {
  drawMapAction,
  savePhotoAction,
  savePlaceAction,
  saveStoryAction,
  searchPlaceAction,
  showPartAction,
} from "./actions";
import { preparePhoto } from "./photo";
import { PageScreen } from "./PageScreen";
import { ADDRESS_CHANGED, MAP_FAILED, OUTSIDE_ITALY, SHORT_LINK } from "./PlaceEditor";
import type { PageData, PartView } from "./types";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const DRAWING: MapDrawing = {
  v: 1,
  center: { lat: 43.8069, lon: 11.2932 },
  metres: 1600,
  w: 720,
  h: 441,
  paths: Object.fromEntries(MAP_LAYERS.map((layer) => [layer, ""])) as MapDrawing["paths"],
  labels: [],
};

const part = (over: Partial<PartView> = {}): PartView => ({
  version: 0,
  visible: false,
  body: null,
  note: null,
  lat: null,
  lon: null,
  map: null,
  colours: [],
  confirmed: true,
  ...over,
});

const PLACE = part({
  version: 2,
  visible: true,
  body: "Via di prova 1, Fiesole",
  lat: 43.8069,
  lon: 11.2932,
  map: DRAWING,
});

function show(over: Partial<PageData> = {}, place: Partial<PartView> = {}) {
  const user = userEvent.setup();
  const data: PageData = {
    parts: { cover: part(), place: { ...PLACE, ...place }, story: part(), dress: part() },
    photos: { cover: null, story: null },
    canWrite: true,
    location: { id: "luogo-1", name: "Villa dei Cipressi", comune: "Fiesole" },
    searchOn: true,
    tilesOn: true,
    programme: { visible: true, count: 5 },
    gifts: { visible: true, count: 12 },
    guestPhotos: { on: false },
    ...over,
  };
  render(<PageScreen {...data} />);
  return user;
}

const row = (key: string) => within(screen.getByTestId(`row-${key}`));
const sheet = () => within(screen.getByRole("dialog"));

async function openPlace(user: ReturnType<typeof userEvent.setup>) {
  await user.click(row("place").getByRole("button", { name: "Modifica: Luogo e mappa" }));
  return sheet();
}

describe("the list", () => {
  it("says the state of every section, with a switch only on the four of this page", () => {
    show();
    expect(row("place").getByText("Villa dei Cipressi, Fiesole")).toBeTruthy();
    expect(row("story").getByText("Da scrivere")).toBeTruthy();
    expect(row("programme").getByText("Acceso · 5 momenti")).toBeTruthy();
    expect(row("gifts").getByText("Accesa · 12 voci")).toBeTruthy();
    expect(row("photos").getByText("Spenta · si accende da Opzioni")).toBeTruthy();
    expect(screen.getAllByRole("switch")).toHaveLength(4);
    expect(row("programme").getByRole("link").getAttribute("href")).toBe("/invitati/programma");
    // an empty part cannot be switched on
    expect(row("story").getByRole("switch").hasAttribute("disabled")).toBe(true);
    expect(row("place").getByRole("switch").hasAttribute("disabled")).toBe(false);
  });

  it("switches a part off with an undo", async () => {
    vi.mocked(showPartAction).mockResolvedValue({ ok: true, data: { visible: false } });
    const user = show();
    await user.click(row("place").getByRole("switch"));
    expect(showPartAction).toHaveBeenCalledWith({ part: "place", visible: false });
    expect(mocks.toast).toHaveBeenCalledWith(
      "«Luogo e mappa» spenta.",
      expect.objectContaining({ action: expect.anything() }),
    );
  });

  it("lets a read-only account look and not change", async () => {
    const user = show({ canWrite: false });
    expect(screen.queryAllByRole("switch")).toHaveLength(0);
    expect(row("place").getByText("Accesa · Villa dei Cipressi, Fiesole")).toBeTruthy();
    await user.click(row("place").getByRole("button", { name: "Vedi: Luogo e mappa" }));
    expect(sheet().queryByRole("button", { name: /Sì, è qui|Cerca|Usa/ })).toBeNull();
    expect(sheet().getByText("Potete guardare, non modificare.")).toBeTruthy();
  });
});

describe("the place", () => {
  it("searches only when asked and draws the chosen result", async () => {
    vi.mocked(searchPlaceAction).mockResolvedValue({
      status: "ok",
      places: [{ label: "Piazza di prova, Fiesole", lat: 43.81, lon: 11.29 }],
    });
    vi.mocked(drawMapAction).mockResolvedValue(DRAWING);
    const user = show({}, { lat: null, lon: null, map: null });
    const open = await openPlace(user);
    await user.type(open.getByLabelText("Indirizzo"), " bis");
    expect(searchPlaceAction).not.toHaveBeenCalled();
    await user.click(open.getByRole("button", { name: "Cerca" }));
    expect(searchPlaceAction).toHaveBeenCalledTimes(1);
    expect(searchPlaceAction).toHaveBeenCalledWith({ text: "Via di prova 1, Fiesole bis" });
    expect(open.getByText("© OpenStreetMap")).toBeTruthy();
    await user.click(open.getByRole("button", { name: "Piazza di prova, Fiesole" }));
    expect(drawMapAction).toHaveBeenCalledWith({ lat: 43.81, lon: 11.29 });
    expect(await open.findByTestId("pin-map")).toBeTruthy();
    expect(open.getByRole("button", { name: "Sì, è qui" })).toBeTruthy();
  });

  it("with the search off shows only the link and the coordinates, with how to get them", async () => {
    const user = show({ searchOn: false });
    const open = await openPlace(user);
    expect(open.queryByRole("button", { name: "Cerca" })).toBeNull();
    expect(open.queryByText(/OpenStreetMap\.$/)).toBeNull();
    expect(open.getByText(/Incollate il link di Google Maps o le coordinate/)).toBeTruthy();
    expect(open.getByText(/tenete il dito sul posto/)).toBeTruthy();
  });

  it("refuses a short link and warns about a point outside Italy", async () => {
    vi.mocked(drawMapAction).mockResolvedValue(null);
    const user = show({}, { lat: null, lon: null, map: null });
    const open = await openPlace(user);
    const field = open.getByLabelText("Oppure un link di Google Maps o le coordinate");
    await user.type(field, "https://maps.app.goo.gl/abc{Enter}");
    expect(open.getByText(SHORT_LINK)).toBeTruthy();
    expect(savePlaceAction).not.toHaveBeenCalled();
    await user.clear(field);
    await user.type(field, "11.2932, 43.8069{Enter}");
    expect(await open.findByText(OUTSIDE_ITALY)).toBeTruthy();
    expect(open.getByText(MAP_FAILED)).toBeTruthy();
    expect(open.getByRole("button", { name: "Riprova" })).toBeTruthy();
  });

  it("moves the pin with the arrows and saves it", async () => {
    vi.mocked(savePlaceAction).mockResolvedValue({
      ok: true,
      data: { version: 3, map: DRAWING },
    });
    const user = show();
    const open = await openPlace(user);
    fireEvent.keyDown(open.getByRole("button", { name: /^Il segno sulla mappa/ }), {
      key: "ArrowRight",
    });
    await user.click(open.getByRole("button", { name: "Sì, è qui" }));
    const sent = vi.mocked(savePlaceAction).mock.calls[0]![0] as {
      version: number;
      point: { lat: number; lon: number };
    };
    expect(sent.version).toBe(2);
    expect(sent.point.lon).toBeGreaterThan(11.2932);
    expect(sent.point.lat).toBeCloseTo(43.8069, 5);
  });

  it("asks to confirm a place whose location changed, showing the old one", async () => {
    const user = show({}, { confirmed: false, note: "Parcheggio dietro" });
    expect(row("place").getByText("Il luogo è cambiato: confermatelo")).toBeTruthy();
    const open = await openPlace(user);
    expect(open.getByText("È ancora questo il luogo?")).toBeTruthy();
    expect(open.getByDisplayValue("Via di prova 1, Fiesole")).toBeTruthy();
    expect(open.getByTestId("pin-map")).toBeTruthy();
    expect(open.getByRole("button", { name: "Sì, è ancora questo" })).toBeTruthy();
    expect(savePlaceAction).not.toHaveBeenCalled();
  });

  it("never keeps the old map under a new address: it asks for the point, or saves without", async () => {
    vi.mocked(searchPlaceAction).mockResolvedValue({ status: "none" } as never);
    vi.mocked(savePlaceAction).mockResolvedValue({ ok: true, data: { version: 3, map: null } });
    const user = show({}, { confirmed: false });
    const open = await openPlace(user);
    const address = open.getByLabelText("Indirizzo");
    await user.clear(address);
    await user.type(address, "Via Nuova 2, Fiesole");
    expect(open.queryByTestId("pin-map")).toBeNull();
    expect(open.getByText(ADDRESS_CHANGED)).toBeTruthy();
    expect(open.queryByRole("button", { name: "Sì, è ancora questo" })).toBeNull();
    await user.click(open.getByRole("button", { name: "Cerca il nuovo punto" }));
    expect(searchPlaceAction).toHaveBeenCalledWith({ text: "Via Nuova 2, Fiesole" });
    expect(savePlaceAction).not.toHaveBeenCalled();
    await user.click(open.getByRole("button", { name: "Salva senza mappa" }));
    expect(savePlaceAction).toHaveBeenCalledWith(
      expect.objectContaining({
        address: "Via Nuova 2, Fiesole",
        point: null,
        location: "luogo-1",
      }),
    );
  });

  it("takes a pasted point as the confirmation of the new address", async () => {
    vi.mocked(drawMapAction).mockResolvedValue(DRAWING);
    const user = show();
    const open = await openPlace(user);
    await user.type(open.getByLabelText("Indirizzo"), " bis");
    await user.type(
      open.getByLabelText("Oppure un link di Google Maps o le coordinate"),
      "43.81, 11.29",
    );
    await user.click(open.getByRole("button", { name: "Usa il nuovo punto" }));
    expect(await open.findByTestId("pin-map")).toBeTruthy();
    expect(open.getByRole("button", { name: "Sì, è qui" })).toBeTruthy();
    expect(savePlaceAction).not.toHaveBeenCalled();
  });

  it.each(["during", "after"])(
    "offers no result of a search when the address is edited %s it",
    async (when) => {
      let answer!: () => void;
      vi.mocked(searchPlaceAction).mockReturnValue(
        new Promise(
          (done) =>
            (answer = () =>
              done({
                status: "ok",
                places: [{ label: "Piazza di prova, Fiesole", lat: 43.81, lon: 11.29 }],
              })),
        ),
      );
      const user = show({}, { lat: null, lon: null, map: null });
      const open = await openPlace(user);
      const address = open.getByLabelText("Indirizzo");
      await user.click(open.getByRole("button", { name: "Cerca" }));
      if (when === "during") await user.type(address, " bis");
      await act(async () => answer());
      if (when === "after") await user.type(address, " bis");
      expect(open.queryByRole("button", { name: "Piazza di prova, Fiesole" })).toBeNull();
      expect(drawMapAction).not.toHaveBeenCalled();
    },
  );

  it("drops the drawing of a point that is no longer the one asked for", async () => {
    let first!: (made: MapDrawing) => void;
    vi.mocked(drawMapAction)
      .mockReturnValueOnce(new Promise((done) => (first = done)))
      .mockResolvedValueOnce(null);
    const user = show({}, { lat: null, lon: null, map: null });
    const open = await openPlace(user);
    const field = open.getByLabelText("Oppure un link di Google Maps o le coordinate");
    await user.type(field, "43.81, 11.29{Enter}");
    await user.type(field, "43.82, 11.30{Enter}");
    await act(async () => first(DRAWING));
    expect(open.queryByTestId("pin-map")).toBeNull();
    expect(open.getByText(MAP_FAILED)).toBeTruthy();
  });
});

describe("the story photo", () => {
  /** A photo already chosen, as `PhotoField` hands it over. */
  async function choose(user: ReturnType<typeof userEvent.setup>) {
    await user.click(row("story").getByRole("button", { name: "Scrivi: La nostra storia" }));
    await user.type(sheet().getByLabelText("La vostra storia"), "Una cena.");
    await user.upload(
      document.querySelector<HTMLInputElement>('input[type="file"]')!,
      new File(["x"], "noi.jpg", { type: "image/jpeg" }),
    );
  }

  it.each([
    ["refused", () => Promise.resolve({ ok: false, code: "invalid", message: "Non va." })],
    ["lost", () => Promise.reject(new Error("rete"))],
  ])("stays chosen, with the form open and no 'Salvato.', when it is %s", async (_, answer) => {
    vi.mocked(preparePhoto).mockResolvedValue({
      large: new Blob(["l"]),
      small: new Blob(["s"]),
      url: "blob:scelta",
    });
    vi.mocked(saveStoryAction).mockResolvedValue({
      ok: true,
      data: { version: 1, visible: true },
    } as never);
    vi.mocked(savePhotoAction).mockImplementation(answer as never);
    const user = show();
    await choose(user);
    await user.click(sheet().getByRole("button", { name: "Salva" }));
    expect(sheet().getByText(/^Il testo è salvato, la foto no/)).toBeTruthy();
    expect(mocks.toast).not.toHaveBeenCalled();
    expect(document.querySelector('img[src="blob:scelta"]')).toBeTruthy();
    expect(sheet().getByRole("button", { name: "Salva" }).hasAttribute("disabled")).toBe(false);
  });
});

describe("after a save", () => {
  async function saveStory(visible: boolean) {
    vi.mocked(saveStoryAction).mockResolvedValue({
      ok: true,
      data: { version: 1, visible },
    } as never);
    const user = show();
    await user.click(row("story").getByRole("button", { name: "Scrivi: La nostra storia" }));
    await user.type(sheet().getByLabelText("La vostra storia"), "Una cena.");
    await user.click(sheet().getByRole("button", { name: "Salva" }));
  }

  it("says the guests do not see it yet, and offers the switch", async () => {
    vi.mocked(showPartAction).mockResolvedValue({ ok: true, data: { visible: true } });
    await saveStory(false);
    const [text, options] = mocks.toast.mock.calls.at(-1) as unknown as [
      string,
      { action: { label: string; onClick: () => void } },
    ];
    expect(text).toBe("Salvato. Gli ospiti non la vedono ancora.");
    expect(options.action.label).toBe("Accendi");
    options.action.onClick();
    expect(showPartAction).toHaveBeenCalledWith({ part: "story", visible: true });
  });

  it("says only that it is saved when the part is on", async () => {
    await saveStory(true);
    expect(mocks.toast.mock.calls.at(-1)).toEqual(["Salvato."]);
  });
});

describe("turning a tablet", () => {
  it("keeps what was typed in the column when it goes and comes back", async () => {
    let wide = true;
    const listeners = new Set<() => void>();
    vi.stubGlobal("matchMedia", () => ({
      get matches() {
        return wide;
      },
      addEventListener: (_: string, run: () => void) => listeners.add(run),
      removeEventListener: (_: string, run: () => void) => listeners.delete(run),
    }));
    const turn = (to: boolean) =>
      act(() => {
        wide = to;
        listeners.forEach((run) => run());
      });
    const user = show();
    await user.type(screen.getByLabelText("Indirizzo"), " bis");
    turn(false);
    expect(screen.queryByLabelText("Indirizzo")).toBeNull();
    turn(true);
    expect(screen.getByDisplayValue("Via di prova 1, Fiesole bis")).toBeTruthy();
    vi.unstubAllGlobals();
  });
});
