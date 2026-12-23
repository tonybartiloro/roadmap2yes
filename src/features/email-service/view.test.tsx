// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ServiceActionState, ServicePageSnapshot, ServiceRow } from "./types";

const SPY = "spy-secret-ZZ9-never-shown";
const mocks = vi.hoisted(() => ({ action: vi.fn(), refresh: vi.fn() }));
vi.mock("./actions", () => ({ serviceAction: mocks.action }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));

import { EmailServiceView } from "./EmailServiceView";

type App = Extract<ServicePageSnapshot, { kind: "app" }>;

const row = (extra: Partial<ServiceRow> = {}): ServiceRow => ({
  service: "gmail",
  version: 2,
  address: "sposi@example.test",
  senderName: "Jolanda e Tito",
  replyTo: null,
  guestDailyCap: null,
  secretSavedAt: "2026-12-03T10:00:00Z",
  readyToSwitchOn: false,
  failedCode: null,
  isActive: false,
  ...extra,
});

const app = (extra: Partial<App> = {}): ServicePageSnapshot => ({
  kind: "app",
  canWrite: true,
  partnerEmail: "tito@example.test",
  rows: { gmail: null, resend: null },
  active: null,
  fromAddress: null,
  problem: null,
  ...extra,
});

const view = (snapshot: ServicePageSnapshot) => render(<EmailServiceView snapshot={snapshot} />);

beforeEach(() => {
  mocks.action.mockReset();
  mocks.refresh.mockReset();
  mocks.action.mockResolvedValue({ status: "idle" } satisfies ServiceActionState);
});
afterEach(() => cleanup());

describe("what is shown instead of the form", () => {
  it("members without permission: the page says it is by invitation", () => {
    view({ kind: "no_access" });
    expect(screen.getByTestId("service-no-access").textContent).toContain(
      "Questo spazio è su invito",
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("managed from outside the app: one sentence, no controls", () => {
    view({ kind: "managed" });
    expect(screen.getByText("Le email sono gestite da chi ha installato l'app.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("database down: asks to retry, never says the emails are off", () => {
    view({ kind: "unknown" });
    expect(screen.getByText("Non riesco a leggere le impostazioni. Riprova.")).toBeTruthy();
    expect(screen.queryByText("Le email sono spente.")).toBeNull();
  });
});

describe("state in words", () => {
  it("off", () => {
    view(app());
    expect(screen.getByTestId("service-status").textContent).toBe("Le email sono spente.");
  });

  it("on: from where, and the switch-off button", () => {
    view(
      app({
        active: "gmail",
        fromAddress: "sposi@example.test",
        rows: { gmail: row({ isActive: true }), resend: null },
      }),
    );
    expect(screen.getByTestId("service-status").textContent).toBe(
      "Le email partono da Gmail, da sposi@example.test.",
    );
    expect(screen.getByRole("button", { name: "Spegni le email" })).toBeTruthy();
  });

  it("on but refused: tells what to do, as an alert", () => {
    view(
      app({
        active: "gmail",
        problem: "refused",
        rows: { gmail: row({ isActive: true }), resend: null },
      }),
    );
    const status = screen.getByTestId("service-status");
    expect(status.textContent).toBe(
      "Le email non partono più: Google rifiuta la password. Scrivine una nuova.",
    );
    expect(status.getAttribute("role")).toBe("alert");
  });

  it("secret unreadable", () => {
    view(
      app({
        active: "gmail",
        problem: "unreadable",
        rows: { gmail: row({ isActive: true }), resend: null },
      }),
    );
    expect(screen.getByTestId("service-status").textContent).toBe(
      "Non riesco più a leggere la password salvata. Scrivila di nuovo.",
    );
  });
});

describe("the secret field", () => {
  it("saved: no field, only the date, and the code is not asked", () => {
    view(app({ rows: { gmail: row(), resend: null } }));
    const saved = screen.getByTestId("secret-saved-gmail");
    expect(within(saved).getByText("Salvata il 3 dicembre")).toBeTruthy();
    expect(screen.queryByLabelText("Password per le app")).toBeNull();
    expect(screen.queryByLabelText("Il tuo codice d'accesso")).toBeNull();
  });

  it("'Scrivine una nuova' shows the field and only then the access code", async () => {
    view(app({ rows: { gmail: row(), resend: null } }));
    await userEvent.click(screen.getByRole("button", { name: "Scrivine una nuova" }));
    expect(screen.getByLabelText("Password per le app")).toBeTruthy();
    expect(screen.getByLabelText("Il tuo codice d'accesso")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Tieni quella salvata" }));
    expect(screen.queryByLabelText("Il tuo codice d'accesso")).toBeNull();
  });

  it("is masked, not offered to the browser as the login, and has no spell check", () => {
    view(app());
    const field = screen.getByLabelText("Password per le app") as HTMLInputElement;
    expect(field.getAttribute("autocomplete")).toBe("off");
    expect(field.getAttribute("data-1p-ignore")).not.toBeNull();
    expect(field.getAttribute("data-lpignore")).toBe("true");
    expect(field.className).toContain("text-security");
    expect(field.getAttribute("spellcheck")).toBe("false");
    expect(field.getAttribute("name")).toBe("secret");
  });

  it("is never prefilled: nothing of a secret is in the page, whatever the state", () => {
    const { container } = view(
      app({ active: "gmail", rows: { gmail: row({ isActive: true }), resend: null } }),
    );
    expect(container.innerHTML).not.toContain("secret_box");
    for (const input of container.querySelectorAll("input[name=secret]")) {
      expect((input as HTMLInputElement).value).toBe("");
    }
  });
});

describe("services and actions", () => {
  it("Gmail fields, then Resend fields with the reply address", async () => {
    view(app());
    for (const label of ["Indirizzo Gmail", "Password per le app", "Nome di chi scrive"]) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    const cap = () =>
      (screen.getByLabelText("Email agli invitati al giorno") as HTMLInputElement).value;
    expect(cap()).toBe("300");
    expect(screen.queryByLabelText("Indirizzo a cui rispondono")).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: "Resend, con un dominio vostro" }));
    expect(cap()).toBe("80");
    for (const label of [
      "Chiave di Resend",
      "Indirizzo sul vostro dominio",
      "Indirizzo a cui rispondono",
    ]) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
  });

  it("the guest limit: the saved one is shown, 'Salva' sends it without asking the code, a wrong one is named", async () => {
    mocks.action.mockResolvedValue({
      status: "error",
      kind: "other",
      message: "Scrivi un numero da 1 a 400.",
      field: { name: "guestCap", message: "Scrivi un numero da 1 a 400." },
    });
    view(app({ rows: { gmail: row({ guestDailyCap: 120 }), resend: null } }));
    const field = screen.getByLabelText("Email agli invitati al giorno") as HTMLInputElement;
    expect(field.value).toBe("120");
    expect(screen.getByText("Al massimo 400. Se lo lasci vuoto vale 300.")).toBeTruthy();
    await userEvent.clear(field);
    await userEvent.type(field, "450");
    expect(screen.queryByLabelText("Il tuo codice d'accesso")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(mocks.action).toHaveBeenCalled());
    const data = mocks.action.mock.calls[0]?.[1] as FormData;
    expect([data.get("intent"), data.get("guestCap")]).toEqual(["save", "450"]);
    await waitFor(() => expect(field.getAttribute("aria-invalid")).toBe("true"));
    expect(document.activeElement).toBe(field);
  });

  it("after a test: 'È arrivata, accendi Gmail' only when the test is fresh", () => {
    view(app({ rows: { gmail: row({ readyToSwitchOn: true }), resend: null } }));
    expect(screen.getByRole("button", { name: "È arrivata, accendi Gmail" })).toBeTruthy();
    cleanup();
    view(app({ rows: { gmail: row(), resend: null } }));
    expect(screen.queryByRole("button", { name: /accendi/ })).toBeNull();
  });

  it("switching to the other service asks first and says the other's data stays", async () => {
    view(
      app({
        active: "gmail",
        fromAddress: "sposi@example.test",
        rows: {
          gmail: row({ isActive: true }),
          resend: row({
            service: "resend",
            address: "ciao@example.test",
            replyTo: "r@example.test",
            readyToSwitchOn: true,
          }),
        },
      }),
    );
    await userEvent.click(screen.getByRole("radio", { name: "Resend, con un dominio vostro" }));
    await userEvent.click(screen.getByRole("button", { name: "È arrivata, accendi Resend" }));
    expect(
      await screen.findByText(
        "Da adesso le email partono da Resend. I dati di Gmail restano salvati.",
      ),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Passa a Resend" }));
    await waitFor(() => expect(mocks.action).toHaveBeenCalled());
    const data = mocks.action.mock.calls[0]?.[1] as FormData;
    expect([data.get("intent"), data.get("service"), data.get("expectedActive")]).toEqual([
      "activate",
      "resend",
      "gmail",
    ]);
  });

  it("switching off and removing the password ask first, with the design's words", async () => {
    view(
      app({
        active: "gmail",
        fromAddress: "x@example.test",
        rows: { gmail: row({ isActive: true }), resend: null },
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Spegni le email" }));
    expect(
      await screen.findByText(
        "Niente promemoria, e «Hai dimenticato il codice?» non manderà il link.",
      ),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Non ora" }));
    expect(mocks.action).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Togli la password" }));
    expect(
      await screen.findByText(
        "La cancello dall'app. Se è il servizio in uso, le email si spengono.",
      ),
    ).toBeTruthy();
  });

  it("read-only: fields are disabled and there are no action buttons", () => {
    view(app({ canWrite: false, rows: { gmail: row(), resend: null } }));
    expect(screen.getByText("Puoi leggere queste impostazioni, ma non cambiarle.")).toBeTruthy();
    expect((screen.getByLabelText("Indirizzo Gmail") as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Mandami una prova" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Salva" })).toBeNull();
  });
});

describe("a test send", () => {
  async function fillAndTest() {
    await userEvent.type(screen.getByLabelText("Indirizzo Gmail"), "sposi@example.test");
    await userEvent.type(screen.getByLabelText("Password per le app"), SPY);
    await userEvent.type(screen.getByLabelText("Il tuo codice d'accesso"), "il-mio-codice-1");
    await userEvent.click(screen.getByRole("button", { name: "Mandami una prova" }));
  }

  it("sends the typed fields with intent test, says it is working, then empties the secret and the code", async () => {
    let finish: (state: ServiceActionState) => void = () => undefined;
    mocks.action.mockImplementation(
      () => new Promise<ServiceActionState>((resolve) => (finish = resolve)),
    );
    const { container } = view(app());
    await fillAndTest();
    const data = mocks.action.mock.calls[0]?.[1] as FormData;
    expect([
      data.get("intent"),
      data.get("address"),
      data.get("secret"),
      data.get("currentCode"),
    ]).toEqual(["test", "sposi@example.test", SPY, "il-mio-codice-1"]);
    expect((await screen.findByRole("status")).textContent).toBe("Mando la prova…");
    expect(
      (screen.getByRole("button", { name: "Mandami una prova" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    finish({
      status: "error",
      kind: "test_failed",
      message: "Google non accetta questa password: ricontrolla le 16 lettere.",
    });
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "Google non accetta questa password: ricontrolla le 16 lettere. Resta tutto com'era.",
    );
    expect((screen.getByLabelText("Password per le app") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Il tuo codice d'accesso") as HTMLInputElement).value).toBe("");
    expect(container.innerHTML).not.toContain(SPY);
    // the address typed stays, to correct the password only
    expect((screen.getByLabelText("Indirizzo Gmail") as HTMLInputElement).value).toBe(
      "sposi@example.test",
    );
  });

  it("a good test: says where it went, politely (status), secret and code emptied", async () => {
    mocks.action.mockResolvedValue({
      status: "ok",
      kind: "tested",
      message:
        "Prova mandata a tito@example.test. Se è arrivata, accendi; guarda anche nello spam.",
    });
    const { container } = view(app());
    await fillAndTest();
    const ok = await screen.findByTestId("service-ok");
    expect(ok.getAttribute("role")).toBe("status");
    expect(ok.textContent).toContain("tito@example.test");
    expect((screen.getByLabelText("Password per le app") as HTMLInputElement).value).toBe("");
    expect(container.innerHTML).not.toContain(SPY);
  });

  it("a wrong access code is shown next to its field and takes the focus", async () => {
    mocks.action.mockResolvedValue({
      status: "error",
      kind: "other",
      message: "Il codice attuale non è corretto.",
      field: { name: "code", message: "Il codice attuale non è corretto." },
    });
    view(app());
    await fillAndTest();
    const code = screen.getByLabelText("Il tuo codice d'accesso");
    await waitFor(() => expect(code.getAttribute("aria-invalid")).toBe("true"));
    expect(document.activeElement).toBe(code);
    expect(code.getAttribute("aria-describedby")).toContain("gmail-code-error");
    expect(screen.getByText("Il codice attuale non è corretto.").id).toBe("gmail-code-error");
  });

  it("a conflict between two partners opens a notice and then reloads the new settings", async () => {
    mocks.action.mockResolvedValue({ status: "error", kind: "conflict", message: "x" });
    view(app());
    await fillAndTest();
    expect(await screen.findByText("Il tuo partner ha cambiato il servizio email")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Vedi le nuove" }));
    expect(mocks.refresh).toHaveBeenCalled();
  });
});

describe("review round 1", () => {
  it("the access code appears when an address changes, with the new hint, and not before", async () => {
    view(app({ rows: { gmail: row(), resend: null } }));
    expect(screen.queryByLabelText("Il tuo codice d'accesso")).toBeNull();
    await userEvent.type(screen.getByLabelText("Indirizzo Gmail"), "x");
    expect(screen.getByLabelText("Il tuo codice d'accesso")).toBeTruthy();
    expect(screen.getByText("Serve per cambiare password, chiave o indirizzi.")).toBeTruthy();
  });

  it("the reply address of Resend asks for the code too", async () => {
    const resend = row({
      service: "resend",
      address: "ciao@example.test",
      replyTo: "r@example.test",
    });
    view(app({ rows: { gmail: null, resend }, active: null }));
    await userEvent.click(screen.getByRole("radio", { name: "Resend, con un dominio vostro" }));
    expect(screen.queryByLabelText("Il tuo codice d'accesso")).toBeNull();
    await userEvent.type(screen.getByLabelText("Indirizzo a cui rispondono"), "x");
    expect(screen.getByLabelText("Il tuo codice d'accesso")).toBeTruthy();
  });

  it("one primary button: after a good test it is 'accendi' and the test button is secondary", () => {
    view(app({ rows: { gmail: row({ readyToSwitchOn: true }), resend: null } }));
    const test = screen.getByRole("button", { name: "Mandami una prova" });
    const on = screen.getByRole("button", { name: "È arrivata, accendi Gmail" });
    expect(test.className).toContain("border-input");
    expect(on.className).toContain("bg-primary");
    cleanup();
    view(app());
    expect(screen.getByRole("button", { name: "Mandami una prova" }).className).toContain(
      "bg-primary",
    );
  });

  it("the answer is above the buttons, under the status line", async () => {
    mocks.action.mockResolvedValue({
      status: "error",
      kind: "test_failed",
      message: "Non riesco a collegarmi. Riprova.",
    });
    view(app());
    await userEvent.type(screen.getByLabelText("Indirizzo Gmail"), "sposi@example.test");
    await userEvent.type(screen.getByLabelText("Password per le app"), "abcdabcdabcdabcd");
    await userEvent.type(screen.getByLabelText("Il tuo codice d'accesso"), "il-mio-codice-1");
    await userEvent.click(screen.getByRole("button", { name: "Mandami una prova" }));
    const alert = await screen.findByTestId("service-error");
    const button = screen.getByRole("button", { name: "Mandami una prova" });
    expect(alert.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      screen.getByTestId("service-status").compareDocumentPosition(alert) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("after switching on there is one announcement: the status line, no second green alert", async () => {
    mocks.action.mockResolvedValue({
      status: "ok",
      kind: "on",
      message: "Le email partono da Gmail, da sposi@example.test.",
    });
    view(app({ rows: { gmail: row({ readyToSwitchOn: true }), resend: null } }));
    await userEvent.click(screen.getByRole("button", { name: "È arrivata, accendi Gmail" }));
    await waitFor(() => expect(mocks.action).toHaveBeenCalled());
    expect(screen.queryByTestId("service-ok")).toBeNull();
    expect(screen.getByTestId("service-status").getAttribute("aria-live")).toBe("polite");
  });

  it("a refused Resend domain says the domain, a refused key says the key", () => {
    const base = row({
      service: "resend",
      isActive: true,
      address: "ciao@example.test",
      replyTo: "r@example.test",
    });
    view(
      app({
        active: "resend",
        problem: "refused",
        rows: { gmail: null, resend: { ...base, failedCode: "resend_http_403" } },
      }),
    );
    expect(screen.getByTestId("service-status").textContent).toContain(
      "il dominio non è verificato in Resend",
    );
    cleanup();
    view(
      app({
        active: "resend",
        problem: "refused",
        rows: { gmail: null, resend: { ...base, failedCode: "resend_http_401" } },
      }),
    );
    expect(screen.getByTestId("service-status").textContent).toContain("Resend rifiuta la chiave");
  });
});
