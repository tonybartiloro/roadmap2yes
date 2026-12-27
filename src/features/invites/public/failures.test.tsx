// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sampleContent } from "@/domain/invites";
import type * as Card from "./InviteCard";
import { InviteStage, ReviewInviteButton } from "./InviteStage";

/** SEC2-3: whatever breaks, with the real player, the answers page can be used. */
const breaks = vi.hoisted(() => ({ load: false, draw: false, dispose: false, card: false }));
vi.mock("../fonts", () => ({ inviteFonts: { garamond: "serif", italiana: "serif" }, inviteFontClassName: "fonts" }));
vi.mock("../scene/stage", () => ({
  createStage: () => ({
    load: async () => {
      if (breaks.load) throw new Error("load");
      return { length: 0.05, readable: 0.05, poster: 0 };
    },
    draw: () => {
      if (breaks.draw) throw new Error("draw");
    },
    resize: () => {},
    stats: () => null,
    dispose: () => {
      if (breaks.dispose) throw new Error("dispose");
    },
  }),
}));
vi.mock("./InviteCard", async (original) => {
  const real = await original<typeof Card>();
  return {
    ...real,
    InviteCard: (props: Card.InviteCardProps) => {
      if (breaks.card) throw new Error("card");
      return real.InviteCard(props);
    },
  };
});

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
beforeEach(() => {
  Object.assign(breaks, { load: false, draw: false, dispose: false, card: false });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const show = (arrival: "invite" | "page") =>
  render(
    <InviteStage invitations={[sampleContent("wedding")]} arrival={arrival} answered={false} deadlineLine={null}>
      <main>
        <ReviewInviteButton />
        <h1>Jolanda e Tito</h1>
        <input aria-label="Risposta" />
      </main>
    </InviteStage>,
  );
const phase = () => document.querySelector<HTMLElement>("[data-invite-layer]")?.dataset["phase"];
const reviewButton = () => screen.queryByRole("button", { name: "Rivedi l'invito", hidden: true });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name, hidden: true }));
function usable() {
  expect(document.querySelector("[data-invite-layer]")).toBeNull();
  expect(document.querySelector("[inert]")).toBeNull();
  expect(document.documentElement.style.overflow).toBe("");
  expect(screen.getByRole("textbox", { name: "Risposta" })).toBeTruthy();
}

it.each([
  ["at load", { load: true }],
  ["at the first draw", { draw: true }],
  ["at the first draw, and again while it is taken away", { draw: true, dispose: true }],
])("the scene throws %s: the still card, then the page", async (_name, what) => {
  Object.assign(breaks, what);
  show("invite");
  await waitFor(() => expect(document.querySelector("[data-invite=off]")).toBeTruthy());
  click("Apri");
  expect(phase()).toBe("still");
  click("Rispondi");
  usable();
});

it.each([["load", { load: true }], ["draw", { draw: true }]])("the scene throws at Rivedi (%s): the still card, then the page", async (_name, what) => {
  Object.assign(breaks, what);
  show("page");
  click("Rivedi l'invito");
  await waitFor(() => expect(phase()).toBe("still"));
  click("Rispondi");
  usable();
  expect(document.activeElement).toBe(reviewButton());
});

it("the still card throws too: the page at once, and after a second failure no button that does nothing", () => {
  breaks.card = true;
  show("invite");
  usable();
  click("Rivedi l'invito");
  usable();
  expect(reviewButton()).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
});

it("broken once: Rivedi opens the still card, over an inert page, and gives it back", () => {
  breaks.card = true;
  show("invite");
  usable();
  breaks.card = false;
  click("Rivedi l'invito");
  expect(phase()).toBe("still");
  expect(document.querySelector("[data-invite-page]")!.hasAttribute("inert")).toBe(true);
  fireEvent.keyDown(document, { key: "Escape" });
  usable();
});

it("breaks while it is open: the page comes back", async () => {
  const { rerender } = show("page");
  click("Rivedi l'invito");
  await waitFor(() => expect(phase()).toBe("open"), { timeout: 4000 });
  breaks.card = true;
  rerender(
    <InviteStage invitations={[sampleContent("wedding")]} arrival="page" answered={false} deadlineLine={null}>
      <input aria-label="Risposta" />
    </InviteStage>,
  );
  usable();
});
