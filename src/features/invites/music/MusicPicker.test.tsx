// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { audio, useFakeAudio } from "./fake-audio";
import { MusicPicker } from "./MusicPicker";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
const onChange = vi.fn();
const view = (value: "canone" | null = null, disabled = false) =>
  render(
    <>
      <h2 id="m">Musica</h2>
      <MusicPicker labelledBy="m" value={value} onChange={onChange} disabled={disabled} />
    </>,
  );
const tap = (name: string) =>
  act(async () => void fireEvent.click(screen.getByRole("button", { name })));

beforeEach(() => {
  useFakeAudio();
  onChange.mockClear();
});
afterEach(cleanup);

describe("MusicPicker", () => {
  it("seven choices, Nessuna musica first and chosen until the couple picks one", () => {
    view();
    const all = screen.getAllByRole("radio");
    expect(all).toHaveLength(7);
    expect(screen.getByRole("radio", { name: "Nessuna musica" })).toBe(all[0]);
    expect(all[0]!.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: "Marcia nuziale, Wagner" }));
    expect(onChange).toHaveBeenCalledWith("wagner");
    cleanup();
    view("canone");
    fireEvent.click(screen.getByRole("radio", { name: "Nessuna musica" }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("listening chooses nothing; one at a time, and the same button stops it", async () => {
    view();
    await tap("Ascolta Canone, Pachelbel");
    await tap("Ascolta Primo ballo, valzer lento");
    expect(audio.log).toEqual(["/musica/canone.m4a", "/musica/primo-ballo.m4a"]);
    expect(screen.getAllByRole("button", { name: /^Ferma/ })).toHaveLength(1);
    await tap("Ferma Primo ballo, valzer lento");
    expect(audio.made[0]!.paused).toBe(true);
    expect(screen.queryByRole("button", { name: /^Ferma/ })).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("at the end the button is Ascolta again, and leaving the page stops it", async () => {
    view();
    await tap("Ascolta La promessa, piano e violino");
    act(() => audio.made[0]!.end());
    expect(screen.queryByRole("button", { name: /^Ferma/ })).toBeNull();
    await tap("Ascolta La promessa, piano e violino");
    cleanup();
    expect(audio.made[0]!.paused).toBe(true);
  });

  it("read only: nothing to choose, everything to hear", async () => {
    view(null, true);
    expect(screen.getAllByRole("radio").every((r) => (r as HTMLButtonElement).disabled)).toBe(true);
    await tap("Ascolta Canone, Pachelbel");
    expect(audio.log).toHaveLength(1);
  });
});
