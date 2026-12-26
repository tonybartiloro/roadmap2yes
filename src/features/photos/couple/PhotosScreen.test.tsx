// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Page } from "./Cards";
import type { PhotoItem } from "./data";
import { readQuery } from "./model";

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/invitati/foto" }));
const actions = vi.hoisted(() => ({
  hidePhotos: vi.fn(),
  showPhotos: vi.fn(),
  deletePhotos: vi.fn(),
  deleteTrialPhotos: vi.fn(),
  removeStep: vi.fn(),
  renameUploader: vi.fn(),
  blockUploader: vi.fn(),
  checkOriginal: vi.fn(),
}));
vi.mock("./actions", () => actions);
vi.mock("@/features/photos/settings/actions", () => ({
  changeQr: vi.fn(),
  saveSettings: vi.fn(),
  startTrial: vi.fn(),
}));
vi.mock("@/features/photos/settings/QrImage", () => ({
  QrImage: ({ label }: { label: string }) => <span role="img" aria-label={label} />,
  saveQr: vi.fn(),
}));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import { PhotosScreen } from "./PhotosScreen";

const wide = { value: true };
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal("matchMedia", (query: string) => ({
  matches: wide.value,
  media: query,
  addEventListener() {},
  removeEventListener() {},
}));

const item = (id: string, name: string, over: Partial<PhotoItem> = {}): PhotoItem => ({
  id,
  kind: "photo",
  state: "ready",
  trial: false,
  name,
  uploaderId: `u-${name}`,
  at: "2027-06-12T18:00:00Z",
  bytes: 1_000_000,
  durationMs: null,
  thumb: null,
  large: null,
  open: `/foto/dati/o/${id}`,
  download: `/foto/dati/o/${id}?dl=1`,
  unreachable: false,
  sight: "visible",
  ...over,
});

const ITEMS = [item("a", "Marta"), item("b", "Luca"), item("c", "Anna")];

const page = (over: Partial<Page> = {}): Page => ({
  kind: "ok",
  canWrite: true,
  first: false,
  connected: true,
  left: 0,
  version: 1,
  enabled: true,
  stopped: false,
  usable: true,
  opensOn: "2027-06-11",
  closesOn: "2027-07-12",
  today: "2027-06-12",
  qr: { id: "q", url: "https://example.test/foto/x" },
  counts: { photos: 3, videos: 0, trial: 0, deleting: 0, retrying: 0, people: 3, decide: 0 },
  moderation: true,
  space: { used: 3_000_000, left: 9_000_000_000 },
  people: ["Marta", "Luca", "Anna"].map((name) => ({
    id: `u-${name}`,
    name,
    typed: name,
    from: "qr" as const,
    blocked: false,
    files: 1,
    sending: 0,
  })),
  items: ITEMS,
  total: 3,
  look: { style: null, palette: null, date: "2027-06-12" },
  ...over,
});

const show = (over: Partial<Page> = {}, query = {}) =>
  render(<PhotosScreen page={page(over)} query={readQuery(query)} />);

const files = () => within(screen.getByRole("list", { name: "File ricevuti" }));

beforeEach(() => {
  wide.value = true;
  vi.clearAllMocks();
  actions.checkOriginal.mockResolvedValue({ missing: false });
});
afterEach(cleanup);

describe("the couple's photos (AC7, AC9)", () => {
  it("shows the state, the files and the first one in full", () => {
    show();
    expect(screen.getByText("Raccolta aperta")).toBeTruthy();
    expect(files().getAllByRole("button")).toHaveLength(3);
    expect(screen.getByRole("link", { name: "Scarica" }).getAttribute("href")).toBe(
      "/foto/dati/o/a?dl=1",
    );
  });

  it("says where the photos will appear when there is none", () => {
    show({
      items: [],
      total: 0,
      counts: { photos: 0, videos: 0, trial: 0, deleting: 0, retrying: 0, people: 0, decide: 0 },
    });
    expect(screen.getByRole("heading", { name: "Le foto appariranno qui." })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Seleziona" })).toBeNull();
  });

  it("filters by kind and by person through the address", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Video" }));
    expect(nav.push).toHaveBeenLastCalledWith("/invitati/foto?tipo=video", { scroll: false });
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Persona" }), "u-Luca");
    // "u-Luca" is not an id of the database: the address is written from what was chosen
    expect(nav.push).toHaveBeenLastCalledWith("/invitati/foto?persona=u-Luca", { scroll: false });
  });

  it("deletes the chosen ones after a confirmation, saying how far it is", async () => {
    actions.deletePhotos.mockResolvedValue({ ok: true, count: 2 });
    let finish!: (value: unknown) => void;
    actions.removeStep
      .mockResolvedValueOnce({ ok: true, removed: 1, left: 1 })
      .mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    show();

    await userEvent.click(screen.getByRole("button", { name: "Seleziona" }));
    await userEvent.click(files().getAllByRole("button")[0]!);
    await userEvent.click(files().getAllByRole("button")[1]!);
    expect(screen.getByRole("heading", { name: "2 file scelti" })).toBeTruthy();
    await userEvent.click(
      within(screen.getByRole("region", { name: "Selezione" })).getByRole("button", {
        name: "Elimina",
      }),
    );
    expect(actions.deletePhotos).not.toHaveBeenCalled();
    await userEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Elimina 2 file" }),
    );

    expect(actions.deletePhotos).toHaveBeenCalledWith(["a", "b"]);
    expect(await screen.findByText("Elimino dallo spazio online: 1 di 2")).toBeTruthy();
    finish({ ok: true, removed: 1, left: 0 });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Eliminati."));
    expect(actions.removeStep).toHaveBeenCalledTimes(2);
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("stops and says so when a space does not answer", async () => {
    actions.deletePhotos.mockResolvedValue({ ok: true, count: 1 });
    actions.removeStep.mockResolvedValue({ ok: true, removed: 0, left: 1 });
    show();
    await userEvent.click(screen.getByRole("button", { name: "Elimina" }));
    await userEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: /^Elimina/ }),
    );
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        "1 file da eliminare: lo spazio non risponde, ci riproviamo da soli più tardi.",
      ),
    );
    expect(actions.removeStep).toHaveBeenCalledTimes(1);
  });

  it("corrects a name and blocks a person", async () => {
    actions.renameUploader.mockResolvedValue({ ok: true });
    actions.blockUploader.mockResolvedValue({ ok: true });
    show();

    await userEvent.click(screen.getByRole("button", { name: "Correggi il nome" }));
    const field = screen.getByRole("textbox");
    await userEvent.clear(field);
    await userEvent.type(field, "Zia Marta");
    await userEvent.click(screen.getByRole("button", { name: "Salva il nome" }));
    expect(actions.renameUploader).toHaveBeenCalledWith("u-Marta", "Zia Marta");

    await userEvent.click(await screen.findByRole("button", { name: "Blocca Marta" }));
    await userEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: /Blocca/ }),
    );
    await waitFor(() => expect(actions.blockUploader).toHaveBeenCalledWith("u-Marta", true));
  });

  it("opens a file in a sheet on the phone", async () => {
    wide.value = false;
    show();
    await userEvent.click(files().getAllByRole("button")[1]!);
    expect(within(screen.getByRole("dialog")).getByRole("heading", { name: "Luca" })).toBeTruthy();
  });

  it("offers who can only read no change (AC7)", () => {
    show({ canWrite: false });
    for (const name of [
      "Seleziona",
      "Elimina",
      "Correggi il nome",
      /^Blocca/,
      "Ferma i caricamenti",
    ]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(screen.getByRole("link", { name: "Scarica" })).toBeTruthy();
  });

  it("offers 'Scarica tutto' as a full load, only to who can write (AC14)", () => {
    show();
    const link = screen.getByRole("link", { name: "Scarica tutto" });
    expect(link.getAttribute("href")).toBe("/invitati/foto/scarica");
    cleanup();
    show({ canWrite: false });
    expect(screen.queryByRole("link", { name: "Scarica tutto" })).toBeNull();
    cleanup();
    // trials are never downloaded
    show({
      counts: { photos: 0, videos: 0, trial: 3, deleting: 0, retrying: 0, people: 0, decide: 0 },
    });
    expect(screen.queryByRole("link", { name: "Scarica tutto" })).toBeNull();
  });

  it("keeps trial files apart, with the way to remove them (AC8)", () => {
    show({
      items: [item("t", "Prova", { trial: true })],
      total: 1,
      counts: { photos: 0, videos: 0, trial: 1, deleting: 0, retrying: 0, people: 0, decide: 0 },
    });
    expect(screen.getByText("1 file di prova")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Elimina le prove" })).toBeTruthy();
  });
});

describe("review round 1", () => {
  it("shows more without adding a step to Back, and stops at the most it reads (REV-6)", async () => {
    show({ total: 100 });
    await userEvent.click(screen.getByRole("button", { name: "Mostra altre" }));
    expect(nav.replace).toHaveBeenLastCalledWith("/invitati/foto?n=120", { scroll: false });
    expect(nav.push).not.toHaveBeenCalled();
    cleanup();
    show({ total: 3500 }, { n: "3000" });
    expect(screen.queryByRole("button", { name: "Mostra altre" })).toBeNull();
    expect(screen.getByText(/al massimo 3000/)).toBeTruthy();
  });

  it("asks how many of this action's files are left (REV-11)", async () => {
    actions.deletePhotos.mockResolvedValue({ ok: true, count: 1 });
    actions.removeStep.mockResolvedValue({ ok: true, removed: 1, left: 0 });
    // two old ones of a disconnected space stay for ever, and are not announced as retried
    show({
      counts: { photos: 3, videos: 0, trial: 0, deleting: 2, retrying: 0, people: 3, decide: 0 },
    });
    expect(screen.queryByText(/da eliminare/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Elimina" }));
    await userEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: /^Elimina/ }),
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Eliminato."));
    expect(actions.removeStep).toHaveBeenCalledWith(["a"]);
  });

  it("says 'Non c'è più' when the original is gone and lets the entry go (REV-7, BR17)", async () => {
    actions.checkOriginal.mockResolvedValue({ missing: true });
    actions.deletePhotos.mockResolvedValue({ ok: true, count: 1 });
    actions.removeStep.mockResolvedValue({ ok: true, removed: 1, left: 0 });
    show();
    expect(await screen.findByText("Non c'è più")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Scarica" })).toBeNull();
    expect(actions.deletePhotos).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Togli dall'elenco" }));
    await userEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Togli dall'elenco" }),
    );
    expect(actions.deletePhotos).toHaveBeenCalledWith(["a"]);
  });
});

describe("people with no file arrived (phones sending or blocked)", () => {
  const person = (name: string, over: Partial<Page["people"][number]>) => ({
    id: `u-${name}`,
    name,
    typed: name,
    from: "qr" as const,
    blocked: false,
    files: 0,
    sending: 0,
    ...over,
  });

  it("lists who holds space or is blocked, with 'Blocca' and 'Sblocca'", async () => {
    actions.blockUploader.mockResolvedValue({ ok: true });
    show({
      items: [],
      total: 0,
      counts: { photos: 0, videos: 0, trial: 0, deleting: 0, retrying: 0, people: 0, decide: 0 },
      people: [
        person("Paolo", { sending: 2 }),
        person("Rosa", { blocked: true }),
        person("Ugo", {}),
      ],
    });
    const list = within(screen.getByRole("region", { name: "Senza file arrivati" }));
    expect(list.getAllByRole("listitem")).toHaveLength(2);
    await userEvent.click(list.getByRole("button", { name: "Blocca Paolo" }));
    expect(actions.blockUploader).toHaveBeenLastCalledWith("u-Paolo", true);
    await userEvent.click(await list.findByRole("button", { name: "Sblocca Rosa" }));
    await waitFor(() => expect(actions.blockUploader).toHaveBeenLastCalledWith("u-Rosa", false));
  });

  it("offers no button to who can only read", () => {
    show({ canWrite: false, people: [person("Paolo", { sending: 1 })] });
    const list = within(screen.getByRole("region", { name: "Senza file arrivati" }));
    expect(list.queryByRole("button")).toBeNull();
  });
});

describe("to decide, hide and show (AC11, P1)", () => {
  const waiting: Partial<Page> = {
    items: [
      item("a", "Marta", { state: "reported", sight: "requested" }),
      item("b", "Luca", { state: "hidden", sight: "review", kind: "video" }),
      item("c", "Anna"),
    ],
    counts: { photos: 2, videos: 1, trial: 0, deleting: 0, retrying: 0, people: 3, decide: 2 },
  };

  it("offers 'Da decidere (n)' first, and puts a reported photo back", async () => {
    actions.showPhotos.mockResolvedValue({ ok: true, count: 1 });
    show(waiting);
    const filters = within(screen.getByRole("group", { name: "Filtri" })).getAllByRole("button");
    expect(filters[0]!.textContent).toBe("Da decidere (2)");
    await userEvent.click(filters[0]!);
    expect(nav.push).toHaveBeenLastCalledWith("/invitati/foto?tipo=da-decidere", { scroll: false });
    expect(
      screen.getByText("Qualcuno ha chiesto di toglierla. Gli ospiti non la vedono."),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Rimettila" }));
    expect(actions.showPhotos).toHaveBeenCalledWith(["a"]);
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
  });

  it("hides a visible photo without asking", async () => {
    actions.hidePhotos.mockResolvedValue({ ok: true, count: 1 });
    show();
    await userEvent.click(screen.getByRole("button", { name: "Nascondi" }));
    expect(actions.hidePhotos).toHaveBeenCalledWith(["a"]);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Nascosta agli ospiti."));
  });

  it("sends each command only the chosen files it changes", async () => {
    actions.showPhotos.mockResolvedValue({ ok: true, count: 2 });
    show(waiting);
    await userEvent.click(screen.getByRole("button", { name: "Seleziona" }));
    await userEvent.click(screen.getByRole("button", { name: "Scegli tutti" }));
    const region = within(screen.getByRole("region", { name: "Selezione" }));
    await userEvent.click(region.getByRole("button", { name: "Mostra" }));
    // "c" is already seen: showing it would make it deaf to requests
    expect(actions.showPhotos).toHaveBeenCalledWith(["a", "b"]);
  });

  it("says so when nothing is left to decide, and hides the commands on the old schema", () => {
    show({ items: [], total: 0 }, { tipo: "da-decidere" });
    expect(screen.getByText("Avete deciso tutto.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Da decidere/ })).toBeNull();
    cleanup();
    show({ moderation: false, items: [item("a", "Marta", { sight: null })] });
    expect(screen.queryByRole("button", { name: "Nascondi" })).toBeNull();
    expect(screen.getByRole("button", { name: "Elimina" })).toBeTruthy();
  });
});
