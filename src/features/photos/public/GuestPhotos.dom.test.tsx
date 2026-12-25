// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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
    expect(document.body.textContent).toContain("Ti restano 200 MB");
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
});
