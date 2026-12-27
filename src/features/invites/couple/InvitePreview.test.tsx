// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sampleContent } from "@/domain/invites";
import { audio, useFakeAudio } from "../music/fake-audio";
import { LOAD_LIMIT_MS } from "../public/state";
import { InvitePreview } from "./InvitePreview";
import { VideoBusy } from "./video-busy";

vi.mock("../fonts", () => ({ inviteFonts: { garamond: "serif", italiana: "serif" }, inviteFontClassName: "fonts" }));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

type On = { onReady?: () => void; onFail?: () => void };
let on: On = {};
const spy = { created: 0, disposed: 0, shown: 0, played: 0, idled: 0 };
const factory = ((_host: HTMLElement, options: On) => {
  spy.created++;
  on = options;
  return {
    show: () => spy.shown++,
    idle: () => spy.idled++,
    play: () => spy.played++,
    dispose: () => spy.disposed++,
    freeze: () => {},
    stats: () => null,
  };
}) as never;

const content = sampleContent("wedding");
const view = (motion: "yes" | "no" | "reduced") =>
  render(<InvitePreview content={content} heading="Anteprima per Marta" factory={factory} readMotion={() => motion} />);

// the animation shows only after the loading has had its time and has faded
const ready = () => act(() => {
  on.onReady?.();
  vi.advanceTimersByTime(1100);
});
beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(spy, { created: 0, disposed: 0, shown: 0, played: 0, idled: 0 });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("InvitePreview", () => {
  it("with motion allowed the animation starts by itself once it is ready", () => {
    view("yes");
    expect(spy.created).toBe(1);
    expect(screen.getByText("Preparo l'anteprima…")).toBeTruthy();
    ready();
    expect(spy.played).toBe(1);
    expect(screen.queryByText("Preparo l'anteprima…")).toBeNull();
  });

  it("once the scene is drawn the still card is no longer seen, and it is back if the scene fails", () => {
    view("yes");
    const card = () => screen.getAllByText(/Con gioia vi invitiamo/)[0]!.closest(".absolute")!;
    ready();
    expect(card().className).toContain("opacity-0");
    act(() => on.onFail?.());
    expect(card().className).not.toContain("opacity-0");
  });

  it("until the first animation is ready the themed loading stands there, not the card; a change shows the card", () => {
    const { rerender } = view("yes");
    const loading = () => screen.queryByText(/invito sta arrivando/);
    const card = () => screen.getAllByText(/Con gioia vi invitiamo/)[0]!.closest(".absolute")!;
    expect(loading()).toBeTruthy();
    expect(card().className).toContain("opacity-0");
    // ready at once: the loading keeps its minimum time, then fades, and only then the animation plays
    act(() => on.onReady?.());
    act(() => void vi.advanceTimersByTime(600));
    expect([Boolean(loading()), spy.played]).toEqual([true, 0]);
    act(() => void vi.advanceTimersByTime(500));
    expect([loading(), spy.played]).toEqual([null, 1]);
    rerender(<InvitePreview content={sampleContent("party")} heading="x" factory={factory} readMotion={() => "yes"} />);
    act(() => void vi.advanceTimersByTime(300));
    expect(loading()).toBeNull();
  });

  it.each(["yes", "reduced"] as const)("the scene comes alive only once it is on screen (motion: %s)", (motion) => {
    view(motion);
    if (motion === "reduced") fireEvent.click(screen.getByRole("button", { name: /Rivedi/ }));
    else {
      act(() => on.onReady?.());
      act(() => void vi.advanceTimersByTime(600));
    }
    expect(spy.idled).toBe(0);
    ready();
    expect([spy.idled > 0, spy.played]).toEqual([true, 1]);
  });

  it("an animation that never comes: after the limit the still card, and it is shown if it comes late", () => {
    view("yes");
    const loading = () => screen.queryByText(/invito sta arrivando/);
    const card = () => screen.getAllByText(/Con gioia vi invitiamo/)[0]!.closest(".absolute")!;
    act(() => void vi.advanceTimersByTime(LOAD_LIMIT_MS - 100));
    expect(loading()).toBeTruthy();
    act(() => void vi.advanceTimersByTime(200));
    expect(loading()).toBeNull();
    expect(card().className).not.toContain("opacity-0");
    act(() => on.onReady?.());
    expect([loading(), spy.played]).toEqual([null, 1]);
  });

  it("a change while the loading is still there does not bring it back, nor play twice", () => {
    const { rerender } = view("yes");
    act(() => on.onReady?.());
    act(() => void vi.advanceTimersByTime(100));
    rerender(<InvitePreview content={sampleContent("party")} heading="x" factory={factory} readMotion={() => "yes"} />);
    act(() => void vi.advanceTimersByTime(250));
    act(() => on.onReady?.());
    act(() => void vi.advanceTimersByTime(2000));
    expect([screen.queryByText(/invito sta arrivando/), spy.shown, spy.played]).toEqual([null, 2, 1]);
  });

  it("with reduced motion no loading moves, also after Rivedi", () => {
    view("reduced");
    fireEvent.click(screen.getByRole("button", { name: /Rivedi/ }));
    expect(screen.queryByText(/invito sta arrivando/)).toBeNull();
  });

  it("with reduced motion the animation code is not asked for until Rivedi", () => {
    view("reduced");
    expect(spy.created).toBe(0);
    // the still card is real text
    expect(screen.getAllByText(/Con gioia vi invitiamo/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: /Rivedi/ }));
    expect(spy.created).toBe(1);
    ready();
    expect(spy.played).toBe(1);
  });

  it("with reduced motion a change shows the still card again and Rivedi animates once per tap", () => {
    const { rerender } = view("reduced");
    fireEvent.click(screen.getByRole("button", { name: /Rivedi/ }));
    ready();
    expect(spy.played).toBe(1);
    rerender(<InvitePreview content={sampleContent("party")} heading="x" factory={factory} readMotion={() => "reduced"} />);
    expect(spy.disposed).toBe(1);
    expect(spy.played).toBe(1);
    expect(spy.shown).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: /Rivedi/ }));
    expect(spy.created).toBe(2);
    ready();
    expect(spy.played).toBe(2);
  });

  it("Rivedi plays again from the start", () => {
    view("yes");
    ready();
    fireEvent.click(screen.getByRole("button", { name: /Rivedi/ }));
    expect(spy.played).toBe(2);
  });

  it("the music is heard only after Rivedi, with the animation, and can be stopped", async () => {
    useFakeAudio();
    render(
      <InvitePreview
        content={{ ...content, music: "canone" }}
        heading="x"
        factory={factory}
        readMotion={() => "yes"}
      />,
    );
    await act(async () => ready());
    expect([spy.played, audio.made.length]).toEqual([1, 0]);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: /Rivedi/ })));
    expect([spy.played, audio.log]).toEqual([2, ["/musica/canone.m4a"]]);
    const silencer = screen.getByRole("button", { name: "Ferma la musica" });
    silencer.focus();
    fireEvent.click(silencer);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /Rivedi/ }));
    expect(audio.made[0]!.paused).toBe(true);
    expect(screen.queryByRole("button", { name: "Ferma la musica" })).toBeNull();
  });

  it("full screen with the music on: Tab goes round its two buttons", async () => {
    useFakeAudio();
    render(<InvitePreview content={{ ...content, music: "canone" }} heading="x" factory={factory} readMotion={() => "yes"} />);
    await act(async () => ready());
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: /Rivedi/ })));
    fireEvent.click(screen.getByRole("button", { name: /A tutto schermo/ }));
    const seen = [1, 2, 3].map(() => {
      fireEvent.keyDown(document.activeElement!, { key: "Tab" });
      return document.activeElement!.getAttribute("aria-label") ?? document.activeElement!.textContent!.trim();
    });
    expect(seen).toEqual(["Ferma la musica", "Chiudi", "Ferma la musica"]);
  });

  it("choosing another track does not draw the invitation again", () => {
    vi.useFakeTimers();
    const { rerender } = view("yes");
    ready();
    rerender(
      <InvitePreview
        content={{ ...content, music: "wagner" }}
        heading="x"
        factory={factory}
        readMotion={() => "yes"}
      />,
    );
    act(() => void vi.advanceTimersByTime(500));
    expect(spy.shown).toBe(1);
  });

  it("a phone that cannot play it keeps the still card and says so", () => {
    view("yes");
    act(() => on.onFail?.());
    expect(screen.getByRole("status").textContent).toContain("L'animazione non parte su questo dispositivo");
  });

  it("another invitation is shown to the same player after a pause", () => {
    vi.useFakeTimers();
    const { rerender } = view("yes");
    ready();
    rerender(
      <InvitePreview content={sampleContent("party")} heading="x" factory={factory} readMotion={() => "yes"} />,
    );
    expect(spy.shown).toBe(1);
    act(() => void vi.advanceTimersByTime(500));
    expect(spy.shown).toBe(2);
    expect(spy.created).toBe(1);
  });

  it("while the video is being made the card stays still, and Rivedi comes back after (REV3-9)", () => {
    const at = (busy: boolean) => (
      <VideoBusy value={busy}>
        <InvitePreview content={content} heading="Com'era" factory={factory} readMotion={() => "reduced"} />
      </VideoBusy>
    );
    const rivedi = () => screen.getByRole<HTMLButtonElement>("button", { name: /Rivedi/ });
    const { rerender } = render(at(false));
    fireEvent.click(rivedi());
    rerender(at(true));
    expect([spy.created, spy.disposed]).toEqual([1, 1]);
    expect(rivedi().disabled).toBe(true);
    expect(screen.getByRole("status").textContent).toBe("L'animazione torna quando il video è pronto.");
    rerender(at(false));
    fireEvent.click(rivedi());
    expect(spy.created).toBe(2);
  });

  describe("one live drawing on the page", () => {
    const Two = ({ second, motion = "yes" }: { second: boolean; motion?: "yes" | "reduced" }) => (
      <>
        <InvitePreview content={content} heading="Prima" factory={factory} readMotion={() => "yes"} />
        {second ? <InvitePreview content={content} heading="Seconda" factory={factory} readMotion={() => motion} /> : null}
      </>
    );
    const alive = () => spy.created - spy.disposed;
    const review = (n: number) => fireEvent.click(screen.getAllByRole("button", { name: /Rivedi/ })[n]!);
    const card = (n: number) => screen.getAllByText(/Con gioia vi invitiamo/).map((e) => e.closest(".absolute")!)[n]!;

    it("starting one puts the other back to its still card, and Rivedi starts that one again", () => {
      render(<Two second motion="reduced" />);
      ready();
      expect(card(0).className).toContain("opacity-0");
      review(1);
      ready();
      expect([spy.created, alive()]).toEqual([2, 1]);
      expect(card(0).className).not.toContain("opacity-0");
      review(0);
      ready();
      expect([spy.created, alive()]).toEqual([3, 1]);
      expect(card(0).className).toContain("opacity-0");
    });

    it("one that would start by itself takes the place of another such, but not of one the person asked for", () => {
      const { rerender } = render(<Two second={false} />);
      rerender(<Two second />);
      expect([spy.created, alive()]).toEqual([2, 1]);
      rerender(<Two second={false} />);
      expect(alive()).toBe(0);
      review(0);
      rerender(<Two second />);
      expect([spy.created, alive()]).toEqual([3, 1]);
      review(1);
      expect([spy.created, alive()]).toEqual([4, 1]);
    });
  });

  it("in the panel of the tab the heading is for readers only and an empty status takes no room", () => {
    const { rerender } = render(
      <InvitePreview look="panel" content={content} heading="Anteprima per Marta" factory={factory} readMotion={() => "reduced"} />,
    );
    expect(screen.getByRole("heading", { name: "Anteprima per Marta" }).className).toBe("sr-only");
    expect(screen.getByRole("status").className).toBe("sr-only");
    rerender(<InvitePreview content={content} heading="Anteprima per Marta" factory={factory} readMotion={() => "reduced"} />);
    expect(screen.getByRole("heading", { name: "Anteprima per Marta" }).className).not.toBe("sr-only");
  });

  it("in the panel getting ready never moves the buttons: a sign on the picture, and what stays goes under them", () => {
    render(<InvitePreview look="panel" content={content} heading="Anteprima per Marta" factory={factory} readMotion={() => "yes"} />);
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("Preparo l'anteprima…");
    expect(status.className).toBe("sr-only");
    const box = screen.getByTestId("invite-preview");
    // the themed loading is the sign; no spinner on top of it
    expect([box.querySelector("[data-part=loading]") !== null, box.querySelector(".lucide-loader-circle")]).toEqual([true, null]);
    ready();
    expect(status.className).toBe("sr-only");
    expect(screen.getByTestId("invite-preview").querySelector(".lucide-loader-circle")).toBeNull();
    act(() => on.onFail?.());
    expect(status.className).toContain("order-last");
  });

  it("full screen closes with Escape and the player is given back on unmount", () => {
    const { unmount } = view("yes");
    fireEvent.click(screen.getByRole("button", { name: /A tutto schermo/ }));
    expect(screen.getByRole("dialog", { name: "Anteprima a tutto schermo" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    unmount();
    expect(spy.disposed).toBe(1);
  });
});
