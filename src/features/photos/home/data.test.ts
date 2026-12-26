import { describe, expect, it } from "vitest";
import { fakeDb, fileRow, type FakeData } from "@/features/photos/couple/fake-db";
import { loadHomePhotos } from "./data";

type Options = {
  service?: Record<string, unknown>;
  enabled?: boolean;
  files?: number;
  room?: number | null;
};

const world = ({
  service = {},
  enabled = true,
  files = 5,
  room = 5000,
}: Options = {}): FakeData => ({
  tables: {
    photo_settings: [{ enabled, max_total_mb: null, qr_id: null }],
    photo_services: [{ id: "s1", kind: "drive", state: "on", failed_code: null, ...service }],
    photos: Array.from({ length: files }, (_, i) =>
      fileRow(`p${i}`, {
        kind: i === 0 ? "video" : "photo",
        created_at: `2027-06-12T18:0${i}:00Z`,
      }),
    ),
  },
  rpc: {
    photo_overview: {
      window: { opens_on: "2027-06-11", closes_on: "2027-07-12" },
      services: [{ id: "s1", state: "on", bytes: 1000, room }],
    },
  },
});

const load = (data: FakeData, today = "2027-06-12") => loadHomePhotos(fakeDb(data), today);

describe("the guests' photos in the Home (BR12, BR17)", () => {
  it("shows the card from the day before to the last day, with the four latest", async () => {
    for (const today of ["2027-06-11", "2027-07-12"]) {
      const photos = await load(world(), today);
      expect(photos?.card?.count).toBe("4 foto e 1 video");
      expect(photos?.card?.thumbs).toHaveLength(4);
      expect(photos?.card?.thumbs[0]).toContain("p4");
    }
    for (const today of ["2027-06-10", "2027-07-13"]) {
      await expect(load(world(), today)).resolves.toBeNull();
    }
  });

  it("says nothing with no space, or switched off and empty", async () => {
    await expect(load(world({ service: { state: "off" } }))).resolves.toBeNull();
    await expect(load(world({ enabled: false, files: 0 }))).resolves.toBeNull();
    expect((await load(world({ enabled: false })))?.card).not.toBeNull();
  });

  it.each([
    ["D5-PIENO", "Foto: lo spazio di Google Drive è pieno"],
    ["D2-RICOLLEGA", "Foto: ricollegate Google Drive"],
    ["D5-RETE", "Foto: Google Drive non risponde"],
  ])("tells about a space that failed with %s, also before the day", async (code, title) => {
    const photos = await load(world({ service: { failed_code: code } }), "2027-05-01");
    expect(photos?.card).toBeNull();
    expect(photos?.notices).toEqual([
      expect.objectContaining({ title, href: "/altro/foto-ospiti", tone: "fault" }),
    ]);
  });

  it("shows no picture of a space that does not answer", async () => {
    const photos = await load(world({ service: { failed_code: "D5-RETE" } }));
    expect(photos?.card?.thumbs).toEqual([]);
  });

  it("tells when no room is left", async () => {
    const photos = await load(world({ room: 0 }), "2027-05-01");
    expect(photos?.notices.map((n) => n.title)).toEqual(["Lo spazio per le foto è finito"]);
  });

  it("suggests saving a copy for the thirty days before the first anniversary", async () => {
    await expect(load(world(), "2028-05-12")).resolves.toBeNull();
    const photos = await load(world(), "2028-05-13");
    expect(photos?.notices).toEqual([
      expect.objectContaining({
        id: "year",
        href: "/invitati/foto/scarica",
        detail: expect.stringContaining("Scarica tutto"),
      }),
    ]);
    expect((await load(world(), "2028-06-11"))?.notices).toHaveLength(1);
    await expect(load(world(), "2028-06-12")).resolves.toBeNull();
    await expect(load(world({ files: 0 }), "2028-05-13")).resolves.toBeNull();
  });

  it("never breaks the Home, also on a database without the photos", async () => {
    await expect(
      load({ ...world(), errors: { photo_overview: { code: "PGRST202", message: "no" } } }),
    ).resolves.toBeNull();
    await expect(
      load({ ...world(), errors: { photos: { code: "57014", message: "timeout" } } }),
    ).resolves.toBeNull();
  });

  it("says how many ask to be removed and how many wait for a yes (AC11, P1)", async () => {
    const data = world({ files: 2 });
    data.tables!.photos!.push(
      fileRow("r", { state: "reported", to_decide: true }),
      fileRow("w1", { state: "hidden", hidden_why: "review", to_decide: true }),
      fileRow("w2", { state: "hidden", hidden_why: "review", to_decide: true, kind: "video" }),
      fileRow("t", { state: "reported", to_decide: true, trial: true }),
    );
    const photos = await load(data, "2027-05-01");
    expect(photos?.notices.map((n) => [n.title, n.detail, n.href])).toEqual([
      [
        "Hanno chiesto di togliere 1\u00a0foto",
        "Decidete se rimetterla o eliminarla.",
        "/invitati/foto?tipo=da-decidere",
      ],
      [
        "2\u00a0file aspettano il vostro sì",
        "Gli ospiti le vedono solo dopo.",
        "/invitati/foto?tipo=da-decidere",
      ],
    ]);
  });

  it("keeps the card on a database without the new columns", async () => {
    const photos = await load({ ...world(), missing: ["to_decide"] });
    expect(photos?.card?.count).toBe("4 foto e 1 video");
    expect(photos?.notices).toEqual([]);
  });
});
