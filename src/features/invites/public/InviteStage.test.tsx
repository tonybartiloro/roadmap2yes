// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  sampleContent,
  STYLES,
  type InviteContent,
  type InvitePerson,
  type StyleId,
} from "@/domain/invites";
import { audio, useFakeAudio } from "../music/fake-audio";
import { EARLY_SCRIPT } from "./early";
import { InviteCard, InviteClosed, coupleSize, namesSize } from "./InviteCard";
import { LOADING_FADE_MS, LOAD_LIMIT_MS, MIN_LOADING_MS } from "./state";
import { InviteStage, ReviewInviteButton, useReportAnswered, type InviteStageProps } from "./InviteStage";

const player = vi.hoisted(() => ({
  created: 0,
  disposed: 0,
  shown: [] as string[],
  played: 0,
  idled: 0,
  on: {} as { onReady?: () => void; onReadable?: () => void; onFail?: () => void },
  broken: false,
}));
vi.mock("../fonts", () => ({ inviteFonts: { garamond: "serif", italiana: "serif" }, inviteFontClassName: "fonts" }));
vi.mock("./player", () => ({
  motionChoice: () => motion,
  createInvitePlayer: (_host: HTMLElement, on: typeof player.on) => {
    if (player.broken) throw new Error("broken");
    player.created++;
    player.on = on;
    return {
      show: (content: InviteContent) => player.shown.push(content.event),
      idle: () => player.idled++,
      play: () => player.played++,
      dispose: () => player.disposed++,
      freeze: () => {},
      stats: () => null,
    };
  },
}));
let motion: "yes" | "no" | "reduced" = "yes";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(player, { created: 0, disposed: 0, shown: [], played: 0, idled: 0, on: {}, broken: false });
  motion = "yes";
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const adult = (firstName: string): InvitePerson => ({ firstName, category: "adult" });
const wedding = sampleContent("wedding", { people: [adult("Anna"), adult("Luca")] });
const party = sampleContent("party", { people: [adult("Paolo")] });

/** How the page uses it: around the whole shell, with the button at the top. */
const page = (over: Partial<InviteStageProps> = {}) => (
  <InviteStage invitations={[wedding]} arrival="invite" answered={false} deadlineLine="Risposte entro il 12 maggio." {...over}>
    {over.children ?? (
      <main id="contenuto">
        <ReviewInviteButton />
        <h1>Jolanda e Tito</h1>
        <input aria-label="Risposta" />
      </main>
    )}
  </InviteStage>
);
const layer = () => document.querySelector<HTMLElement>("[data-invite-layer]");
const phase = () => layer()?.dataset["phase"];
const below = () => document.querySelector<HTMLElement>("[data-invite-page]")!;
const button = (name: string) => screen.getByRole("button", { name, hidden: true });
/** What the engine says; after "ready" the loading takes its minimum time and fades. */
const emit = (event: "onReady" | "onReadable" | "onFail") => {
  act(() => player.on[event]?.());
  if (event !== "onReady") return;
  // one step for the minimum time, one for the fade
  act(() => void vi.advanceTimersByTime(MIN_LOADING_MS));
  act(() => void vi.advanceTimersByTime(LOADING_FADE_MS));
};
const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

describe("arrival", () => {
  it("the server's HTML has names, Apri, Salta and the answers; nothing is inert", () => {
    const html = renderToString(page());
    for (const text of ["Anna", "Apri", "Salta", "Rispondi", "Risposta", "<noscript>"]) expect(html).toContain(text);
    // the layer is back in the flow with its own height: under size containment `auto` would be 0
    const layerRule = /\[data-invite-layer\]\{[^}]*\}/.exec(html)![0];
    for (const declaration of ["position:static", "height:auto", "overflow:visible", "container-type:normal"])
      expect(layerRule).toContain(`${declaration}!important`);
    expect(html).toContain('data-phase="closed"');
    expect(html).not.toContain("inert");
    expect(player.created).toBe(0);
  });
  it("is a dialog named by the phrase, with the page inert below and the focus inside", () => {
    render(page());
    const dialog = screen.getByRole("dialog", { name: wedding.phrase });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(document.activeElement).toBe(dialog);
    expect(below().hasAttribute("inert")).toBe(true);
    expect(dialog.dataset["hydrated"]).toBe("true");
    expect(player.shown).toEqual(["wedding"]);
  });
  it("as today for who has already answered: no layer, no engine, only the button", () => {
    render(page({ arrival: "page" }));
    expect(layer()).toBeNull();
    expect(below().hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(document.body);
    expect(player.created).toBe(0);
    expect(button("Rivedi l'invito")).toBeTruthy();
  });
});

describe("opening", () => {
  it("the closed scene comes alive only when the loading is gone, also for the other invitation", () => {
    const { rerender } = render(page({ invitations: [wedding, party] }));
    act(() => player.on.onReady?.());
    expect(player.idled).toBe(0);
    pass(MIN_LOADING_MS);
    expect([layer()!.dataset["wait"], player.idled]).toEqual(["leaving", 0]);
    pass(LOADING_FADE_MS);
    expect([layer()!.dataset["wait"], player.idled]).toEqual([undefined, 1]);
    // the same invitation sent again by the server, with nothing to wait for: it comes alive again at once
    rerender(page({ invitations: [{ ...wedding }, party] }));
    act(() => player.on.onReady?.());
    expect([player.shown.length, player.idled]).toEqual([2, 2]);
    fireEvent.click(screen.getByRole("link", { name: "Vedi anche l'invito al party", hidden: true }));
    act(() => player.on.onReady?.());
    expect(player.idled).toBe(2);
    emit("onReady");
    expect([player.idled, player.played]).toEqual([3, 1]);
  });
  it("Apri plays, once readable the focus goes to the text, then Rispondi leads to the title", () => {
    render(page());
    emit("onReady");
    fireEvent.click(button("Apri"));
    expect(phase()).toBe("opening");
    expect(player.played).toBe(1);
    expect(document.activeElement).toBe(layer());
    emit("onReadable");
    expect(phase()).toBe("open");
    expect((document.activeElement as HTMLElement).dataset["part"]).toBe("text");
    expect(player.disposed).toBe(0);
    const before = history.length;
    fireEvent.click(button("Rispondi"));
    expect(layer()).toBeNull();
    expect(player.disposed).toBe(1);
    expect(below().hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
    expect(history.length).toBe(before);
    expect(location.hash).toBe("");
  });
  it.each([
    ["Salta", () => fireEvent.click(screen.getByRole("link", { name: "Salta" }))],
    ["Esc", () => fireEvent.keyDown(document, { key: "Escape" })],
  ])("%s closes it, also while it plays", (_name, leave) => {
    render(page());
    emit("onReady");
    fireEvent.click(button("Apri"));
    leave();
    expect(layer()).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
    expect(document.documentElement.style.overflow).toBe("");
  });
  it("on arrival without the engine: the loading for ten seconds, then the flat envelope for good", () => {
    render(page());
    pass(LOAD_LIMIT_MS - 100);
    expect([layer()!.dataset["wait"], player.disposed]).toEqual(["loading", 0]);
    pass(200);
    expect([layer()!.dataset["wait"], layer()!.dataset["invite"], player.disposed]).toEqual([undefined, "off", 1]);
    expect(layer()!.querySelector("[data-part=loading]")).toBeNull();
    expect(document.activeElement).toBe(button("Apri"));
    fireEvent.click(button("Apri"));
    expect(phase()).toBe("still");
  });
  it("Tab goes round inside the layer", () => {
    render(page());
    const skip = screen.getByRole("link", { name: "Salta" });
    act(() => skip.focus());
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(button("Rispondi"));
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(skip);
  });
  it("context lost halfway: the still card, the focus stays on the text", () => {
    render(page());
    emit("onReady");
    fireEvent.click(button("Apri"));
    emit("onReadable");
    const text = document.activeElement;
    emit("onFail");
    expect(phase()).toBe("still");
    expect((text as HTMLElement).dataset["part"]).toBe("text");
    expect(document.activeElement).toBe(text);
  });
  it("reduced motion: still at once, the engine is never asked for", () => {
    motion = "reduced";
    render(page());
    expect(phase()).toBe("still");
    expect(player.created).toBe(0);
  });
  it("Save-Data: the engine is never asked for, Apri shows the still card", () => {
    motion = "no";
    render(page());
    expect(phase()).toBe("closed");
    fireEvent.click(button("Apri"));
    expect(phase()).toBe("still");
    expect(player.created).toBe(0);
  });
});

describe("again and the other one", () => {
  it("Rivedi l'invito plays it again by itself and gives the focus back", () => {
    render(page({ arrival: "page", answered: true }));
    fireEvent.click(button("Rivedi l'invito"));
    expect(phase()).toBe("waiting");
    expect(screen.queryByRole("button", { name: "Apri", hidden: true })).toBeNull();
    expect(screen.getByRole("link", { name: "Salta" })).toBeTruthy();
    expect(below().hasAttribute("inert")).toBe(true);
    expect(document.activeElement).toBe(layer());
    emit("onReady");
    expect(phase()).toBe("opening");
    expect(player.played).toBe(1);
    emit("onReadable");
    expect((document.activeElement as HTMLElement).dataset["part"]).toBe("text");
    fireEvent.click(button("Torna alla pagina"));
    expect(layer()).toBeNull();
    expect(document.activeElement).toBe(button("Rivedi l'invito"));
    fireEvent.click(button("Rivedi l'invito"));
    expect(player.created).toBe(2);
  });
  it("Rivedi with reduced motion, or with an engine that does not start: the still card", () => {
     render(page({ arrival: "page" }));
    fireEvent.click(button("Rivedi l'invito"));
    act(() => vi.advanceTimersByTime(5100));
    expect(phase()).toBe("still");
    expect(button("Rispondi")).toBeTruthy();
    fireEvent.click(button("Rispondi"));
    motion = "reduced";
    fireEvent.click(button("Rivedi l'invito"));
    expect(phase()).toBe("still");
    expect(player.created).toBe(1);
  });
  it("answers saved during the visit change the last button", () => {
    const Form = () => <button onClick={useReportAnswered()}>Invia</button>;
    render(page({ arrival: "page", children: <><ReviewInviteButton /><Form /></> }));
    fireEvent.click(button("Invia"));
    fireEvent.click(button("Rivedi l'invito"));
    expect(button("Torna alla pagina")).toBeTruthy();
  });
  it("mixed group: the other invitation with its own names, the focus on its title, and back", () => {
    render(page({ invitations: [wedding, party] }));
    emit("onReady");
    fireEvent.click(button("Apri"));
    emit("onReadable");
    expect(layer()!.textContent).not.toContain("Paolo");
    const link = screen.getByRole("link", { name: "Vedi anche l'invito al party", hidden: true });
    expect(link.getAttribute("href")).toBe("?invito=party");
    fireEvent.click(link);
    expect(player.shown).toEqual(["wedding", "party"]);
    expect(phase()).toBe("waiting");
    expect(document.activeElement).toBe(layer());
    expect(layer()!.textContent).not.toContain("Anna");
    emit("onReady");
    expect(phase()).toBe("opening");
    emit("onReadable");
    expect(document.activeElement!.textContent).toBe(party.phrase);
    expect(screen.getByRole("link", { name: "Vedi anche l'invito al matrimonio", hidden: true })).toBeTruthy();
  });
});

it("a broken layer leaves the page as today", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  player.broken = true;
  render(page());
  expect(layer()).toBeNull();
  expect(below().hasAttribute("inert")).toBe(false);
  expect(screen.getByLabelText("Risposta")).toBeTruthy();
});

it("the test hooks are there only when asked for", () => {
  const { unmount } = render(page());
  expect("r2yInvite" in window).toBe(false);
  unmount();
  render(page({ testHooks: true }));
  expect("r2yInvite" in window).toBe(true);
  Reflect.deleteProperty(window, "r2yInvite");
});

describe("before React", () => {
  /** The server's HTML in the page, with the small script run by hand. */
  function served(html = page()) {
    const root = document.createElement("div");
    document.body.append(root);
    root.innerHTML = renderToString(html);
    const script = [...root.querySelectorAll("script")].find((s) => s.textContent === EARLY_SCRIPT)!;
    expect(script.previousElementSibling).toBe(layer());
    new Function("me", EARLY_SCRIPT.replace("document.currentScript", "me"))(script);
    return root;
  }
  const hydrate = (root: HTMLElement) => render(page(), { container: root, hydrate: true });
  afterEach(() => document.body.replaceChildren());

  it("Salta hides the layer at once, and React does not bring it back", () => {
    const root = served();
    fireEvent.click(screen.getByRole("link", { name: "Salta" }));
    expect(layer()!.style.display).toBe("none");
    expect(document.activeElement!.tagName).toBe("H1");
    hydrate(root);
    expect(layer()).toBeNull();
    expect(player.created).toBe(0);
  });
  it("Apri is remembered: the animation starts as soon as it is ready", () => {
    const root = served();
    fireEvent.click(button("Apri"));
    hydrate(root);
    expect(phase()).toBe("waiting");
    emit("onReady");
    expect(phase()).toBe("opening");
  });
  it("if React never comes, five seconds after Apri there is the still card", () => {
    served();
    fireEvent.click(button("Apri"));
    vi.advanceTimersByTime(5000);
    expect(phase()).toBe("still");
  });
  it("the script never arriving: the loading gives way to the flat envelope with its Apri", () => {
    served();
    expect([layer()!.dataset["wait"], layer()!.hasAttribute("data-flat")]).toEqual(["loading", false]);
    vi.advanceTimersByTime(LOAD_LIMIT_MS);
    expect(layer()!.hasAttribute("data-flat")).toBe(true);
    fireEvent.click(button("Apri"));
    vi.advanceTimersByTime(5000);
    expect(phase()).toBe("still");
  });
  it("React arriving after that keeps the flat envelope and downloads nothing", () => {
    const root = served();
    vi.advanceTimersByTime(LOAD_LIMIT_MS);
    hydrate(root);
    expect([phase(), layer()!.dataset["wait"], player.created]).toEqual(["closed", undefined, 0]);
  });
  it("the other invitation, after the flat envelope of the first, has the themed loading again", () => {
    const two = () => page({ invitations: [wedding, party] });
    const root = served(two());
    vi.advanceTimersByTime(LOAD_LIMIT_MS);
    fireEvent.click(button("Apri"));
    render(two(), { container: root, hydrate: true });
    emit("onReady");
    emit("onReadable");
    fireEvent.click(screen.getByRole("link", { name: "Vedi anche l'invito al party", hidden: true }));
    expect([layer()!.dataset["wait"], layer()!.hasAttribute("data-flat")]).toEqual(["loading", false]);
  });
  it("data saving: the flat envelope at once, no loading", () => {
    Object.defineProperty(navigator, "connection", { value: { saveData: true }, configurable: true });
    served();
    expect(layer()!.hasAttribute("data-flat")).toBe(true);
    Reflect.deleteProperty(navigator, "connection");
  });
});

describe("the loading", () => {
  afterEach(() => void Reflect.deleteProperty(HTMLElement.prototype, "checkVisibility"));

  it("keeps Tab and Shift+Tab in the dialog, during the loading and the fade", () => {
    // as a browser: an element with `visibility: hidden` is "visible" unless that property is asked about
    HTMLElement.prototype.checkVisibility = function (this: HTMLElement, options?: CheckVisibilityOptions) {
      const hidden = this.dataset["act"] === "open" && this.closest("[data-wait]") !== null;
      return !(hidden && options?.visibilityProperty) && this.closest("[data-part=foot]") === null;
    };
    render(page());
    const skip = screen.getByRole("link", { name: "Salta" });
    const tab = (from: HTMLElement, shiftKey: boolean) => {
      act(() => from.focus());
      const passed = fireEvent.keyDown(document, { key: "Tab", shiftKey });
      return [passed, document.activeElement];
    };
    const trapped = () => {
      expect(tab(skip, false)).toEqual([false, skip]);
      expect(tab(skip, true)).toEqual([false, skip]);
      // from the dialog itself, backwards: not out of it
      expect(tab(layer()!, true)).toEqual([false, skip]);
    };
    trapped();
    act(() => player.on.onReady?.());
    pass(MIN_LOADING_MS);
    expect(layer()!.dataset["wait"]).toBe("leaving");
    trapped();
  });

  it("is in the server's HTML, silent drawing and line, one per style, in the palette", () => {
    for (const style of Object.keys(STYLES) as StyleId[]) {
      const content = sampleContent(STYLES[style].event, { style, palette: 2, people: [adult("Anna"), adult("Luca")] });
      const root = document.createElement("div");
      root.innerHTML = renderToString(page({ invitations: [content] }));
      const loading = root.querySelector<HTMLElement>("[data-part=loading]")!;
      expect(loading.style.getPropertyValue("--inv-ink"), style).toBe(content.colors.ink);
      expect(loading.querySelector("p")!.textContent).toBe("Il vostro invito sta arrivando");
      expect(loading.querySelector("p")!.getAttribute("aria-hidden")).toBe("true");
      for (const svg of loading.querySelectorAll("svg")) expect(svg.getAttribute("aria-hidden")).toBe("true");
      expect(loading.querySelector("svg"), style).not.toBeNull();
    }
  });
  it("says 'Il tuo invito' to one person, once, politely", () => {
    render(page({ invitations: [party] }));
    const said = screen.getByRole("status");
    expect(said.textContent).toBe("Il tuo invito sta arrivando");
    emit("onReady");
    expect(said.textContent).toBe("");
  });
  it("stays at least its minimum time, fades, and only then the envelope and Apri, with the focus", () => {
    render(page());
    act(() => player.on.onReady?.());
    expect([layer()!.dataset["wait"], layer()!.dataset["invite"]]).toEqual(["loading", "loading"]);
    pass(MIN_LOADING_MS - 50);
    expect(layer()!.dataset["wait"]).toBe("loading");
    pass(60);
    expect([layer()!.dataset["wait"], layer()!.dataset["invite"]]).toEqual(["leaving", "loading"]);
    pass(LOADING_FADE_MS);
    expect([layer()!.dataset["wait"], layer()!.dataset["invite"]]).toEqual([undefined, "ready"]);
    expect(layer()!.querySelector("[data-part=loading]")).toBeNull();
    expect(document.activeElement).toBe(button("Apri"));
    expect(button("Apri").dataset["quiet"]).toBe("");
    fireEvent.keyDown(document, { key: "Shift" });
    expect(button("Apri").dataset["quiet"]).toBeUndefined();
  });
});

describe("the card", () => {
  const text = (content: InviteContent) => {
    const { container } = render(<InviteCard content={content} />);
    return container.querySelector<HTMLElement>("[data-part=text]")!.textContent!;
  };
  it.each(Object.keys(STYLES) as StyleId[])("%s: every content once, in the order of the animation", (style) => {
    const content = sampleContent(STYLES[style].event, { style, palette: 3 });
    const read = text(content);
    const parts = ["Marta, Luca, Sofia, Leo e Nina", content.phrase, "Jolanda", "Tito", content.dayText, content.timeText!, content.placeText];
    const at = parts.map((part) => read.indexOf(part));
    expect(at).toEqual([...at].sort((a, b) => a - b));
    for (const [i, part] of parts.entries()) {
      expect(at[i], part).toBeGreaterThanOrEqual(0);
      expect(read.split(part), part).toHaveLength(2);
    }
    const { container } = render(<InviteClosed content={content} />);
    expect(container.querySelector("[data-part=names]")!.textContent).toBe(content.namesText);
    // drawings are silent and come from nowhere else
    for (const svg of document.querySelectorAll("svg")) expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(document.querySelector("img, image, video, [src]")).toBeNull();
  });
  it("without date, time and place says so; one partner only has no '&'", () => {
    const read = text(sampleContent("wedding", { date: null, time: null, place: null, partner2: null }));
    expect(read).toContain("Data da confermare");
    expect(read).toContain("Luogo da confermare");
    expect(read).not.toContain("ore ");
    expect(read).not.toContain("&");
  });
  it("names: 12 stay readable at 320 px, more get smaller, all of them are there", () => {
    const many = (count: number) => Array.from({ length: count }, (_, i) => ["Anna", "Luca", "Marta", "Paolo"][i % 4]!);
    expect(namesSize(many(2))).toBe(9);
    expect(namesSize(many(12)) * 3.2).toBeGreaterThanOrEqual(16);
    expect(namesSize(many(40))).toBeGreaterThanOrEqual(4);
    expect(coupleSize(["Jolanda", "Tito"])).toBeGreaterThan(coupleSize(["Maria Antonietta", "Tito"]));
    expect(text(sampleContent("party", { people: many(13).map(adult) }))).toContain("Paolo e Anna");
  });
  it("a couple with a letter Italiana lacks is written whole in Cormorant", () => {
    const font = (partner1: string) => {
      const { container } = render(<InviteCard content={sampleContent("party", { partner1 })} />);
      return (container.firstElementChild as HTMLElement).style.getPropertyValue("--couple-font");
    };
    expect(font("Zoë")).toContain("italiana");
    expect(font("Łukasz")).toContain("garamond");
  });
});

describe("music", () => {
  const canone: InviteContent = { ...wedding, music: "canone" };
  const viva: InviteContent = { ...party, music: "viva-gli-sposi" };
  const settle = () => act(async () => {});
  const off = () => screen.queryByRole("button", { name: "Spegni la musica", hidden: true });
  beforeEach(useFakeAudio);

  it("none chosen: no button and nothing is asked for", async () => {
    render(page());
    emit("onReady");
    fireEvent.click(button("Apri"));
    await settle();
    expect([audio.made.length, off()]).toEqual([0, null]);
  });

  it("never before the tap; it starts with the animation, and its button stays until its end", async () => {
    render(page({ invitations: [canone] }));
    expect(off()).toBeTruthy();
    await settle();
    fireEvent.click(button("Apri"));
    await settle();
    expect([phase(), audio.log]).toEqual(["waiting", []]);
    emit("onReady");
    await settle();
    expect([phase(), audio.log]).toEqual(["opening", ["/musica/canone.m4a"]]);
    emit("onReadable");
    expect(off()).toBeTruthy();
    act(() => audio.made[0]!.end());
    expect(off()).toBeNull();
  });

  it("turned off before opening it stays off, and can come back", async () => {
    render(page({ invitations: [canone] }));
    emit("onReady");
    fireEvent.click(off()!);
    fireEvent.click(button("Apri"));
    await settle();
    expect(audio.made[0]!.muted).toBe(true);
    fireEvent.click(button("Accendi la musica"));
    expect(audio.made[0]!.muted).toBe(false);
  });

  it("Salta stops it", async () => {
    render(page({ invitations: [canone] }));
    emit("onReady");
    fireEvent.click(button("Apri"));
    await settle();
    fireEvent.click(screen.getByText("Salta"));
    expect(audio.made[0]!.paused).toBe(true);
  });

  it("the other invitation has its own", async () => {
    render(page({ invitations: [canone, viva] }));
    emit("onReady");
    fireEvent.click(button("Apri"));
    await settle();
    emit("onReadable");
    fireEvent.click(screen.getByText("Vedi anche l'invito al party"));
    await settle();
    expect(audio.made[0]!.paused).toBe(true);
    emit("onReady");
    await settle();
    expect(audio.log).toEqual(["/musica/canone.m4a", "/musica/viva-gli-sposi.m4a"]);
  });

  it("a phone that wants another tap: the button says it is off, and turns it on", async () => {
    audio.refuse = "NotAllowedError";
    render(page({ invitations: [canone] }));
    emit("onReady");
    fireEvent.click(button("Apri"));
    await settle();
    audio.refuse = null;
    fireEvent.click(button("Accendi la musica"));
    await settle();
    expect(audio.log).toEqual(["/musica/canone.m4a"]);
  });

  it("refused, then the other invitation: silent as its button says, and one tap turns it on", async () => {
    audio.refuse = "NotAllowedError";
    render(page({ invitations: [canone, viva] }));
    emit("onReady");
    fireEvent.click(button("Apri"));
    await settle();
    emit("onReadable");
    audio.refuse = null;
    fireEvent.click(screen.getByText("Vedi anche l'invito al party"));
    emit("onReady");
    await settle();
    expect([audio.log, audio.made[0]!.muted]).toEqual([["/musica/viva-gli-sposi.m4a"], true]);
    fireEvent.click(button("Accendi la musica"));
    expect(audio.made[0]!.muted).toBe(false);
  });

  it("turned off, it is still off when the invitation is seen again", async () => {
    render(page({ invitations: [canone], arrival: "page" }));
    fireEvent.click(button("Rivedi l'invito"));
    fireEvent.click(off()!);
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(button("Rivedi l'invito"));
    const says = screen.queryByRole("button", { name: "Accendi la musica" }) !== null;
    expect(audio.made.at(-1)!.muted).toBe(says);
  });

  it("without the animation there is no music", async () => {
    motion = "reduced";
    render(page({ invitations: [canone] }));
    await settle();
    expect([phase(), audio.made.length, off()]).toEqual(["still", 0, null]);
  });

  it("Rivedi plays it again", async () => {
    render(page({ invitations: [canone], arrival: "page" }));
    fireEvent.click(button("Rivedi l'invito"));
    emit("onReady");
    await settle();
    expect(audio.log).toEqual(["/musica/canone.m4a"]);
  });
});
