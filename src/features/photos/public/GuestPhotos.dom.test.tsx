// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MB } from "@/domain/photos";
import type { PhotoPage } from "../contract";
import { GuestPhotos } from "./GuestPhotos";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(cleanup);

const page = (over: Partial<PhotoPage> = {}): PhotoPage => ({
  trial: false,
  state: "open",
  opensOn: "2027-06-11",
  closesOn: "2027-07-12",
  couple: ["Jolanda", "Tito"],
  date: "2027-06-12",
  themeId: "giardino",
  style: null,
  palette: null,
  allowVideos: true,
  maxPhotoBytes: 15 * MB,
  maxVideoBytes: 100 * MB,
  maxGuestBytes: 200 * MB,
  spaceLeft: 200 * MB,
  full: false,
  me: null,
  ...over,
});

const me = (over: Partial<NonNullable<PhotoPage["me"]>> = {}) => ({
  name: "Anna",
  blocked: false,
  notice: true,
  spaceLeft: 200 * MB,
  files: [],
  ...over,
});

const show = (value: PhotoPage) => render(<GuestPhotos token="t" page={value} />);
const picker = () => document.querySelector('input[type="file"]');
/** No name of a storage service is ever read by a guest (BR16). */
const noService = () => expect(document.body.textContent).not.toMatch(/drive|google|backblaze/i);

describe("the guest's page, state by state", () => {
  it("first visit: name and information before anything can be chosen (AC3, BR9)", () => {
    show(page());
    expect(screen.getByLabelText("Come ti chiami?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ho capito, continua" })).toBeTruthy();
    expect(document.body.textContent).toContain("fino al 12 luglio");
    expect(picker()).toBeNull();
    noService();
  });

  it("with a name: choose, room left, photos and videos", () => {
    show(page({ me: me(), trial: true }));
    expect(picker()?.getAttribute("accept")).toBe("image/*,video/*");
    expect(screen.getByRole("button", { name: "Scegli foto e video" })).toBeTruthy();
    expect(document.body.textContent).toContain("Ti restano 200\u00a0MB");
    expect(screen.getByText("È una prova: gli ospiti non la vedono")).toBeTruthy();
    noService();
  });

  it("videos switched off: only pictures are offered", () => {
    show(page({ me: me(), allowVideos: false }));
    expect(picker()?.getAttribute("accept")).toBe("image/*");
  });

  it.each([
    ["not_open", "Potrai caricare dall'11 giugno"],
    ["closed", "La raccolta è chiusa"],
    ["stopped", "Per ora non si può caricare"],
    ["unavailable", "Per ora non si può caricare"],
  ] as const)("%s: one clear box, nothing to choose (AC2)", (state, title) => {
    show(page({ state }));
    expect(screen.getByRole("heading", { name: title })).toBeTruthy();
    expect(picker()).toBeNull();
    expect(screen.queryByLabelText("Come ti chiami?")).toBeNull();
    noService();
  });

  it("closed, with own files: they can still be seen and deleted (AC9)", () => {
    const file = {
      id: "1",
      kind: "photo",
      state: "ready",
      bytes: MB,
      at: "2027-06-12T16:00:00Z",
      fingerprint: "f",
      preview: null,
      large: null,
    } as const;
    show(page({ state: "closed", me: me({ files: [file] }) }));
    expect(
      screen.getByRole("button", { name: "La tua foto, sabato 12 giugno, 18:00" }),
    ).toBeTruthy();
    expect(picker()).toBeNull();
  });

  it("blocked: said plainly, nothing to choose", () => {
    show(page({ me: me({ blocked: true }) }));
    expect(document.body.textContent).toContain("Da questo telefono non si può caricare.");
    expect(picker()).toBeNull();
  });

  it("with the collection full, says so and asks to delete nothing (BR12)", () => {
    show(page({ state: "unavailable", full: true, spaceLeft: 0 }));
    expect(screen.getByRole("heading", { name: "La raccolta è piena" })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/elimina|cancella|Ti restano/i);
    cleanup();

    const sent = {
      id: "1",
      kind: "photo",
      state: "ready",
      bytes: MB,
      at: "2027-06-12T16:00:00Z",
      fingerprint: "f",
      preview: null,
      large: null,
    } as const;
    show(page({ state: "unavailable", full: true, spaceLeft: 0, me: me({ files: [sent] }) }));
    expect(document.body.textContent).toContain("La raccolta è piena");
    expect(screen.getByRole("button", { name: /^La tua foto/ })).toBeTruthy();
    expect(picker()).toBeNull();
    cleanup();

    show(
      page({
        state: "unavailable",
        full: true,
        spaceLeft: 0,
        me: me({ files: [{ ...sent, state: "uploading" }] }),
      }),
    );
    expect(picker()).not.toBeNull();
  });

  it("says what to do when the browser does not let pick files, before and after the name", () => {
    for (const value of [page(), page({ me: me() })]) {
      show(value);
      expect(document.body.textContent).toContain("apri questa pagina in Safari o Chrome");
      cleanup();
    }
  });

  it("says whom to ask for the files of another phone (AC9)", () => {
    show(page({ me: me() }));
    expect(document.body.textContent).toContain(
      "Hai mandato foto da un altro telefono? Per vederle o toglierle chiedi a Jolanda e Tito.",
    );
  });
});

describe("with the gallery on (AC10)", () => {
  const on = (over: Partial<PhotoPage> = {}) =>
    page({ gallery: { lastDay: "2027-09-12" }, ...over });
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ ok: true, files: [], next: null, photos: 0, videos: 0, lastDay: null }),
      ),
    );
  });
  afterEach(() => vi.unstubAllGlobals());
  const gallery = () => screen.queryByRole("heading", { name: "Le foto di tutti" });

  it("gallery off: no gallery and no way to only look", () => {
    show(page());
    expect(screen.queryByRole("button", { name: "Voglio solo guardare" })).toBeNull();
    cleanup();
    show(page({ me: me() }));
    expect(gallery()).toBeNull();
    expect(screen.getByRole("heading", { name: "Quelle che hai mandato" })).toBeTruthy();
  });

  it("first visit: only looking needs no name, and adding goes back to it (BR9)", async () => {
    show(on());
    expect(document.body.textContent).toContain("Gli sposi possono prolungare");
    expect(gallery()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Voglio solo guardare" }));
    expect(await screen.findByText("Ancora nessuna foto. La prima può essere tua.")).toBeTruthy();
    expect(screen.queryByLabelText("Come ti chiami?")).toBeNull();
    expect(picker()).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Aggiungi foto e video" })[0]!);
    expect(screen.getByLabelText("Come ti chiami?")).toBeTruthy();
    noService();
  });

  it("with a name: the gallery instead of one's own list, no upload heading with nothing to send", () => {
    show(on({ me: me() }));
    expect(gallery()).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Quelle che hai mandato" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Le tue foto e i video" })).toBeNull();
    expect(picker()).not.toBeNull();
    expect(document.body.textContent).toContain("Ti restano 200\u00a0MB");
  });

  it("closed: says until when one can look, nothing to add", async () => {
    show(on({ state: "closed" }));
    expect(document.body.textContent).toContain("La raccolta è chiusa");
    expect(document.body.textContent).toContain("Puoi guardare le foto fino al 12 settembre.");
    expect(await screen.findByText("Qui non è arrivata nessuna foto.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Aggiungi/ })).toBeNull();
    expect(picker()).toBeNull();
  });

  it("not open yet: the page of release 1", () => {
    show(on({ state: "not_open" }));
    expect(gallery()).toBeNull();
    expect(screen.getByRole("heading", { name: /^Potrai caricare/ })).toBeTruthy();
  });
});

describe("what was chosen and not finished (AC5)", () => {
  const KEY = "r2y-foto:da-finire:t";
  const names = () => JSON.parse(window.localStorage.getItem(KEY) ?? "[]") as { name: string }[];

  it("goes away for good when picked again, even under another name", async () => {
    window.localStorage.setItem(KEY, JSON.stringify([{ name: "IMG_1.jpg", bytes: 3 }]));
    show(page({ me: me() }));
    expect(document.body.textContent).toContain("1 file non è finito");

    const file = new File(["abc"], "image.jpg", { type: "image/jpeg" });
    fireEvent.change(picker()!, { target: { files: [file] } });

    await waitFor(() => expect(names().map((f) => f.name)).not.toContain("IMG_1.jpg"));
    expect(document.body.textContent).not.toContain("non è finito");
    window.localStorage.clear();
  });
});

describe("with a personal link (AC12)", () => {
  const ANNA = { id: "g1", name: "Anna" };
  const LUCA = { id: "g2", name: "Luca" };
  const link = (over: Partial<PhotoPage> = {}) =>
    page({ via: "link", people: [ANNA, LUCA], ...over });
  const sent: unknown[] = [];
  beforeEach(() => {
    sent.length = 0;
    window.scrollTo = () => undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body));
        sent.push(body);
        return Response.json(
          body.op === "list"
            ? { ok: true, files: [], next: null, photos: 0, videos: 0, lastDay: null }
            : { ok: true, name: body.person === "g2" ? "Luca" : "Anna", blocked: false },
        );
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());
  const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

  it("one person: greeted by name, the information, one button and no name to type", async () => {
    show(link({ people: [ANNA] }));
    expect(screen.getByRole("heading", { name: "Ciao Anna" })).toBeTruthy();
    expect(screen.queryByLabelText("Come ti chiami?")).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByRole("heading", { name: "Prima di caricare" })).toBeTruthy();
    fireEvent.click(button("Ho capito, continua"));
    await waitFor(() => expect(picker()).not.toBeNull());
    expect(sent).toContainEqual({ op: "choose", token: "t", person: "g1", notice: true });
    noService();
  });

  it("several: who are you, nothing until one is chosen", async () => {
    show(link());
    expect(screen.getByRole("heading", { name: "Chi sei?" })).toBeTruthy();
    expect(button("Prima dicci chi sei").disabled).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "Luca" }));
    fireEvent.click(button("Ho capito, continua"));
    await waitFor(() => expect(picker()).not.toBeNull());
    expect(sent).toContainEqual({ op: "choose", token: "t", person: "g2", notice: true });
  });

  it("only looking stays open to who does not say who they are, and adding comes back", async () => {
    show(link({ gallery: { lastDay: "2027-09-12" } }));
    fireEvent.click(button("Voglio solo guardare"));
    expect(screen.queryByRole("radio")).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Aggiungi foto e video" })[0]!);
    expect(screen.getByRole("heading", { name: "Chi sei?" })).toBeTruthy();
  });

  it("change person, from the information", async () => {
    show(link({ me: me() }));
    expect(screen.queryByRole("radio")).toBeNull();
    expect(document.body.textContent).not.toContain("da un altro telefono");
    fireEvent.click(button("Informazioni e nome"));
    expect(screen.queryByLabelText("Come ti chiami?")).toBeNull();
    expect(screen.getByRole("dialog").textContent).toContain("Carichi come Anna");
    fireEvent.click(button("Cambia persona"));
    fireEvent.click(screen.getByRole("radio", { name: "Luca" }));
    fireEvent.click(button("Ho capito, continua"));
    await waitFor(() => expect(screen.getByText("Luca", { selector: "b" })).toBeTruthy());
  });

  it("with one person there is nobody to change to", () => {
    show(link({ people: [ANNA], me: me() }));
    fireEvent.click(button("Informazioni e nome"));
    expect(screen.getByRole("dialog").textContent).toContain("Carichi come Anna");
    expect(screen.queryByRole("button", { name: "Cambia persona" })).toBeNull();
  });
});
