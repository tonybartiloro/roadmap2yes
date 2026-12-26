// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GalleriaRequest, GalleryFile, ListResponse } from "../../contract";
import { Gallery, type CallGalleria, type GalleryProps } from "./Gallery";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.mock("sonner", () => ({ toast: vi.fn() }));
afterEach(cleanup);

const file = (id: string, over: Partial<GalleryFile> = {}): GalleryFile => ({
  id,
  kind: "photo",
  at: "2027-06-12T19:42:00Z",
  name: "Marta",
  mine: false,
  seen: "all",
  preview: `/s/${id}.jpg`,
  large: `/m/${id}.jpg`,
  durationMs: null,
  bytes: 42_000_000,
  play: false,
  ...over,
});

const list = (files: GalleryFile[], over: Partial<Extract<ListResponse, { ok: true }>> = {}) => ({
  ok: true as const,
  files,
  next: null,
  photos: files.filter((f) => f.kind === "photo").length,
  videos: files.filter((f) => f.kind === "video").length,
  lastDay: "2027-07-12",
  ...over,
});

/** `answers` by operation; `list` may look at the request. */
function server(answers: {
  list: (request: Extract<GalleriaRequest, { op: "list" }>) => unknown;
  play?: unknown;
  report?: unknown;
}) {
  const asked: GalleriaRequest[] = [];
  const call = (async (request: GalleriaRequest) => {
    asked.push(request);
    return request.op === "list" ? answers.list(request) : answers[request.op];
  }) as CallGalleria;
  return { call, asked };
}

function show(call: CallGalleria, props: Partial<GalleryProps> = {}) {
  return render(<Gallery token="t" call={call} remove={async () => true} {...props} />);
}

const tile = (name: RegExp) => screen.findByRole("button", { name });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const key = (value: string) => fireEvent.keyDown(screen.getByRole("dialog"), { key: value });
const text = () => document.body.textContent ?? "";

describe("the gallery, state by state", () => {
  it("days, counts, names; one's own waiting file says so", async () => {
    const { call } = server({
      list: () =>
        list([
          file("a"),
          file("b", { kind: "video", durationMs: 18_000 }),
          file("c", { mine: true, seen: "review", at: "2027-06-11T10:00:00Z" }),
        ]),
    });
    show(call);
    expect(await tile(/^Foto di Marta, sabato 21:42$/)).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "La tua foto, venerdì 12:00, in attesa" }),
    ).toBeTruthy();
    expect(text()).toContain("2 foto e 1 video");
    expect(text()).toContain("Sabato 12 giugno");
    expect(text()).toContain("Venerdì 11 giugno");
    expect(text()).toContain("0:18");
    expect(text()).not.toMatch(/drive|google|backblaze/i);
  });

  it.each([
    [{}, "Ancora nessuna foto. La prima può essere tua."],
    [{ closed: true }, "Qui non è arrivata nessuna foto."],
  ])("empty %o", async (props, words) => {
    show(server({ list: () => list([]) }).call, props);
    expect(await screen.findByText(words)).toBeTruthy();
  });

  it("Le mie is asked apart, and says when there is nothing", async () => {
    const { call, asked } = server({ list: (r) => list(r.mine ? [] : [file("a")]) });
    show(call);
    await tile(/^Foto di Marta/);
    press("Le mie");
    expect(await screen.findByText("Non hai ancora caricato niente.")).toBeTruthy();
    expect(asked.at(-1)).toMatchObject({ op: "list", mine: true });
  });

  it("the month's traffic pauses it; a gallery switched off disappears", async () => {
    show(server({ list: () => ({ ok: false, reason: "paused" }) }).call);
    expect(await screen.findByText("Per ora le foto non si vedono")).toBeTruthy();
    cleanup();
    const onGone = vi.fn();
    const { container } = show(server({ list: () => ({ ok: false, reason: "off" }) }).call, {
      onGone,
    });
    await waitFor(() => expect(onGone).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });

  it("no network: said, and tried again", async () => {
    let fail = true;
    show(server({ list: () => (fail ? null : list([file("a")])) }).call);
    expect(await screen.findByText("Non riesco a caricare le altre foto.")).toBeTruthy();
    fail = false;
    press("Riprova");
    expect(await tile(/^Foto di Marta/)).toBeTruthy();
  });

  it("Mostra altre reads on from the last one", async () => {
    const cursor = { at: "2027-06-12T19:42:00Z", id: "a" };
    const { call, asked } = server({
      list: (r) =>
        r.after
          ? list([file("b", { name: "Luca" })], { photos: 2 })
          : list([file("a")], { next: cursor, photos: 2 }),
    });
    show(call);
    await tile(/^Foto di Marta/);
    press("Mostra altre");
    expect(await tile(/^Foto di Luca/)).toBeTruthy();
    expect(asked.at(-1)).toMatchObject({ after: cursor });
    expect(screen.queryByRole("button", { name: "Mostra altre" })).toBeNull();
  });
});

describe("one file", () => {
  const two = () => list([file("a"), file("b", { name: "Luca" })]);

  it("arrows and swipe move, Esc closes and the focus goes back to the square seen last", async () => {
    show(server({ list: two }).call);
    fireEvent.click(await tile(/^Foto di Marta/));
    expect(text()).toContain("1 di 2");
    expect(text()).toContain("sabato 12 giugno, 21:42");
    expect(screen.getByRole("link", { name: "Salva" }).getAttribute("href")).toBe("/m/a.jpg");
    key("ArrowRight");
    expect(text()).toContain("2 di 2");
    key("ArrowRight");
    expect(text()).toContain("2 di 2");
    const stage = screen.getByRole("button", { name: "Successiva" }).parentElement!;
    fireEvent.touchStart(stage, { touches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 220, clientY: 110 }] });
    expect(text()).toContain("1 di 2");
    key("ArrowRight");
    key("Escape");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement?.getAttribute("aria-label")).toMatch(/^Foto di Luca/);
  });

  it("the phone's Back button closes the viewer, and closing it otherwise leaves no entry behind", async () => {
    show(server({ list: two }).call);
    const inHistory = () => Boolean(window.history.state?.r2yViewer);
    fireEvent.click(await tile(/^Foto di Marta/));
    expect(inHistory()).toBe(true);
    press("Chiedi di toglierla");
    window.history.back();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(inHistory()).toBe(false);
    expect(document.activeElement?.getAttribute("aria-label")).toMatch(/^Foto di Marta/);

    // Opened again: no question left from before; Esc takes the entry away by itself.
    fireEvent.click(await tile(/^Foto di Marta/));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    const back = vi.spyOn(window.history, "back");
    key("Escape");
    await waitFor(() => expect(inHistory()).toBe(false));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(back).toHaveBeenCalledTimes(1);
    back.mockRestore();
  });

  it("asked to be removed: confirmed, the next one is shown with the focus on the viewer", async () => {
    const { call, asked } = server({ list: two, report: { ok: true, hidden: true } });
    show(call);
    fireEvent.click(await tile(/^Foto di Marta/));
    press("Chiedi di toglierla");
    expect(text()).toContain("Chiedere di toglierla?");
    expect(asked.some((r) => r.op === "report")).toBe(false);
    press("Sì, chiedi di toglierla");
    expect(await screen.findByText("Fatto: non la vede più nessuno.")).toBeTruthy();
    expect(text()).toContain("1 di 1");
    expect(text()).toContain("Luca");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("dialog")));
  });

  it("put back before, or over the limits: the couple is told and it stays", async () => {
    show(server({ list: two, report: { ok: true, hidden: false } }).call);
    fireEvent.click(await tile(/^Foto di Marta/));
    press("Chiedi di toglierla");
    press("Sì, chiedi di toglierla");
    expect(await screen.findByText("Gli sposi lo sanno e decideranno loro.")).toBeTruthy();
    expect(text()).toContain("2 di 2");
  });

  it("one's own is deleted, not reported; if it does not go it says so", async () => {
    const remove = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    show(server({ list: () => list([file("a", { mine: true, seen: "you" })]) }).call, { remove });
    fireEvent.click(await tile(/^La tua foto/));
    expect(text()).toContain("Gli altri non la vedono.");
    expect(screen.queryByRole("button", { name: "Chiedi di toglierla" })).toBeNull();
    press("Elimina");
    press("Sì, elimina la foto");
    expect(await screen.findByText("Non ci riesco adesso: riprova tra poco.")).toBeTruthy();
    press("Elimina");
    press("Sì, elimina la foto");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(remove).toHaveBeenCalledWith("a");
    expect(await screen.findByText("Ancora nessuna foto. La prima può essere tua.")).toBeTruthy();
  });

  it("a video is asked only on the tap, has no Salva, and speaks of it in the masculine", async () => {
    const { call, asked } = server({
      list: () => list([file("v", { kind: "video", play: true })]),
      play: { ok: true, how: "far", url: "/far.mp4" },
    });
    show(call);
    fireEvent.click(await tile(/^Video di Marta/));
    expect(asked.some((r) => r.op === "play")).toBe(false);
    expect(screen.queryByRole("link", { name: "Salva" })).toBeNull();
    expect(screen.getByRole("button", { name: "Chiedi di toglierlo" })).toBeTruthy();
    press("Guarda · 42\u00a0MB");
    await waitFor(() =>
      expect(document.querySelector("video")?.getAttribute("src")).toBe("/far.mp4"),
    );
    expect(document.querySelector("video")?.autoplay).toBe(false);
  });

  it.each([
    [{ play: false }, undefined],
    [{ play: true }, { ok: true, how: "none" }],
  ])("a video that cannot be watched here %o", async (over, play) => {
    const { call } = server({ list: () => list([file("v", { kind: "video", ...over })]), play });
    show(call);
    fireEvent.click(await tile(/^Video di Marta/));
    if (play) press("Guarda · 42\u00a0MB");
    expect(await screen.findByText("Questo video per ora non si può guardare qui.")).toBeTruthy();
  });

  it("a picture that does not come, or was never made", async () => {
    show(server({ list: () => list([file("a"), file("b", { preview: null, large: null })]) }).call);
    fireEvent.click((await screen.findAllByRole("button", { name: /^Foto di Marta/ }))[0]!);
    fireEvent.error(screen.getByRole("img", { name: /^Foto di Marta/ }));
    expect(screen.getByText("Per ora non si vede. Riprova domani.")).toBeTruthy();
    key("ArrowRight");
    expect(screen.getByText("Non si vede su questo dispositivo.")).toBeTruthy();
  });
});
