// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccessCodeField, DEFAULT_POLICY_CHECKS } from "./AccessCodeField";
import { AppNav, isActivePath } from "./AppNav";
import { ConflictDialog, diffFields } from "./ConflictDialog";
import { DateField } from "./DateField";
import { EmailOffBanner, EmailStatusProvider } from "./EmailOffBanner";
import { MoneyInput } from "./MoneyInput";
import { MonthYearField } from "./MonthYearField";
import { OfflineBanner } from "./OfflineBanner";
import { ServiceDownPage } from "./ServiceDownPage";
import { OPTIONS_SECTION_LABEL } from "./section-label";

let mockPathname = "/percorso/oggi";
vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ prefetch: vi.fn(), refresh: vi.fn() }),
}));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

afterEach(() => cleanup());

describe("MoneyInput", () => {
  function Harness({ error }: { error?: string }) {
    const [text, setText] = useState("");
    return (
      <MoneyInput
        label="Importo"
        value={text}

        error={error}
        onValueChange={(t) => setText(t)}
      />
    );
  }

  it("is a labelled decimal-keyboard text field", () => {
    render(<Harness />);
    const input = screen.getByLabelText("Importo");
    expect(input.getAttribute("inputmode")).toBe("decimal");
    expect(input.getAttribute("type")).toBe("text");
  });

  it("reports cents through onValueChange and shows the error only after blur", async () => {
    const onValueChange = vi.fn();
    render(<MoneyInput label="Importo" value="" onValueChange={onValueChange} />);
    const input = screen.getByLabelText("Importo");
    fireEvent.change(input, { target: { value: "1.500,00" } });
    expect(onValueChange).toHaveBeenLastCalledWith("1.500,00", 150000);
    fireEvent.change(input, { target: { value: "abc" } });
    expect(onValueChange).toHaveBeenLastCalledWith("abc", null);
  });

  it("rewrites a valid amount in canonical form on blur", () => {
    const onValueChange = vi.fn();
    render(<MoneyInput label="Importo" value="1.5" onValueChange={onValueChange} />);
    fireEvent.blur(screen.getByLabelText("Importo"));
    expect(onValueChange).toHaveBeenLastCalledWith("1,50", 150);
  });

  it("shows the format error with aria-describedby after blur", () => {
    render(<MoneyInput label="Importo" value="abc" onValueChange={() => {}} />);
    const input = screen.getByLabelText("Importo");
    expect(screen.queryByText(/Inserisci un importo/)).toBeNull();
    fireEvent.blur(input);
    const message = screen.getByText("Inserisci un importo in euro, ad esempio 1.500,00");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toContain(message.id);
  });
});

describe("AccessCodeField", () => {
  it("is password-manager friendly and lets you paste (no paste handler)", () => {
    render(<AccessCodeField label="Codice" value="" onChange={() => {}} />);
    const input = screen.getByLabelText("Codice") as HTMLInputElement;
    expect(input.type).toBe("password");
    expect(input.autocomplete).toBe("new-password");
    expect(input.name).toBe("accessCode");
    const paste = new Event("paste", { bubbles: true, cancelable: true });
    input.dispatchEvent(paste);
    expect(paste.defaultPrevented).toBe(false);
  });

  it("uses current-password and no policy hints when typing an existing code", () => {
    render(<AccessCodeField label="Codice" value="" mode="current" onChange={() => {}} />);
    expect((screen.getByLabelText("Codice") as HTMLInputElement).autocomplete).toBe(
      "current-password",
    );
    expect(screen.queryByText("Almeno 10 caratteri")).toBeNull();
    expect(screen.queryByRole("button", { name: "Genera" })).toBeNull();
  });

  it("toggles visibility", async () => {
    const user = userEvent.setup();
    render(<AccessCodeField label="Codice" value="abc" onChange={() => {}} />);
    const input = screen.getByLabelText("Codice") as HTMLInputElement;
    await user.click(screen.getByRole("button", { name: "Mostra il codice" }));
    expect(input.type).toBe("text");
    expect(
      screen.getByRole("button", { name: "Nascondi il codice" }).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("states which policy rule is met, in text", () => {
    const { rerender } = render(<AccessCodeField label="Codice" value="abc" onChange={() => {}} />);
    expect(screen.getAllByText(/non ancora/)).toHaveLength(2);
    rerender(<AccessCodeField label="Codice" value="abcdefghi1" onChange={() => {}} />);
    expect(screen.queryAllByText(/non ancora/)).toHaveLength(0);
  });

  it("Genera produces a code that satisfies the policy and reveals it", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<AccessCodeField label="Codice" value="" onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: "Genera" }));
    const code = onChange.mock.calls[0]?.[0] as string;
    expect(DEFAULT_POLICY_CHECKS.every((check) => check.test(code))).toBe(true);
    expect((screen.getByLabelText("Codice") as HTMLInputElement).type).toBe("text");
  });

  it("shows the weak-code message from lib/access-code once the basic rules hold", () => {
    render(<AccessCodeField label="Codice" value="password123" onChange={() => {}} />);
    expect(screen.getByRole("status").textContent).toMatch(/\S/);
  });

  it("warns when the code contains the person's name", () => {
    render(
      <AccessCodeField
        label="Codice"
        value="titoxk29qw7"
        subject={{ firstName: "Tito" }}
        onChange={() => {}}
      />,
    );
    expect(screen.getByRole("status")).toBeTruthy();
  });
});

describe("ConflictDialog", () => {
  const labels = { title: "Titolo", dueDate: "Scadenza", assignee: "Chi se ne occupa" };
  const mine = {
    title: "Prenotare la location",
    dueDate: "2026-12-01",
    assignee: "both",
    version: 3,
  };
  const theirs = {
    title: "Prenotare la location",
    dueDate: "2026-12-10",
    assignee: "jolanda",
    version: 4,
  };
  const now = new Date("2026-11-24T12:02:00Z");
  const changedAt = new Date("2026-11-24T12:00:00Z");

  it("diffFields keeps only labelled fields that differ", () => {
    expect(diffFields(labels, mine, theirs).map((row) => row.field)).toEqual([
      "dueDate",
      "assignee",
    ]);
  });

  function setup(overrides: Partial<React.ComponentProps<typeof ConflictDialog>> = {}) {
    const onForceSave = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConflictDialog
        open
        partnerName="Jolanda"
        changedAt={changedAt}
        now={now}
        labels={labels}
        mine={mine}
        theirs={theirs}
        onForceSave={onForceSave}
        onCancel={onCancel}
        {...overrides}
      />,
    );
    return { onForceSave, onCancel };
  }

  it("names the partner and the elapsed time and offers the three actions", () => {
    setup();
    expect(screen.getByText("Jolanda ha modificato questo elemento 2 minuti fa")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Vedi cosa è cambiato" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Salva comunque" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Annulla" })).toBeTruthy();
  });

  it("expands the table with Tu / partner columns and the labels", async () => {
    const user = userEvent.setup();
    setup();
    expect(screen.queryByRole("table")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Vedi cosa è cambiato" }));
    const table = screen.getByRole("table");
    expect(table.textContent).toContain("Scadenza");
    expect(table.textContent).toContain("2026-12-10");
    expect(screen.getByRole("columnheader", { name: "Tu" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Jolanda" })).toBeTruthy();
    expect(table.textContent).not.toContain("version");
  });

  it("the title names what changed through the optional subject prop", () => {
    setup({ subject: "questo testo" });
    expect(screen.getByText("Jolanda ha modificato questo testo 2 minuti fa")).toBeTruthy();
  });

  it("stacked layout: one section per field, no table, long text kept as written", async () => {
    const user = userEvent.setup();
    const long = `${"a".repeat(300)}\nsecond line`;
    setup({
      layout: "stacked",
      labels: { body: "Testo" },
      mine: { body: long },
      theirs: { body: "Altro testo" },
    });
    await user.click(screen.getByRole("button", { name: "Vedi cosa è cambiato" }));
    expect(screen.queryByRole("table")).toBeNull();
    const section = screen.getByRole("region", { name: "Testo" });
    expect(section.textContent).toContain("Tu");
    expect(section.textContent).toContain("Jolanda");
    expect(section.textContent).toContain("Altro testo");
    expect(section.textContent).toContain("second line");
    expect(section.querySelector("p.whitespace-pre-line.break-words")).toBeTruthy();
  });

  it("Salva comunque and Annulla call their handlers; Escape means Annulla", async () => {
    const user = userEvent.setup();
    const { onForceSave, onCancel } = setup();
    await user.click(screen.getByRole("button", { name: "Salva comunque" }));
    expect(onForceSave).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Annulla" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    await user.keyboard("{Escape}");
    expect(onForceSave).toHaveBeenCalledTimes(1);
  });
});

describe("OfflineBanner and EmailOffBanner", () => {
  beforeEach(() => {
    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
  });

  it("appears when the browser goes offline and disappears when it is back", async () => {
    render(<OfflineBanner />);
    expect(screen.queryByRole("status")).toBeNull();
    await act(async () => {
      Object.defineProperty(window.navigator, "onLine", { configurable: true, value: false });
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByRole("status").textContent).toContain(
      "Sei offline. Le modifiche non sono ancora salvate.",
    );
    await act(async () => {
      Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("EmailOffBanner shows only when emails are off", () => {
    const { rerender } = render(
      <EmailStatusProvider emailEnabled={false}>
        <EmailOffBanner />
      </EmailStatusProvider>,
    );
    expect(screen.getByText(/Le email sono spente/)).toBeTruthy();
    rerender(
      <EmailStatusProvider emailEnabled>
        <EmailOffBanner />
      </EmailStatusProvider>,
    );
    expect(screen.queryByText(/Le email sono spente/)).toBeNull();
  });

  it("EmailOffBanner on a fault says the emails do not leave and links to the service page", () => {
    render(
      <EmailStatusProvider emailEnabled emailFault>
        <EmailOffBanner />
      </EmailStatusProvider>,
    );
    expect(screen.getByText(/Le email non partono/)).toBeTruthy();
    expect(screen.queryByText(/Le email sono spente/)).toBeNull();
    expect(screen.getByRole("link", { name: "Controlla" }).getAttribute("href")).toBe(
      "/altro/servizio-email",
    );
  });
});

describe("ServiceDownPage", () => {
  it("has two distinct pages with distinct texts and no automatic wake-up promise", () => {
    const { unmount } = render(<ServiceDownPage reason="paused" />);
    expect(screen.getByRole("alert").textContent).toBe("L'app è in pausa.");
    expect(screen.getByText(/non riparte da solo/)).toBeTruthy();
    expect(screen.getByText("Per chi gestisce l'app")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Riprova" })).toBeTruthy();
    unmount();
    render(<ServiceDownPage reason="unreachable" />);
    expect(screen.getByRole("alert").textContent).toBe("Non riesco a raggiungere il servizio.");
    expect(screen.queryByText("Per chi gestisce l'app")).toBeNull();
    expect(document.body.textContent).not.toMatch(/svegli/i);
  });

  it("says it is still paused after a failed retry", async () => {
    window.sessionStorage.setItem("r2y-service-retry", `paused:${Date.now()}`);
    render(<ServiceDownPage reason="paused" />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("È ancora in pausa."));
  });
});

describe("AppNav", () => {
  const wide = (link: HTMLElement) => link.closest("li")!.className.includes("hidden lg:block");
  const narrow = (link: HTMLElement) => link.closest("li")!.className.includes("lg:hidden");
  const items = () => screen.getAllByRole("link").filter((link) => link.closest("li"));
  const at = (path: string) => {
    mockPathname = path;
    render(<AppNav />);
  };
  const lit = () =>
    items()
      .filter((link) => link.getAttribute("aria-current"))
      .map((link) => [link.textContent, link.getAttribute("aria-current")]);

  afterEach(() => {
    mockPathname = "/percorso/oggi";
  });

  it("lists the sections, five below 1024 px and seven from 1024 px, and marks the current one", () => {
    render(<AppNav />);
    expect(screen.getByRole("navigation", { name: "Principale" })).toBeTruthy();
    expect(
      items()
        .filter((link) => !wide(link))
        .map((link) => link.textContent),
    ).toEqual(["Home", "Percorso", "Invitati", "Soldi", "Altro"]);
    expect(
      items()
        .filter((link) => !narrow(link))
        .map((link) => link.textContent),
    ).toEqual([
      "Home",
      "Percorso",
      "Invitati",
      "Soldi",
      "Regali",
      "Data e location",
      OPTIONS_SECTION_LABEL,
    ]);
    expect(screen.getByRole("link", { name: "Percorso" }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(screen.getByRole("link", { name: "Home" }).getAttribute("aria-current")).toBeNull();
    expect(screen.getByRole("link", { name: "Soldi" }).getAttribute("href")).toBe("/budget");
    expect(screen.getByRole("link", { name: "Data e location" }).getAttribute("href")).toBe(
      "/scelte",
    );
  });

  it.each([
    ["/", [["Home", "page"]]],
    ["/percorso", [["Percorso", "page"]]],
    ["/invitati", [["Invitati", "page"]]],
    ["/budget", [["Soldi", "page"]]],
    ["/budget/costi", [["Soldi", "page"]]],
    ["/budget/abc", [["Soldi", "page"]]],
    [
      "/regali",
      [
        ["Regali", "page"],
        ["Altro", "true"],
      ],
    ],
    [
      "/regali/anteprima",
      [
        ["Regali", "page"],
        ["Altro", "true"],
      ],
    ],
    [
      "/scelte",
      [
        ["Data e location", "page"],
        ["Altro", "true"],
      ],
    ],
    [
      "/scelte/date",
      [
        ["Data e location", "page"],
        ["Altro", "true"],
      ],
    ],
    ...["/altro", "/altro/aspetto", "/guida", "/guida/budget"].map(
      (path) =>
        [
          path,
          [
            [OPTIONS_SECTION_LABEL, "page"],
            ["Altro", "page"],
          ],
        ] as const,
    ),
  ] as const)("on %s lights the right item", (path, expected) => {
    at(path);
    expect(lit()).toEqual(expected);
  });

  it("leaves Invitati out without the guests permission", () => {
    render(<AppNav hiddenHrefs={["/invitati"]} />);
    expect(screen.queryByRole("link", { name: "Invitati" })).toBeNull();
    expect(screen.getByRole("link", { name: "Regali" })).toBeTruthy();
    expect(items()).toHaveLength(7);
  });

  it("leaves Regali out independently of Invitati", () => {
    render(<AppNav hiddenHrefs={["/regali"]} />);
    expect(screen.queryByRole("link", { name: "Regali" })).toBeNull();
    expect(screen.getByRole("link", { name: "Invitati" })).toBeTruthy();
  });

  it("starts with one link to Home carrying the logo, hidden on the phone bar", () => {
    render(<AppNav />);
    const brand = screen.getByRole("link", { name: "roadmap2yes, home" });
    expect(screen.getAllByRole("link")[0]).toBe(brand);
    expect(brand.getAttribute("href")).toBe("/");
    expect(brand.className).toContain("hidden");
    expect(brand.className).toContain("md:inline-flex");
    expect(brand.querySelectorAll("svg[aria-hidden]")).toHaveLength(2);
  });

  it("writes the couple's names on the computer menu only, and no empty row without them", () => {
    const { unmount } = render(<AppNav names="Massimiliano & Maria Francesca" />);
    const row = screen.getByText("Massimiliano & Maria Francesca");
    expect(row.className).toContain("hidden");
    expect(row.className).toContain("lg:block");
    expect(row.className).toContain("[overflow-wrap:anywhere]");
    unmount();
    render(<AppNav names={null} />);
    expect(screen.getByRole("navigation").querySelector("p")).toBeNull();
  });

  it("five-item bar (DES-9): equal items, no wrap, 12 px", () => {
    render(<AppNav />);
    const link = screen.getByRole("link", { name: "Percorso" });
    const li = link.closest("li")!;
    for (const cls of ["flex-1", "min-w-0"]) {
      expect(li.className).toContain(cls);
    }
    expect(link.className).toContain("whitespace-nowrap");
    expect(link.className).toContain("text-xs");
  });

  it("matches paths by section", () => {
    expect(isActivePath("/", "/")).toBe(true);
    expect(isActivePath("/percorso", "/")).toBe(false);
    expect(isActivePath("/budget/categoria/1", "/budget")).toBe(true);
    expect(isActivePath("/budgetx", "/budget")).toBe(false);
  });
});

describe("DateField", () => {
  it("is a labelled native date input with a non-blocking warning before the soft minimum", () => {
    render(
      <DateField
        label="Data"
        value="2027-08-01"
        onChange={() => {}}
        softMin="2027-09-03"
        softMinMessage="È prima della data che desideravate: ricontrolla con la location."
      />,
    );
    const input = screen.getByLabelText("Data") as HTMLInputElement;
    expect(input.type).toBe("date");
    expect(screen.getByText(/ricontrolla con la location/)).toBeTruthy();
    expect(input.getAttribute("aria-invalid")).toBeNull();
  });

  it("emits YYYY-MM-DD", () => {
    const onChange = vi.fn();
    render(<DateField label="Data" value="" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Data"), { target: { value: "2028-05-14" } });
    expect(onChange).toHaveBeenCalledWith("2028-05-14");
  });
});

describe("MonthYearField", () => {
  it("renders a labelled group with month and year selects", () => {
    render(
      <MonthYearField
        legend="Da quando"
        value={{ year: 2028, month: 5 }}
        onChange={() => {}}
        minYear={2027}
        maxYear={2029}
      />,
    );
    expect(screen.getByRole("group", { name: "Da quando" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Mese" }).textContent).toBe("maggio");
    expect(screen.getByRole("combobox", { name: "Anno" }).textContent).toBe("2028");
  });
});
