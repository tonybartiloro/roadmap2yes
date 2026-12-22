// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ preview: vi.fn(), send: vi.fn() }));
vi.mock("./actions", () => ({
  previewEmailTextAction: mocks.preview,
  sendTestEmailAction: mocks.send,
}));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

import { EmailPreview } from "./EmailPreview";
import { SecurityEmailView } from "./SecurityEmailView";
import { PREVIEW_COPY, SECURITY_COPY } from "./copy";
import type { PreviewResult } from "./types";

const GOOD = {
  ok: true,
  subject: "Anna, ti invito su roadmap2yes",
  html: "<html><body><p>Ciao Anna</p></body></html>",
  invalid: [],
} satisfies PreviewResult;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.preview.mockResolvedValue(GOOD);
});
afterEach(() => cleanup());

const frame = () => screen.getByTitle(/^Anteprima: /) as HTMLIFrameElement;
const status = () => screen.getByRole("status").textContent;
/** Waits for the first answer to land (inside act, so React is quiet). */
const settled = () => screen.findByTitle(/^Anteprima: /);

describe("EmailPreview", () => {
  it("loads when it opens: composed subject, sample note, sandboxed iframe with no script, link or tab stop (AC4, B11)", async () => {
    render(<EmailPreview kind="invite" />);
    expect(status()).toBe(PREVIEW_COPY.loading);
    const iframe = (await settled()) as HTMLIFrameElement;
    await waitFor(() => expect(status()).toBe(PREVIEW_COPY.updated));
    expect(screen.getByText(PREVIEW_COPY.subjectLabel).parentElement?.textContent).toContain(
      GOOD.subject,
    );
    expect(screen.getByText(PREVIEW_COPY.sampleNote)).toBeTruthy();
    expect(iframe.getAttribute("title")).toBe("Anteprima: Invito al partner");
    expect(iframe.getAttribute("sandbox")).toBe("allow-same-origin");
    expect(iframe.hasAttribute("tabindex")).toBe(false);
    expect(iframe.getAttribute("srcdoc")).toBe(GOOD.html);
    expect(iframe.getAttribute("aria-busy")).toBe("false");
  });

  it("sends the draft, or just the kind when there is none (security emails)", async () => {
    const draft = { subject: "Ciao {nome}", greeting: "Ciao", body: "Testo" };
    const { unmount } = render(<EmailPreview kind="invite" getDraft={() => draft} />);
    await settled();
    expect(mocks.preview).toHaveBeenCalledWith({ kind: "invite", draft });
    unmount();
    render(<EmailPreview kind="temp_code" />);
    await settled();
    expect(mocks.preview).toHaveBeenLastCalledWith({ kind: "temp_code" });
  });

  it("'Aggiorna anteprima' reloads with the current draft and is aria-disabled, never disabled, while it works", async () => {
    let draftBody = "uno";
    render(
      <EmailPreview
        kind="digest"
        getDraft={() => ({ subject: null, greeting: "G", body: draftBody })}
      />,
    );
    await settled();
    let release: (value: PreviewResult) => void = () => {};
    mocks.preview.mockReturnValueOnce(new Promise<PreviewResult>((resolve) => (release = resolve)));
    draftBody = "due";
    const button = screen.getByRole("button", { name: PREVIEW_COPY.refresh });
    await userEvent.click(button);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect((button as HTMLButtonElement).disabled).toBe(false);
    expect(frame().getAttribute("aria-busy")).toBe("true");
    expect(status()).toBe(PREVIEW_COPY.loading);
    await userEvent.click(button);
    expect(mocks.preview).toHaveBeenCalledTimes(2);
    expect(mocks.preview).toHaveBeenLastCalledWith({
      kind: "digest",
      draft: { subject: null, greeting: "G", body: "due" },
    });
    await act(async () => release(GOOD));
    expect(button.getAttribute("aria-disabled")).toBe("false");
    expect(status()).toBe(PREVIEW_COPY.updated);
  });

  it("an invalid field: an alert names the fields, 'Vai ai campi' goes to the form, onResult gets the answer (AC4)", async () => {
    const answer: PreviewResult = {
      ...GOOD,
      invalid: [
        { field: "subject", reason: "too_long" },
        { field: "greeting", reason: "multi_line" },
      ],
    };
    mocks.preview.mockResolvedValue(answer);
    const onResult = vi.fn();
    const onGoToFields = vi.fn();
    render(<EmailPreview kind="invite" onResult={onResult} onGoToFields={onGoToFields} />);
    expect(await screen.findByText(PREVIEW_COPY.usedDefaults("Oggetto, Saluto"))).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: PREVIEW_COPY.goToFields }));
    expect(onGoToFields).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledWith(answer);
    expect(frame()).toBeTruthy();
  });

  it("a valid answer shows no 'campi' notice and no 'Vai ai campi'", async () => {
    render(<EmailPreview kind="invite" onGoToFields={() => {}} />);
    await settled();
    expect(screen.queryByRole("button", { name: PREVIEW_COPY.goToFields })).toBeNull();
    expect(screen.queryByText(/ho usato il testo predefinito/)).toBeNull();
  });

  it("expired session: alert with an Accesso link that opens in a new tab, no iframe", async () => {
    mocks.preview.mockResolvedValue({ ok: false, reason: "session" });
    render(<EmailPreview kind="invite" />);
    const link = await screen.findByRole("link", { name: /Accesso/ });
    expect(link.getAttribute("href")).toBe("/accesso");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(link.textContent).toContain(PREVIEW_COPY.newTab);
    expect(screen.getByRole("alert").textContent).toContain("La sessione è scaduta");
    expect(screen.queryByTitle(/^Anteprima: /)).toBeNull();
  });

  it("error: message, and the last good preview stays readable with 'Anteprima precedente'", async () => {
    render(<EmailPreview kind="reminder" />);
    await settled();
    mocks.preview.mockResolvedValueOnce({ ok: false, reason: "error" });
    await userEvent.click(screen.getByRole("button", { name: PREVIEW_COPY.refresh }));
    expect(await screen.findByText(PREVIEW_COPY.error)).toBeTruthy();
    expect(screen.getByText(PREVIEW_COPY.previous)).toBeTruthy();
    expect(frame().getAttribute("srcdoc")).toBe(GOOD.html);
    expect(frame().className).not.toMatch(/opacity/);
    expect(
      screen.getByRole("button", { name: PREVIEW_COPY.refresh }).getAttribute("aria-disabled"),
    ).toBe("false");
  });

  it("a call that throws (network down) is an error, not a crash", async () => {
    mocks.preview.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<EmailPreview kind="recovery" />);
    expect(await screen.findByText(PREVIEW_COPY.error)).toBeTruthy();
  });

  it("keeps one status region mounted through every state", async () => {
    render(<EmailPreview kind="invite" />);
    expect(screen.getAllByRole("status")).toHaveLength(1);
    await settled();
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });
});

describe("SecurityEmailView", () => {
  it("temp code: reason and example, preview of the right kind, no tabs, no form fields, no 'Modifica' link", async () => {
    render(<SecurityEmailView kind="temp_code" />);
    expect(screen.getByText(SECURITY_COPY.temp_code.reason)).toBeTruthy();
    expect(screen.getByText(SECURITY_COPY.temp_code.example!)).toBeTruthy();
    await screen.findByTitle("Anteprima: Codice temporaneo");
    expect(mocks.preview).toHaveBeenCalledWith({ kind: "temp_code" });
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("link", { name: /Modifica/ })).toBeNull();
  });

  it("email changed: its own reason, no example, and the preview of that kind", async () => {
    render(<SecurityEmailView kind="email_changed" />);
    expect(screen.getByText(SECURITY_COPY.email_changed.reason)).toBeTruthy();
    await screen.findByTitle("Anteprima: Email di accesso cambiata");
  });
});

describe("Mandami una prova", () => {
  const button = () => screen.getByRole("button", { name: PREVIEW_COPY.sendTest });
  const outcome = () => screen.getByTestId("send-test-outcome").textContent;

  it("emails off: a line instead of the button", async () => {
    render(<EmailPreview kind="invite" />);
    await settled();
    expect(screen.queryByRole("button", { name: PREVIEW_COPY.sendTest })).toBeNull();
    expect(screen.getByText(PREVIEW_COPY.sendTestOff)).toBeTruthy();
  });

  it("sends the draft once, even with a double click, and says where it went", async () => {
    const draft = { subject: "Vieni?", greeting: "Ciao", body: "Testo" };
    let answer: (value: unknown) => void = () => {};
    mocks.send.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    render(<EmailPreview kind="invite" getDraft={() => draft} emailEnabled />);
    await settled();
    const user = userEvent.setup();
    await user.click(button());
    await user.click(screen.getByRole("button", { name: PREVIEW_COPY.sendingTest }));
    expect(mocks.send.mock.calls).toEqual([[{ kind: "invite", draft }]]);
    await act(async () =>
      answer({
        ok: true,
        to: "anna@example.test",
        invalid: [{ field: "subject", reason: "too_long" }],
      }),
    );
    expect(outcome()).toBe(
      `${PREVIEW_COPY.sentTest("anna@example.test")} ${PREVIEW_COPY.testUsedDefaults("Oggetto")}`,
    );
  });

  it("a failure says so and the button works again", async () => {
    mocks.send.mockResolvedValue({ ok: false, reason: "error" });
    render(<EmailPreview kind="digest" emailEnabled />);
    await settled();
    await userEvent.setup().click(button());
    await waitFor(() => expect(outcome()).toBe(PREVIEW_COPY.sendTestFailed));
    expect(button().getAttribute("aria-disabled")).toBe("false");
  });
});
