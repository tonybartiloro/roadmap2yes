// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SendMenu, sendChoices } from "./SendMenu";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const onEmail = vi.fn();
const onChat = vi.fn();
const toAll = { left: 40, started: false, others: 0, onOpen: onEmail };
type Input = Parameters<typeof sendChoices>[0];
const input = (over: Partial<Input> = {}): Input => ({
  canWrite: true,
  counts: { sent: 12, toSend: 40, resend: 2 },
  email: { service: "on", toAll },
  queue: { onOpen: onChat },
  withAddress: 34,
  ...over,
});
const titles = (over: Partial<Input> = {}) => sendChoices(input(over)).map((c) => c.title);

const computer = (wide: boolean) =>
  vi.stubGlobal("matchMedia", () => ({ matches: wide, addEventListener() {}, removeEventListener() {} }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("what can be sent (AC4)", () => {
  const EMAIL = "Manda a tutti per email";
  const CHAT = "In chat, uno alla volta";

  it("emails on: by email with how many have an address, then in chat", () => {
    const choices = sendChoices(input());
    expect(choices.map((c) => c.title)).toEqual([EMAIL, CHAT]);
    expect(choices[0]!.text).toBe("34 invitati hanno un indirizzo");
    expect(sendChoices(input({ withAddress: 1 }))[0]!.text).toBe("1 invitato ha un indirizzo");
  });

  it("emails off or not readable, or no address: the chat alone", () => {
    expect(titles({ email: { service: "off", toAll: null } })).toEqual([CHAT]);
    expect(titles({ email: { service: "unknown", toAll: null } })).toEqual([CHAT]);
    expect(titles({ email: undefined })).toEqual([CHAT]);
    expect(titles({ withAddress: 0 })).toEqual([CHAT]);
  });

  it("a run that stopped: Riprendi with who is left", () => {
    expect(titles({ email: { service: "on", toAll: { ...toAll, started: true, left: 46 } } })[0]).toBe("Riprendi (46 rimasti)");
    expect(titles({ email: { service: "on", toAll: { ...toAll, started: true, left: 1 } } })[0]).toBe("Riprendi (1 rimasto)");
  });

  it("only to send again, nobody waiting: the email says who can be included", () => {
    const choices = sendChoices(
      input({ counts: { sent: 3, toSend: 0, resend: 2 }, email: { service: "on", toAll: { ...toAll, left: 0, others: 2 } } }),
    );
    expect(choices.map((c) => c.title)).toEqual([EMAIL, CHAT]);
    expect(choices[0]!.text).toBe("Nessuno in attesa: potete includere chi l'ha già ricevuto.");
  });

  it("nothing for who only reads, with the links expired, or with nobody to send to", () => {
    expect(titles({ canWrite: false })).toEqual([]);
    expect(titles({ queue: "expired" })).toEqual([]);
    expect(titles({ counts: { sent: 52, toSend: 0, resend: 0 }, email: { service: "on", toAll: { ...toAll, left: 0, others: 9 } } })).toEqual([]);
  });

  it("an email still waiting is something to send", () => {
    expect(titles({ counts: { sent: 52, toSend: 0, resend: 0 } })).toEqual([EMAIL, CHAT]);
  });
});

describe("Manda gli inviti", () => {
  it.each([
    ["computer", true, "menuitem"],
    ["phone", false, "button"],
  ] as const)("%s: opens the two ways, and the chosen one runs with the focus back on the button", async (_, wide, role) => {
    computer(wide);
    render(<SendMenu choices={sendChoices(input())} />);
    const button = screen.getByRole("button", { name: "Manda gli inviti" });
    await userEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole(wide ? "menu" : "dialog")).toBeTruthy();
    let focused: Element | null = null;
    onEmail.mockImplementation(() => (focused = document.activeElement));
    await userEvent.click(screen.getByRole(role, { name: "Manda a tutti per email" }));
    await waitFor(() => expect(onEmail).toHaveBeenCalledTimes(1));
    expect(focused).toBe(button);
    expect(onChat).not.toHaveBeenCalled();
  });

  it("Esc closes it and gives the focus back, and nothing is sent", async () => {
    computer(true);
    render(<SendMenu choices={sendChoices(input())} />);
    const button = screen.getByRole("button", { name: "Manda gli inviti" });
    await userEvent.click(button);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(button));
    expect(screen.queryByRole("menu")).toBeNull();
    expect(onEmail).not.toHaveBeenCalled();
  });

  it("the chat alone: one button, no menu; nothing to choose: no button", async () => {
    const { rerender } = render(<SendMenu choices={sendChoices(input({ email: undefined }))} />);
    await userEvent.click(screen.getByRole("button", { name: "Manda in chat" }));
    expect(onChat).toHaveBeenCalledTimes(1);
    rerender(<SendMenu choices={[]} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
