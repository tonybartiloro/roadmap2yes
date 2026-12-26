import { describe, expect, it } from "vitest";
import {
  collectionStatus,
  countText,
  durationText,
  fromPeople,
  ofWhom,
  queryHref,
  readQuery,
} from "./model";

const open = {
  enabled: true,
  stopped: false,
  usable: true,
  opensOn: "2027-06-11",
  closesOn: "2027-07-12",
  today: "2027-06-12",
};

describe("the state of the collection (AC7, BR1, BR12)", () => {
  it.each([
    [{ enabled: false }, "Raccolta spenta", null],
    [{ usable: false }, "Non si può caricare", null],
    [{ stopped: true }, "Caricamenti fermi", null],
    [{ opensOn: null, closesOn: null }, "In attesa della data", null],
    [{ today: "2027-06-10" }, "Raccolta accesa", "si carica dall'11 giugno"],
    [{ today: "2027-07-13" }, "Raccolta chiusa", "il 12 luglio"],
    [{}, "Raccolta aperta", "fino al 12 luglio"],
  ])("%o reads %s", (over, label, note) => {
    expect(collectionStatus({ ...open, ...over })).toMatchObject({ label, note });
  });
});

describe("the words of the page", () => {
  it("counts photos and videos", () => {
    expect(countText(46, 5)).toBe("46 foto e 5 video");
    expect(countText(1, 0)).toBe("1 foto");
    expect(countText(0, 2)).toBe("2 video");
    expect(countText(0, 0)).toBe("Ancora nessuna foto");
  });

  it("says from how many people and whose the chosen files are", () => {
    expect(fromPeople(0)).toBeNull();
    expect(fromPeople(1)).toBe("da 1 persona");
    expect(ofWhom(["Paolo", "Marta", "Paolo"])).toBe("Di Paolo e Marta");
    expect(ofWhom(["A", "B", "C", "D", "E"])).toBe("Di A, B e altre 3 persone");
  });

  it("writes how long a video is", () => {
    expect(durationText(18_000)).toBe("0:18");
    expect(durationText(725_000)).toBe("12:05");
  });
});

describe("the filters in the address", () => {
  const person = "0f8fad5b-d9cb-469f-a165-70867728950e";

  it("reads them and writes them back", () => {
    const query = readQuery({ tipo: "video", persona: person, n: "120" });
    expect(query).toEqual({ kind: "video", person, shown: 120 });
    expect(queryHref(query)).toBe(`/invitati/foto?tipo=video&persona=${person}&n=120`);
  });

  it("takes anything else as everything", () => {
    const query = readQuery({ tipo: "altro", persona: "x", n: "99999999" });
    expect(query).toEqual({ kind: "all", person: null, shown: 3000 });
    expect(queryHref(readQuery({ n: "2" }))).toBe("/invitati/foto");
  });
});
