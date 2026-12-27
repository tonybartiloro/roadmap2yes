import { describe, expect, it } from "vitest";
import { arrange, dietRows, inviteLines, programmeLines, type PageShape } from "./columns";

const full: PageShape = {
  answers: { people: 3, known: true, diets: 1 },
  place: { map: true, note: 80 },
  programme: 5,
  story: { paragraphs: [140, 110], photo: true },
  dress: { chars: 85, colours: 4 },
  photos: true,
};
const unanswered: PageShape = {
  ...full,
  answers: { people: 3, known: false, diets: 0 },
  programme: 0,
  photos: false,
};

describe("arrange", () => {
  it("with the whole day, puts the dress beside it and the story photo under the words", () => {
    expect(arrange(full)).toEqual({
      left: ["place", "story"],
      right: ["answers", "programme", "dress", "photos"],
      story: "under",
    });
  });

  it("before anybody answers, keeps place and story on the left, the dress by the form", () => {
    expect(arrange(unanswered)).toEqual({
      left: ["place", "story"],
      right: ["answers", "dress"],
      story: "beside",
    });
  });

  it("with a short right column, moves the story beside the answers", () => {
    const one = { ...unanswered, answers: { people: 1, known: false, diets: 0 } };
    expect(arrange(one)).toEqual({
      left: ["place", "dress"],
      right: ["answers", "story"],
      story: "under",
    });
  });

  it("with the place alone, moves something else to the left", () => {
    const { left } = arrange({ ...full, story: null, dress: null });
    expect(left.length).toBeGreaterThan(1);
    expect(left[0]).toBe("place");
  });

  it("in one column, leaves every card in its usual place", () => {
    expect(arrange({ ...full, place: null, story: null })).toEqual({
      left: ["dress"],
      right: ["answers", "programme", "photos"],
      story: "under",
    });
  });

  it("never moves the story when the left column would be empty, nor shows what is not there", () => {
    expect(arrange({ ...full, place: null, dress: null, photos: false })).toEqual({
      left: ["story"],
      right: ["answers", "programme"],
      story: "under",
    });
  });
});

describe("arrange, the two pages seen with real cards at 1280", () => {
  // The sizes of what was written on two real pages. Only the arrangement is asserted, not the empty band left.
  const written: Pick<PageShape, "place" | "story" | "dress"> = {
    place: { map: true, note: 121 },
    story: { paragraphs: [152, 167], photo: true },
    dress: { chars: 150, colours: 4 },
  };

  it("party only, after the yes: the story photo goes beside the words and the columns close", () => {
    expect(
      arrange({
        ...written,
        answers: { people: 1, known: true, diets: 0 },
        programme: 2,
        programmeLines: 1,
        photos: true,
      }),
    ).toEqual({
      left: ["place", "story"],
      right: ["answers", "programme", "dress", "photos"],
      story: "beside",
    });
  });

  it("mixed link before answering: place and story on the left, the dress by the form", () => {
    expect(
      arrange({
        ...written,
        answers: { people: 2, known: false, diets: 0, inviteLines: 4 },
        programme: 0,
        photos: false,
      }),
    ).toEqual({ left: ["place", "story"], right: ["answers", "dress"], story: "beside" });
  });
});

describe("what the cards add", () => {
  const person = (first_name: string, party_only = false) =>
    ({ first_name, party_only, status: "yes" }) as Parameters<typeof inviteLines>[0][number];
  const mixed = [person("Sofia"), person("Leo", true)];

  it("counts the invitation lines of the form", () => {
    expect(inviteLines([person("Sofia")], null)).toBe(0);
    expect(inviteLines(mixed, "Dalle 22.30")).toBe(4);
    expect(inviteLines([person("Leo", true)], "Dalle 22.30")).toBe(1);
    expect(inviteLines([person("Leo", true)], null)).toBe(2);
  });

  it("counts the small lines of the programme", () => {
    const moment = { starts: "16:30", title: "Cerimonia", place: null, note: null, for: null };
    expect(
      programmeLines(
        { moments: [moment, { ...moment, note: "Sotto il pergolato.\nScarpe comode." }] },
        mixed,
      ),
    ).toBe(2);
    expect(programmeLines({ moments: [{ ...moment, for: "party" }] }, mixed)).toBe(1);
    expect(programmeLines(null, mixed)).toBe(0);
  });
});

describe("dietRows", () => {
  it("counts who comes and has a need", () => {
    expect(
      dietRows([
        { status: "yes", diet: ["vegan"], diet_note: null },
        { status: "yes", diet: [], diet_note: "noci" },
        { status: "no", diet: ["vegan"], diet_note: null },
        { status: "yes", diet: [], diet_note: null },
      ]),
    ).toBe(2);
  });
});
