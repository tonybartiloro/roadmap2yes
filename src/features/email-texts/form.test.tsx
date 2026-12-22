// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ saveEmailTextAction: vi.fn() }));
vi.mock("./actions", () => actions);

// T10's component: only its props matter here.
const preview = vi.hoisted(() => ({
  props: null as null | {
    kind: string;
    getDraft?: () => Record<string, string | null>;
    onResult?: (r: unknown) => void;
    onGoToFields?: () => void;
  },
}));
vi.mock("./EmailPreview", () => ({
  EmailPreview: (props: NonNullable<typeof preview.props>) => {
    preview.props = props;
    return <p>anteprima finta</p>;
  },
}));

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal("matchMedia", (query: string) => ({
  matches: false,
  media: query,
  addEventListener() {},
  removeEventListener() {},
  addListener() {},
  removeListener() {},
  dispatchEvent: () => false,
  onchange: null,
}));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
HTMLElement.prototype.scrollIntoView = () => {};
HTMLElement.prototype.setPointerCapture = () => {};

import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";
import { DEFAULT_TEXTS } from "@/domain/email-texts";
import { UNDO_TOAST_MS } from "@/features/timeline/copy";
import { EmailTextForm } from "./EmailTextForm";
import type { EmailTextItem } from "./types";
import { waitForToastTimers } from "../../../tests/support/toasts";

waitForToastTimers();

const focused = () => document.activeElement;
const field = (name: string) =>
  screen.getByRole("textbox", { name }) as HTMLInputElement | HTMLTextAreaElement;
const set = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });

const SAVED_TEXTS = {
  subject: "Vieni con noi",
  greeting: "Ciao {nome}, ecco",
  body: "Un testo scritto da {partner}.",
};

function item(over: Partial<EmailTextItem> = {}): EmailTextItem {
  return {
    kind: "invite",
    version: 3,
    texts: DEFAULT_TEXTS.invite,
    modified: false,
    updatedBy: null,
    updatedAt: null,
    ...over,
  };
}

function setup(props: Partial<React.ComponentProps<typeof EmailTextForm>> = {}) {
  const user = userEvent.setup();
  render(
    <>
      <Toaster />
      <EmailTextForm
        kind="invite"
        item={item()}
        ready
        partnerJoined={false}
        partnerName="Luca"
        emailEnabled
        {...props}
      />
    </>,
  );
  return user;
}

const saved = (version: number | null, texts: Record<string, string | null>, written = true) => ({
  ok: true as const,
  data: { version, written, texts },
});

beforeEach(() => {
  actions.saveEmailTextAction.mockReset();
  preview.props = null;
});
afterEach(() => {
  act(() => toast.dismiss());
  cleanup();
  vi.useRealTimers();
});

describe("fields", () => {
  it("are prefilled with the text in use, have no maxLength and count Unicode characters", () => {
    setup({ item: item({ texts: SAVED_TEXTS, modified: true }) });
    expect(field("Oggetto").value).toBe("Vieni con noi");
    expect(field("Testo").value).toBe("Un testo scritto da {partner}.");
    expect(field("Oggetto").hasAttribute("maxLength")).toBe(false);
    expect(field("Testo").hasAttribute("maxLength")).toBe(false);
    set("Saluto", "😀😀");
    expect(screen.getByText("2/80")).toBeTruthy();
  });

  it("shows the fixed parts as plain text, not as disabled fields", () => {
    setup();
    expect(screen.getByText("Lo aggiunge l'app, non si cambia")).toBeTruthy();
    expect(screen.getByText(/Pulsante «Entra nello spazio»/)).toBeTruthy();
    expect(screen.getAllByRole("textbox")).toHaveLength(3);
  });

  it("the reminder has a fixed subject line and no subject field", () => {
    setup({ kind: "reminder", item: item({ kind: "reminder", texts: DEFAULT_TEXTS.reminder }) });
    expect(screen.getByText(/Oggetto: lo scrive l'app/)).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Oggetto" })).toBeNull();
  });

  it("an emptied field says the default will be used, and the default comes back after saving", async () => {
    actions.saveEmailTextAction.mockResolvedValue(saved(4, { ...DEFAULT_TEXTS.invite }));
    const user = setup({ item: item({ texts: SAVED_TEXTS, modified: true }) });
    set("Saluto", "  ");
    expect(screen.getByText("Vuoto: userò il testo predefinito.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(field("Saluto").value).toBe(DEFAULT_TEXTS.invite.greeting));
    expect(actions.saveEmailTextAction).toHaveBeenCalledWith({
      kind: "invite",
      version: 3,
      subject: "Vieni con noi",
      greeting: "  ",
      body: SAVED_TEXTS.body,
    });
  });

  it("past the limit the counter says by how much, without cutting the text", () => {
    setup();
    set("Oggetto", "a".repeat(103));
    expect(field("Oggetto").value).toHaveLength(103);
    expect(screen.getByText(/103\/100 · 3 caratteri di troppo/)).toBeTruthy();
  });
});

describe("placeholders", () => {
  it("insert at the cursor and keep the focus in the field", async () => {
    const user = setup();
    set("Saluto", "Ciao ,");
    const greeting = field("Saluto");
    act(() => {
      greeting.focus();
      greeting.setSelectionRange(5, 5);
    });
    await user.click(screen.getByRole("button", { name: "Inserisci {nome} in Saluto" }));
    expect(greeting.value).toBe("Ciao {nome},");
    expect(focused()).toBe(greeting);
    expect(greeting.selectionStart).toBe(11);
  });

  it("go at the end when the field never had the focus; only the allowed ones are offered", async () => {
    const user = setup({
      kind: "reminder",
      item: item({ kind: "reminder", texts: DEFAULT_TEXTS.reminder }),
    });
    await user.click(screen.getByRole("button", { name: "Inserisci {nome} in Testo" }));
    expect(field("Testo").value.endsWith("{nome}")).toBe(true);
    expect(screen.queryByRole("button", { name: /\{partner\}/ })).toBeNull();
  });
});

describe("errors", () => {
  it("are tied to the field, the first one gets the focus, the text stays and nothing is sent", async () => {
    const user = setup();
    set("Saluto", "Guarda www.example.test");
    set("Testo", "Ciao {sconosciuto}");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    expect(actions.saveEmailTextAction).not.toHaveBeenCalled();
    const greeting = field("Saluto");
    expect(greeting.getAttribute("aria-invalid")).toBe("true");
    expect(focused()).toBe(greeting);
    const message = /Qui non si possono scrivere indirizzi web/;
    const described = greeting
      .getAttribute("aria-describedby")!
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent);
    expect(described.some((text) => message.test(text ?? ""))).toBe(true);
    expect(
      screen.getByText(
        /«\{sconosciuto\}» non si può usare in questa email\. Puoi usare: \{nome\}, \{partner\}\./,
      ),
    ).toBeTruthy();
    expect(
      screen.getByText("Controlla 2 campi: non ho salvato niente.").closest("[role=alert]"),
    ).toBeTruthy();
    expect(greeting.value).toBe("Guarda www.example.test");
  });

  it("shows the too long and control character messages, and clears a field's error when it is edited", async () => {
    const user = setup();
    set("Oggetto", "a".repeat(101));
    set("Saluto", "ab\u0001c");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    expect(screen.getByText("1 carattere di troppo: il massimo è 100.")).toBeTruthy();
    expect(screen.getByText(/C'è un carattere che non si può usare/)).toBeTruthy();
    set("Oggetto", "ok");
    expect(field("Oggetto").getAttribute("aria-invalid")).toBeNull();
  });

  it("the error sits right under the field and the excess is not said twice", async () => {
    const user = setup();
    set("Oggetto", "a".repeat(103));
    expect(screen.getByText(/103\/100 · 3 caratteri di troppo/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Salva" }));
    const message = screen.getByText("3 caratteri di troppo: il massimo è 100.");
    expect(field("Oggetto").nextElementSibling).toBe(message);
    expect(screen.getByText("103/100").textContent).not.toContain("troppo");
  });

  it("a rejected save from the server keeps the draft and shows its errors", async () => {
    actions.saveEmailTextAction.mockResolvedValue({
      ok: false,
      code: "invalid",
      message: "x",
      invalid: [{ field: "body", reason: "multi_line" }],
    });
    const user = setup();
    set("Testo", "nuovo");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    await screen.findByText("Qui va una riga sola: togli gli a capo.");
    expect(field("Testo").value).toBe("nuovo");
    expect(focused()).toBe(field("Testo"));
  });

  it("a lost session or a dead network keeps the draft", async () => {
    actions.saveEmailTextAction.mockRejectedValueOnce(
      new Error("An unexpected response was received from the server."),
    );
    const user = setup();
    set("Saluto", "Ciao a tutti");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    const alert = await screen.findByText(/La sessione è scaduta/);
    expect(within(alert.parentElement!).getByRole("link").getAttribute("target")).toBe("_blank");
    expect(field("Saluto").value).toBe("Ciao a tutti");

    actions.saveEmailTextAction.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await user.click(screen.getByRole("button", { name: "Salva" }));
    await screen.findByText(/Non riesco a raggiungere il servizio/);
    expect(field("Saluto").value).toBe("Ciao a tutti");
  });
});

describe("text typed before hydration", () => {
  it("is adopted as the draft: unsaved change, preview and Salva see it", async () => {
    const { renderToString } = await import("react-dom/server");
    const { hydrateRoot } = await import("react-dom/client");
    const form = (
      <EmailTextForm
        kind="invite"
        item={item()}
        ready
        partnerJoined={false}
        partnerName="Luca"
        emailEnabled
      />
    );
    const container = document.createElement("div");
    document.body.appendChild(container);
    container.innerHTML = renderToString(form);
    // The person types while the scripts are still loading: only the DOM knows.
    const typed = container.querySelector<HTMLInputElement>("input[type=text]")!;
    typed.value = "Scritto prima";
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    let root!: ReturnType<typeof hydrateRoot>;
    await act(async () => {
      root = hydrateRoot(container, form);
    });
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
    expect(within(container).getByText("Modifiche non salvate")).toBeTruthy();
    expect(within(container).getByText("13/100")).toBeTruthy();
    await userEvent.setup().click(within(container).getByRole("tab", { name: "Anteprima" }));
    expect(preview.props?.getDraft?.()?.["subject"]).toBe("Scritto prima");
    await userEvent.setup().click(within(container).getByRole("tab", { name: "Testo" }));
    expect(
      (within(container).getByRole("textbox", { name: "Oggetto" }) as HTMLInputElement).value,
    ).toBe("Scritto prima");
    act(() => root.unmount());
    container.remove();
  });
});

describe("while a call is running (R3-1)", () => {
  it("text typed after Salva is kept as an unsaved change, not replaced by the answer", async () => {
    let answer: (value: unknown) => void = () => {};
    actions.saveEmailTextAction.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const user = setup();
    set("Saluto", "Prima");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    set("Saluto", "Prima e dopo");
    await act(async () => answer(saved(4, { ...DEFAULT_TEXTS.invite, greeting: "Prima" })));
    await screen.findByText("Testo salvato.");
    expect(field("Saluto").value).toBe("Prima e dopo");
    expect(screen.getByText("Modifiche non salvate")).toBeTruthy();
  });
});

describe("saving", () => {
  it("shows the unsaved-changes line, saves with the version and says so", async () => {
    actions.saveEmailTextAction.mockResolvedValue(
      saved(4, { ...DEFAULT_TEXTS.invite, subject: "Nuovo" }),
    );
    const user = setup();
    expect(screen.queryByText("Modifiche non salvate")).toBeNull();
    set("Oggetto", "Nuovo");
    expect(screen.getByText("Modifiche non salvate")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Salva" }));
    await screen.findByText("Testo salvato.");
    expect(screen.queryByText("Modifiche non salvate")).toBeNull();
  });

  it("with nothing changed it sends nothing", async () => {
    const user = setup();
    await user.click(screen.getByRole("button", { name: "Salva" }));
    expect(await screen.findByText("Non c'è nulla da salvare.")).toBeTruthy();
    expect(actions.saveEmailTextAction).not.toHaveBeenCalled();
  });

  it("keeps the draft when the tab changes, and hands the preview the draft", async () => {
    const user = setup();
    set("Saluto", "Bozza");
    await user.click(screen.getByRole("tab", { name: "Anteprima" }));
    expect(screen.getByText("anteprima finta")).toBeTruthy();
    expect(preview.props?.getDraft?.()?.["greeting"]).toBe("Bozza");
    await user.click(screen.getByRole("tab", { name: "Testo" }));
    expect(field("Saluto").value).toBe("Bozza");
  });

  it("an invalid field reported by the preview shows under the field, and Vai ai campi focuses it", async () => {
    const user = setup();
    await user.click(screen.getByRole("tab", { name: "Anteprima" }));
    act(() =>
      preview.props?.onResult?.({
        ok: true,
        subject: "s",
        html: "",
        invalid: [{ field: "body", reason: "web_address" }],
      }),
    );
    act(() => preview.props?.onGoToFields?.());
    await waitFor(() => expect(focused()).toBe(field("Testo")));
    expect(field("Testo").getAttribute("aria-invalid")).toBe("true");
    expect(screen.queryByText(/non ho salvato niente/)).toBeNull();
  });
});

describe("old schema and invite notice", () => {
  it("Salva is aria-disabled with a visible reason, nothing is sent, no restore and no unsaved line", async () => {
    const user = setup({ ready: false, item: item({ modified: true, texts: SAVED_TEXTS }) });
    const save = screen.getByRole("button", { name: "Salva" });
    expect(save.getAttribute("aria-disabled")).toBe("true");
    expect(save.hasAttribute("disabled")).toBe(false);
    expect(screen.getByText("Il salvataggio non è ancora disponibile.")).toBeTruthy();
    set("Oggetto", "x");
    await user.click(save);
    expect(actions.saveEmailTextAction).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Torna al testo predefinito" })).toBeNull();
    expect(screen.queryByText("Modifiche non salvate")).toBeNull();
  });

  it("warns that the invite is no longer sent only once the partner joined", () => {
    setup({ partnerJoined: true });
    expect(
      screen.getByText(
        "Luca è già entrato: questa email non partirà più. Puoi cambiare il testo lo stesso.",
      ),
    ).toBeTruthy();
    cleanup();
    setup({ partnerJoined: false });
    expect(screen.queryByText(/già entrato/)).toBeNull();
  });

  it("with email off a short notice is shown and the form still works", () => {
    setup({ emailEnabled: false });
    expect(screen.getByText(/Le email sono spente/)).toBeTruthy();
    expect(field("Oggetto")).toBeTruthy();
  });
});

describe("restore and Undo", () => {
  it("is absent when the saved texts are the defaults, even with a different draft", () => {
    setup();
    set("Oggetto", "diverso");
    expect(screen.queryByRole("button", { name: "Torna al testo predefinito" })).toBeNull();
  });

  it("explains first, restores, and Undo puts back the saved texts (not the draft) and stays at least 8 s", async () => {
    actions.saveEmailTextAction
      .mockResolvedValueOnce(saved(4, { ...DEFAULT_TEXTS.invite }))
      .mockResolvedValueOnce(saved(5, SAVED_TEXTS));
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
    });
    // With a fake clock `findBy*` would hang: let the pending promises and timers run by hand.
    const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));
    setup({ item: item({ texts: SAVED_TEXTS, modified: true }) });
    const restore = screen.getByRole("button", { name: "Torna al testo predefinito" });
    expect(
      screen.getByText(
        /anche quello che hai scritto e non salvato\. Hai 10 secondi per annullare\./,
      ),
    ).toBeTruthy();
    set("Saluto", "bozza mai salvata");
    // (user-event waits on a real timer through Testing Library: fireEvent is enough here)
    fireEvent.click(restore);
    await settle();
    expect(screen.getByText("Testo predefinito ripristinato.")).toBeTruthy();
    expect(actions.saveEmailTextAction).toHaveBeenLastCalledWith({
      kind: "invite",
      version: 3,
      subject: "",
      greeting: "",
      body: "",
    });
    expect(field("Saluto").value).toBe(DEFAULT_TEXTS.invite.greeting);
    expect(screen.queryByRole("button", { name: "Torna al testo predefinito" })).toBeNull();

    // Real toaster, fake clock: still there after 7.9 s.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(7_900);
    });
    expect(UNDO_TOAST_MS).toBeGreaterThanOrEqual(8_000);
    const undo = screen.getByRole("button", { name: "Annulla" });
    fireEvent.click(undo);
    await settle();
    expect(screen.getByText("Testi rimessi com'erano.")).toBeTruthy();
    expect(actions.saveEmailTextAction).toHaveBeenLastCalledWith({
      kind: "invite",
      version: 4,
      subject: SAVED_TEXTS.subject,
      greeting: SAVED_TEXTS.greeting,
      body: SAVED_TEXTS.body,
    });
    expect(field("Saluto").value).toBe(SAVED_TEXTS.greeting);
  });

  it("the fake clock really drives the toaster: the Undo is gone once its time is over", async () => {
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
    });
    actions.saveEmailTextAction.mockResolvedValueOnce(saved(4, { ...DEFAULT_TEXTS.invite }));
    setup({ item: item({ texts: SAVED_TEXTS, modified: true }) });
    fireEvent.click(screen.getByRole("button", { name: "Torna al testo predefinito" }));
    await act(async () => void (await vi.advanceTimersByTimeAsync(7_900)));
    expect(screen.getByRole("button", { name: "Annulla" })).toBeTruthy();
    await act(async () => void (await vi.advanceTimersByTimeAsync(UNDO_TOAST_MS)));
    expect(screen.queryByRole("button", { name: "Annulla" })).toBeNull();
  });

  it("offers no Undo when the restore wrote nothing", async () => {
    actions.saveEmailTextAction.mockResolvedValueOnce(saved(4, { ...DEFAULT_TEXTS.invite }, false));
    const user = setup({ item: item({ texts: SAVED_TEXTS, modified: true }) });
    await user.click(screen.getByRole("button", { name: "Torna al testo predefinito" }));
    await screen.findByText("Testo predefinito ripristinato.");
    expect(screen.queryByRole("button", { name: "Annulla" })).toBeNull();
  });
});

describe("failures that are not a field (R3-2, R3-3)", () => {
  it("a service error is not told as a lost session", async () => {
    actions.saveEmailTextAction.mockRejectedValueOnce(new Error("boom"));
    const user = setup();
    set("Saluto", "Ciao a tutti");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    await screen.findByText("Non sono riuscito a salvare. Riprova tra un attimo.");
    expect(screen.queryByText(/La sessione è scaduta/)).toBeNull();
  });

  const restored = () => {
    actions.saveEmailTextAction.mockResolvedValueOnce(saved(4, { ...DEFAULT_TEXTS.invite }));
  };

  it("a lost session on Undo is visible from the Anteprima tab", async () => {
    restored();
    actions.saveEmailTextAction.mockRejectedValueOnce(
      new Error("An unexpected response was received from the server."),
    );
    const user = setup({ item: item({ texts: SAVED_TEXTS, modified: true }) });
    await user.click(screen.getByRole("button", { name: "Torna al testo predefinito" }));
    await screen.findByText("Testo predefinito ripristinato.");
    await user.click(screen.getByRole("tab", { name: "Anteprima" }));
    await user.click(screen.getByRole("button", { name: "Annulla" }));
    expect(await screen.findByText(/La sessione è scaduta/)).toBeTruthy();
  });

  it("a conflict on Undo after leaving the page ends in a toast, not in silence", async () => {
    restored();
    actions.saveEmailTextAction.mockResolvedValueOnce({
      ok: false,
      code: "conflict",
      message: "c",
      conflict: { current: { ...SAVED_TEXTS, version: 9 }, changedByName: "Luca", changedAt: null },
    });
    const user = userEvent.setup();
    const form = (
      <EmailTextForm
        kind="invite"
        item={item({ texts: SAVED_TEXTS, modified: true })}
        ready
        partnerJoined={false}
        partnerName="Luca"
        emailEnabled
      />
    );
    const { rerender } = render(
      <>
        <Toaster />
        {form}
      </>,
    );
    await user.click(screen.getByRole("button", { name: "Torna al testo predefinito" }));
    await screen.findByText("Testo predefinito ripristinato.");
    const undo = screen.getByRole("button", { name: "Annulla" });
    // The form goes away (another page); the toaster stays, as in the app layout.
    rerender(<Toaster />);
    await user.click(undo);
    expect(await screen.findByText(/Nel frattempo i testi sono stati cambiati/)).toBeTruthy();
  });
});

describe("conflict", () => {
  const theirs = { subject: "Dell'altro", greeting: "Ciao", body: "L".repeat(300), version: 9 };
  const conflict = {
    ok: false as const,
    code: "conflict" as const,
    message: "c",
    conflict: { current: theirs, changedByName: "Luca", changedAt: "2026-12-21T10:00:00Z" },
  };

  it("never overwrites: Annulla reloads the other version and keeps the draft copyable", async () => {
    actions.saveEmailTextAction.mockResolvedValueOnce(conflict);
    const user = setup();
    set("Testo", "La mia bozza");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/Luca ha modificato questo testo/)).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Vedi cosa è cambiato" }));
    expect(within(dialog).queryByRole("table")).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Annulla" }));
    await waitFor(() => expect(field("Oggetto").value).toBe("Dell'altro"));
    expect(actions.saveEmailTextAction).toHaveBeenCalledTimes(1);
    // The draft is open and its summary has the focus; a toast says the other version is loaded.
    await waitFor(() => expect(focused()?.textContent).toBe("La tua bozza (puoi copiarla)"));
    expect(document.querySelector("details")?.open).toBe(true);
    expect(
      screen.getByText("Ho caricato la versione di Luca. La tua bozza è qui sotto."),
    ).toBeTruthy();
    const copy = screen.getByLabelText("Tua bozza: Testo") as HTMLTextAreaElement;
    expect(copy.readOnly).toBe(true);
    expect(copy.value).toBe("La mia bozza");
  });

  it("after Annulla on the conflict of an Undo the texts it wanted stay copyable", async () => {
    actions.saveEmailTextAction
      .mockResolvedValueOnce(saved(4, { ...DEFAULT_TEXTS.invite }))
      .mockResolvedValueOnce(conflict);
    const user = setup({ item: item({ texts: SAVED_TEXTS, modified: true }) });
    await user.click(screen.getByRole("button", { name: "Torna al testo predefinito" }));
    await screen.findByText("Testo predefinito ripristinato.");
    await user.click(screen.getByRole("button", { name: "Annulla" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Annulla" }));
    const copy = (await screen.findByLabelText("Tua bozza: Testo")) as HTMLTextAreaElement;
    expect(copy.value).toBe(SAVED_TEXTS.body);
  });

  it("Salva comunque retries with the version the other partner left", async () => {
    actions.saveEmailTextAction
      .mockResolvedValueOnce(conflict)
      .mockResolvedValueOnce(saved(10, { ...DEFAULT_TEXTS.invite, body: "La mia bozza" }));
    const user = setup();
    set("Testo", "La mia bozza");
    await user.click(screen.getByRole("button", { name: "Salva" }));
    await user.click(await screen.findByRole("button", { name: "Salva comunque" }));
    await screen.findByText("Testo salvato.");
    expect(actions.saveEmailTextAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ version: 9 }),
    );
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
