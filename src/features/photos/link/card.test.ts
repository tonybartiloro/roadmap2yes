import { beforeEach, describe, expect, it, vi } from "vitest";

const card = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("../public-rpc", () => ({ photoCard: (...args: unknown[]) => card(...args) }));

const { photosCard } = await import("./card");
const { loadPhotosCard } = await import("./load");

const read = (state: Parameters<typeof photosCard>[1]["state"], gallery: boolean) =>
  photosCard("T", { state, opensOn: "2027-06-11", gallery });
const person = (status: "yes" | "no" | null) => ({
  id: "a",
  first_name: "Anna",
  last_name: null,
  category: "adult" as const,
  status,
  diet: [],
  diet_note: null,
  answered_at: null,
});

beforeEach(() => card.mockReset());

describe("the words of the card (design.md, Link personale)", () => {
  it("open: look and add with the gallery, only add without", () => {
    expect(read("open", true)).toEqual({
      text: "Carica e guarda le foto della giornata.",
      button: { label: "Apri foto e video", href: "/foto/T" },
      open: true,
    });
    expect(read("open", false)).toEqual({
      text: "Mandaci le foto della giornata.",
      button: { label: "Carica le foto", href: "/foto/T" },
      open: true,
    });
  });

  it("before: the day, no button", () => {
    expect(read("not_open", false)).toEqual({
      text: "Potrai caricare dall'11 giugno.",
      button: null,
      open: false,
    });
    expect(photosCard("T", { state: "not_open", opensOn: null, gallery: false })?.text).toBe(
      "Potrai caricare quando gli sposi avranno scelto la data.",
    );
  });

  it.each(["stopped", "unavailable"] as const)("%s: said, and only to look", (state) => {
    expect(read(state, false)).toEqual({
      text: "Per ora non si può caricare.",
      button: null,
      open: false,
    });
    expect(read(state, true)?.button?.label).toBe("Guarda le foto");
  });

  it("closed: only while there is something to look at", () => {
    expect(read("closed", true)?.text).toBe("La raccolta è chiusa.");
    expect(read("closed", false)).toBeNull();
  });
});

describe("loadPhotosCard", () => {
  const input = (status: "yes" | "no" | null) => ({
    token: "T",
    people: [person(status)],
    now: new Date("2027-06-12T10:00:00Z"),
  });

  it("asks nothing while nobody says yes", async () => {
    expect(await loadPhotosCard(input("no"))).toBeNull();
    expect(await loadPhotosCard(input(null))).toBeNull();
    expect(card).not.toHaveBeenCalled();
  });

  it("no answer, no card", async () => {
    card.mockResolvedValue(null);
    expect(await loadPhotosCard(input("yes"))).toBeNull();
    card.mockResolvedValue({ state: "open", opensOn: null, gallery: false });
    expect((await loadPhotosCard(input("yes")))?.button?.href).toBe("/foto/T");
  });
});
