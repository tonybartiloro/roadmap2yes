import { describe, expect, it } from "vitest";
import { arrange, dietRows, type PageShape } from "./columns";

const full: PageShape = {
  answers: { people: 3, known: true, diets: 1 },
  place: { map: true, note: true },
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

  it("never moves the story when the left column would be empty, nor shows what is not there", () => {
    expect(arrange({ ...full, place: null, dress: null, photos: false })).toEqual({
      left: ["story"],
      right: ["answers", "programme"],
      story: "under",
    });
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
