// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AddButton } from "./AddButton";
import { BrandLink } from "./BrandLink";
import { coupleTitle } from "./couple-names";
import { NoticeRow } from "./NoticeRow";
import { TRAILS } from "./trails";
import { PageHeader } from "./PageHeader";
import { Ring, ringArcs } from "./Ring";
import { Skeleton } from "./Skeleton";
import { StackedBar } from "./StackedBar";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

afterEach(() => cleanup());

describe("PageHeader", () => {
  it("has the h1 alone when nothing else is asked", () => {
    render(<PageHeader title="Percorso" />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Percorso");
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("orders the way up, title, Aiuto and the action", () => {
    render(
      <PageHeader
        title="Lista nozze"
        trail={TRAILS["/regali"]}
        help="/regali"
        action={<AddButton label="Aggiungi un regalo" onClick={() => {}} />}
      />,
    );
    const [back, , help] = screen.getAllByRole("link");
    expect(back!.textContent).toBe("Indietro: Altro");
    expect(back!.getAttribute("href")).toBe("/altro");
    expect(help!.getAttribute("aria-label")).toBe("Aiuto");
    expect(help!.getAttribute("href")).toBe("/guida/lista-nozze");
    for (const el of [back!, help!]) expect(el.className).toContain("size-11");
    const add = screen.getByRole("button", { name: "Aggiungi un regalo" });
    expect(add.textContent).toBe("Aggiungi");
    expect(help!.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("BrandLink", () => {
  it("marks the pill, so that the layout can drop its own logo row", () => {
    const { unmount } = render(<BrandLink variant="pill" className="absolute" />);
    const pill = screen.getByRole("link", { name: "roadmap2yes, home" });
    expect(pill.hasAttribute("data-brand-pill")).toBe(true);
    expect(pill.className).toContain("md:hidden");
    expect(pill.className).toContain("absolute");
    unmount();
    render(<BrandLink variant="line" />);
    expect(screen.getByRole("link").hasAttribute("data-brand-pill")).toBe(false);
  });
});

describe("coupleTitle", () => {
  const p = (slot: string, first_name: string | null, label: string | null = null) => ({
    slot,
    first_name,
    label,
  });

  it("joins the two names in slot order", () => {
    expect(coupleTitle([p("B", "Tito"), p("A", "Jolanda")])).toBe("Jolanda & Tito");
  });

  it("puts the second partner first when the couple chose so for the invitations", () => {
    expect(coupleTitle([p("A", "Jolanda"), p("B", "Tito")], 2)).toBe("Tito & Jolanda");
    expect(coupleTitle([p("A", "Jolanda"), p("B", null)], 2)).toBe("Jolanda");
  });

  it("shows one name if the other is missing, and nothing with none", () => {
    expect(coupleTitle([p("A", "Jolanda"), p("B", " ")])).toBe("Jolanda");
    expect(coupleTitle([p("A", null), p("B", null)])).toBeNull();
    expect(coupleTitle([])).toBeNull();
  });
});

describe("Ring", () => {
  it("is one link read as its sentence, the drawing hidden", () => {
    render(
      <Ring
        href="/invitati"
        name="Risposte"
        unit="su 81"
        value="28"
        total={81}
        segments={[
          { value: 23, tone: "yes" },
          { value: 5, tone: "no" },
          { value: 53, tone: "wait" },
        ]}
        label="Risposte: 23 sì, 5 no, 53 in attesa, su 81"
      />,
    );
    const link = screen.getByRole("link", { name: "Risposte: 23 sì, 5 no, 53 in attesa, su 81" });
    expect(link.getAttribute("href")).toBe("/invitati");
    // Track plus one arc per state.
    expect(link.querySelectorAll("circle")).toHaveLength(4);
  });

  it("with nothing yet shows the icon and the invitation, never 0", () => {
    render(
      <Ring
        href="/budget"
        name="Budget"
        unit="da definire"
        icon={<i data-testid="icon" />}
        label="Budget: da definire"
      />,
    );
    const link = screen.getByRole("link");
    expect(screen.getByTestId("icon")).toBeTruthy();
    expect(link.querySelectorAll("circle")).toHaveLength(1);
    expect(link.textContent).not.toContain("0");
  });

  it("splits the circle in proportion, gaps only between segments, never past full", () => {
    expect(ringArcs([{ value: 41, tone: "wait" }], 100)).toEqual([
      { tone: "wait", start: 0, length: 41 },
    ]);
    const [a, b] = ringArcs(
      [
        { value: 1, tone: "yes" },
        { value: 1, tone: "no" },
      ],
      4,
    );
    expect([a!.start, b!.start]).toEqual([0, 25]);
    expect(a!.length).toBeCloseTo(23.6);
    expect(ringArcs([{ value: 120, tone: "no" }], 100)[0]!.length).toBe(100);
    expect(ringArcs([{ value: 0, tone: "yes" }], 0)).toEqual([]);
  });
});

describe("StackedBar", () => {
  const segments = [
    { value: 23, tone: "yes", label: "23 sì" },
    { value: 0, tone: "no", label: "0 no" },
  ] as const;

  it("writes every legend entry, draws only what is above 0 and the rest empty", () => {
    const { container } = render(<StackedBar segments={segments} total={81} />);
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["23 sì", "0 no"]);
    expect(
      [...container.querySelectorAll("[data-segment]")].map((el) =>
        el.getAttribute("data-segment"),
      ),
    ).toEqual(["yes", "rest"]);
  });

  it("shows an empty track when everything is 0", () => {
    const { container } = render(<StackedBar segments={[segments[1]]} />);
    expect(container.querySelectorAll('[data-segment="rest"]')).toHaveLength(1);
  });

  it("gives the place of the legend to `legend`, keeping the bar", () => {
    const { container } = render(<StackedBar segments={segments} legend={<p>pastiglie</p>} />);
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.getByText("pastiglie")).toBeTruthy();
    expect(container.querySelector('[data-segment="yes"]')).toBeTruthy();
  });
});

describe("NoticeRow", () => {
  it("is a link, a button or plain text", async () => {
    const onClick = vi.fn();
    const { unmount } = render(
      <NoticeRow icon={<i />} title="Le email non partono" href="/x" actionLabel="Controlla" />,
    );
    expect(screen.getByRole("link").textContent).toBe("Le email non partonoControlla");
    unmount();
    render(<NoticeRow icon={<i />} title="5 novità" onClick={onClick} />);
    await userEvent.click(screen.getByRole("button", { name: "5 novità" }));
    expect(onClick).toHaveBeenCalledTimes(1);
    cleanup();
    render(<NoticeRow icon={<i />} title="Solo testo" detail="dettaglio" tone="fault" />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(document.querySelector('[data-slot="notice-icon"]')!.className).toContain(
      "bg-wine-soft",
    );
  });
});

describe("Skeleton", () => {
  it("is hidden from readers and pulses only with motion allowed", () => {
    const { container } = render(<Skeleton className="h-10" />);
    const block = container.firstElementChild!;
    expect(block.getAttribute("aria-hidden")).toBe("true");
    expect(block.className).toContain("motion-safe:animate-pulse");
    expect(block.className).toContain("h-10");
  });
});
