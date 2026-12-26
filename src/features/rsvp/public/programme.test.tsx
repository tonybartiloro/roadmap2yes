// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ProgrammeSection } from "./ProgrammeSection";
import { namesFor, pickProgramme, type PublicMoment } from "./programme";
import type { Person } from "./state";

afterEach(cleanup);

const moment = (over: Partial<PublicMoment> = {}): PublicMoment => ({
  starts: "16:30",
  title: "Cerimonia",
  place: null,
  note: null,
  for: null,
  ...over,
});

const person = (first_name: string, over: Partial<Person> = {}): Person => ({
  id: first_name,
  first_name,
  last_name: "Rossi",
  category: "adult",
  status: "yes",
  diet: [],
  diet_note: null,
  answered_at: null,
  ...over,
});

describe("pickProgramme", () => {
  it("rebuilds the block key by key: an unknown key never passes", () => {
    const picked = pickProgramme({
      moments: [{ ...moment(), id: "x", audience: "party" }],
      count: 9,
    });
    expect(picked).toEqual({ moments: [moment()] });
    expect(Object.keys(picked!.moments[0]!)).toEqual(["starts", "title", "place", "note", "for"]);
  });

  it.each([
    ["null", null],
    ["absent", undefined],
    ["no list", { moments: "x" }],
    ["empty", { moments: [] }],
    ["bad time", { moments: [moment({ starts: "16.30" })] }],
    ["empty title", { moments: [moment({ title: "" })] }],
    ["number as place", { moments: [{ ...moment(), place: 1 }] }],
    ["no note key", { moments: [{ starts: "16:30", title: "x", place: null, for: null }] }],
    ["unknown audience", { moments: [{ ...moment(), for: "all" }] }],
    ["one odd moment", { moments: [moment(), 3] }],
  ])("%s: no programme", (_, raw) => {
    expect(pickProgramme(raw)).toBeNull();
  });
});

describe("namesFor", () => {
  const people = [
    person("Marta"),
    person("Luca"),
    person("Sara"),
    person("Nico", { status: "no" }),
    person("Mario", { party_only: true }),
  ];

  it("names who said yes and reads the moment: one, two, three", () => {
    const wedding = moment({ for: "wedding" });
    expect(namesFor(wedding, people.slice(0, 1))).toBe("Per Marta");
    expect(namesFor(wedding, people.slice(0, 2))).toBe("Per Marta e Luca");
    expect(namesFor(wedding, people)).toBe("Per Marta, Luca e Sara");
    expect(namesFor(moment({ for: "party" }), people)).toBe("Per Mario");
  });

  it("nothing for a moment of everybody, or with nobody to name", () => {
    expect(namesFor(moment(), people)).toBeNull();
    expect(namesFor(moment({ for: "party" }), people.slice(0, 2))).toBeNull();
  });
});

describe("ProgrammeSection", () => {
  const moments = [
    moment({ place: "Chiesetta di Castelvecchio", note: "Arrivate per le 16.\nParcheggio." }),
    moment({ starts: "20:00", title: "Cena" }),
    moment({ starts: "01:30", title: "Spaghettata" }),
    moment({ starts: "02:00", title: "Buonanotte" }),
  ];
  const draw = (list = moments, dayLabel: string | null = "sabato 12 giugno 2027") =>
    render(<ProgrammeSection programme={{ moments: list }} dayLabel={dayLabel} />);

  it("title, day, and each moment with its hour in a <time>", () => {
    const { container } = draw();
    expect(screen.getByRole("region", { name: "Il programma" }).id).toBe("programma");
    expect(screen.getByText("sabato 12 giugno 2027")).toBeTruthy();
    expect([...container.querySelectorAll("time")].map((t) => [t.dateTime, t.textContent])).toEqual(
      [
        ["16:30", "16.30"],
        ["20:00", "20.00"],
        ["01:30", "01.30"],
        ["02:00", "02.00"],
      ],
    );
    expect(screen.getByText(/Arrivate per le 16/).textContent).toBe(
      "Arrivate per le 16.\nParcheggio.",
    );
    expect(screen.getByText("Chiesetta di Castelvecchio")).toBeTruthy();
  });

  it("'Dopo mezzanotte' once, before the first of the small hours", () => {
    const { container } = draw();
    expect(screen.getAllByText("Dopo mezzanotte")).toHaveLength(1);
    const items = container.querySelectorAll("li");
    expect(items[2]!.textContent).toMatch(/^Dopo mezzanotte01\.30Spaghettata/);
  });

  it("no date, no day line", () => {
    draw(moments.slice(0, 1), null);
    expect(screen.queryByText(/giugno/)).toBeNull();
  });

  it("one moment has a dot and no line", () => {
    const { container } = draw(moments.slice(0, 1));
    expect(container.querySelectorAll('[data-testid="programme-line"]')).toHaveLength(0);
    cleanup();
    expect(
      draw(moments.slice(0, 2)).container.querySelectorAll('[data-testid="programme-line"]'),
    ).toHaveLength(2);
  });

  it("'Per …' only on a moment that says for whom", () => {
    render(
      <ProgrammeSection
        programme={{ moments: [moment({ for: "wedding" }), moment({ title: "Cena" })] }}
        dayLabel={null}
        people={[person("Marta"), person("Mario", { party_only: true })]}
      />,
    );
    expect(screen.getAllByText(/^Per /).map((p) => p.textContent)).toEqual(["Per Marta"]);
  });
});
