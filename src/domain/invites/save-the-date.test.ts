import { describe, expect, it } from "vitest";
import type { Guest, GuestGroup } from "@/domain/guests";
import {
  SAVE_THE_DATE_BUTTONS,
  SAVE_THE_DATE_CHANGED_PREFIX as PREFIX,
  checkSaveTheDateText,
  cleanTown,
  defaultSaveTheDateText,
  groupSentSaveTheDates,
  sameCardKey,
  renderSaveTheDateText,
  saveTheDateChangeText,
  saveTheDateChanges,
  saveTheDateContent,
  saveTheDatePeople,
  saveTheDateVersions,
  sentPeriodText,
  startingSaveTheDateTexts,
  type SentSaveTheDate,
} from "./save-the-date";

const sent = (over: Partial<SentSaveTheDate> = {}): SentSaveTheDate => ({
  id: "1",
  channel: "video",
  event: "wedding",
  style: "ceralacca",
  palette: 1,
  couple: ["Jolanda", "Tito"],
  date: "2027-06-12",
  town: "Fiesole",
  phrase: "Una data da segnare: ci sposiamo!",
  message: defaultSaveTheDateText("wedding", "message", "Fiesole"),
  sentAt: "2027-03-03T10:00:00.000000+00:00",
  sentBy: "Jolanda",
  ...over,
});

describe("default texts (BR1)", () => {
  it("are the four of the brief", () => {
    expect(defaultSaveTheDateText("wedding", "phrase", null)).toBe("Una data da segnare: ci sposiamo!");
    expect(defaultSaveTheDateText("party", "phrase", null)).toBe("Una sera da segnare: si festeggia insieme!");
    expect(defaultSaveTheDateText("wedding", "message", "Fiesole")).toBe(
      "Ci sposiamo! La data da segnare: {data}, {luogo}. L'invito con tutti i dettagli arriva più avanti. {sposi}",
    );
    expect(defaultSaveTheDateText("party", "message", "Fiesole")).toBe(
      "Ci sposiamo, e la sera si festeggia! La data da segnare per il party: {data}, {luogo}. L'invito al party arriva più avanti. {sposi}",
    );
  });

  it("leave the place out without a town", () => {
    for (const event of ["wedding", "party"] as const) {
      const text = defaultSaveTheDateText(event, "message", "  ");
      expect(text).not.toContain("{luogo}");
      expect(text).toContain("{data}. L'invito");
    }
  });

  it("fill in, also with one partner only", () => {
    const template = defaultSaveTheDateText("wedding", "message", "Fiesole");
    expect(renderSaveTheDateText(template, sent()).text).toBe(
      "Ci sposiamo! La data da segnare: 12 giugno 2027, Fiesole. L'invito con tutti i dettagli arriva più avanti. Jolanda e Tito",
    );
    expect(renderSaveTheDateText("{sposi}", sent({ couple: ["Tito"] })).text).toBe("Tito");
    expect(renderSaveTheDateText("{luogo}", sent({ town: null })).missing).toEqual(["{luogo}"]);
  });

  it("offer the buttons of the three placeholders only", () => {
    expect(SAVE_THE_DATE_BUTTONS.map((b) => b.token)).toEqual(["{data}", "{luogo}", "{sposi}"]);
  });
});

describe("checks", () => {
  it.each(["{nomi}", "{vi}", "{ora}", "{boh}"])("refuses %s and says which", (token) => {
    expect(checkSaveTheDateText("message", `Ciao ${token}`)).toEqual({
      ok: false,
      reason: "unknown_placeholder",
      token,
    });
  });

  it("refuses a personal link", () => {
    expect(checkSaveTheDateText("message", "https://example.org/rsvp/abcdefgh12")).toEqual({
      ok: false,
      reason: "guest_link",
    });
  });

  it.each([
    ["phrase", 90],
    ["message", 500],
  ] as const)("takes a %s of %i characters and not one more", (field, limit) => {
    expect(checkSaveTheDateText(field, "a".repeat(limit)).ok).toBe(true);
    expect(checkSaveTheDateText(field, "a".repeat(limit + 1))).toEqual({ ok: false, reason: "too_long" });
  });

  it("reads an empty field as the default", () => {
    expect(checkSaveTheDateText("phrase", "  ")).toEqual({ ok: true, value: null });
  });
});

describe("starting texts (AC4, AC10)", () => {
  const here = { town: "Fiesole", changed: false };

  it("are the defaults before the first send", () => {
    expect(startingSaveTheDateTexts("party", null, here)).toEqual({
      phrase: defaultSaveTheDateText("party", "phrase", null),
      message: defaultSaveTheDateText("party", "message", "Fiesole"),
    });
  });

  it("start again from the default of today after a default text, in any variant", () => {
    const today = defaultSaveTheDateText("wedding", "message", "Fiesole");
    for (const message of [today, defaultSaveTheDateText("wedding", "message", null), PREFIX + today]) {
      expect(startingSaveTheDateTexts("wedding", sent({ message }), here).message).toBe(today);
    }
    expect(startingSaveTheDateTexts("wedding", sent(), { town: null, changed: false }).message).not.toContain("{luogo}");
  });

  it("keep a text by hand, without the old prefix", () => {
    const last = sent({ phrase: "Segnate!", message: `${PREFIX}Vi aspettiamo il {data}` });
    expect(startingSaveTheDateTexts("wedding", last, here)).toEqual({ phrase: "Segnate!", message: "Vi aspettiamo il {data}" });
  });

  it("put the prefix when something changed, only if it fits", () => {
    const changed = { town: "Fiesole", changed: true };
    expect(startingSaveTheDateTexts("wedding", sent(), changed).message).toBe(
      PREFIX + defaultSaveTheDateText("wedding", "message", "Fiesole"),
    );
    const long = "a".repeat(500 - PREFIX.length + 1);
    expect(startingSaveTheDateTexts("wedding", sent({ message: long }), changed).message).toBe(long);
    const just = long.slice(1);
    expect(startingSaveTheDateTexts("wedding", sent({ message: just }), changed).message).toBe(PREFIX + just);
  });
});

describe("card (AC2)", () => {
  it("says Save the date, the day and the town: no guest, hour or link", () => {
    const content = saveTheDateContent(sent())!;
    expect(content).toMatchObject({
      names: ["Save the date"],
      namesText: "Save the date",
      couple: ["Jolanda", "Tito"],
      dayText: "sabato 12 giugno 2027",
      timeText: null,
      placeText: "Fiesole",
      phrase: "Una data da segnare: ci sposiamo!",
    });
  });

  it("has no place line without a town, and never Luogo da confermare", () => {
    expect(saveTheDateContent(sent({ town: null }))!.placeText).toBe("");
  });

  it("does not exist without a couple, and falls back on the default phrase", () => {
    expect(saveTheDateContent(sent({ couple: [] }))).toBeNull();
    expect(saveTheDateContent(sent({ town: null, phrase: "A {luogo}" }))!.phrase).toBe(
      "Una data da segnare: ci sposiamo!",
    );
    expect(cleanTown("  San   Casciano ")).toBe("San Casciano");
  });
});

describe("who it is for (AC1, AC7)", () => {
  const guest = (id: string, firstName: string, over: Partial<Guest> = {}): Guest => ({
    id,
    firstName,
    lastName: null,
    category: "adult",
    side: null,
    phone: null,
    email: null,
    notes: null,
    groupId: "g",
    tableId: null,
    deletedAt: null,
    ...over,
  });
  const groups: GuestGroup[] = [{ id: "g", name: "Amici", deletedAt: null }];

  it("splits a mixed group and leaves out the bin and the spouses", () => {
    const people = saveTheDatePeople(
      [
        guest("1", "Anna"),
        guest("2", "Luca", { partyOnly: true }),
        guest("3", "Marta", { deletedAt: "2027-01-01" }),
        guest("4", "Jolanda", { spouse: "A" }),
        guest("5", "Paolo", { groupId: null }),
      ],
      groups,
    );
    expect(people).toEqual({
      wedding: [
        { id: "1", name: "Anna", group: "Amici" },
        { id: "5", name: "Paolo", group: null },
      ],
      party: [{ id: "2", name: "Luca", group: "Amici" }],
    });
    expect(saveTheDateVersions(people)).toEqual(["wedding", "party"]);
  });

  it("lists the people group by group and then by name, whatever order they come in; no group last (QA-1)", () => {
    const people = saveTheDatePeople(
      [
        guest("1", "Paolo", { groupId: null }),
        guest("2", "Luca"),
        guest("3", "Élodie", { lastName: "Bianchi" }),
        guest("4", "Anna"),
        guest("5", "Dario", { lastName: "Bianchi" }),
      ],
      groups,
    );
    expect(people.wedding.map((p) => p.name)).toEqual(["Anna", "Luca", "Dario Bianchi", "Élodie Bianchi", "Paolo"]);
  });

  it("offers a version only when somebody is in it, the wedding with no guests", () => {
    expect(saveTheDateVersions({ wedding: [], party: [1] })).toEqual(["party"]);
    expect(saveTheDateVersions({ wedding: [1], party: [] })).toEqual(["wedding"]);
    expect(saveTheDateVersions({ wedding: [], party: [] })).toEqual(["wedding"]);
  });
});

describe("sent cards (AC9)", () => {
  it("groups identical ones, the last sent on top", () => {
    const groups = groupSentSaveTheDates([
      sent({ id: "a" }),
      sent({ id: "b", sentAt: "2027-03-05T10:00:00.000000+00:00" }),
      sent({ id: "c", channel: "message", sentAt: "2027-03-04T10:00:00.000000+00:00" }),
    ]);
    expect(groups.map((g) => [g.card.id, g.count, sentPeriodText(g)])).toEqual([
      ["b", 2, "dal 3 al 5 marzo"],
      ["c", 1, "4 marzo"],
    ]);
  });

  it.each([
    { channel: "message" as const },
    { event: "party" as const },
    { style: "fedi" as const },
    { palette: 2 as const },
    { couple: ["Tito", "Jolanda"] },
    { date: "2027-06-13" },
    { town: null },
    { phrase: "Altra" },
    { message: "Altro" },
  ])("keeps apart cards that differ: %o", (over) => {
    expect(groupSentSaveTheDates([sent(), sent(over)])).toHaveLength(2);
  });

  it("the key of an identical card ignores who sent it, when and with which id", () => {
    expect(sameCardKey(sent({ id: "a", sentAt: "2027-01-01T00:00:00Z", sentBy: "x" }))).toBe(sameCardKey(sent()));
    expect(sameCardKey(sent({ message: "Altro" }))).not.toBe(sameCardKey(sent()));
  });

  it("says the days across months, and with the elision", () => {
    const at = (day: string) => `${day}T10:00:00+00:00`;
    expect(sentPeriodText({ firstAt: at("2027-03-30"), lastAt: at("2027-04-02") })).toBe("dal 30 marzo al 2 aprile");
    expect(sentPeriodText({ firstAt: at("2027-03-08"), lastAt: at("2027-03-11") })).toBe("dall'8 all'11 marzo");
  });
});

describe("changes (AC10)", () => {
  const now = { date: "2027-06-12", town: "Fiesole" };

  it("is silent without a send, with nothing changed or a datum put back", () => {
    expect(saveTheDateChanges([], "wedding", now)).toEqual([]);
    expect(saveTheDateChanges([sent()], "wedding", { ...now, town: " Fiesole " })).toEqual([]);
    expect(saveTheDateChangeText([])).toBeNull();
  });

  it("tells the date moved or removed", () => {
    for (const date of ["2027-09-03", null]) {
      expect(saveTheDateChangeText(saveTheDateChanges([sent()], "wedding", { ...now, date }))).toBe(
        "Il save the date che avete mandato diceva 12 giugno 2027",
      );
    }
  });

  it("tells a town changed or removed, not one chosen after the send", () => {
    for (const town of ["Siena", null]) {
      expect(saveTheDateChanges([sent()], "wedding", { ...now, town })).toEqual([{ kind: "town", had: "Fiesole" }]);
    }
    expect(saveTheDateChanges([sent({ town: null })], "wedding", now)).toEqual([]);
    expect(saveTheDateChangeText(saveTheDateChanges([sent()], "wedding", { date: null, town: null }))).toBe(
      "Il save the date che avete mandato diceva 12 giugno 2027 e Fiesole",
    );
  });

  it("looks at the last send of the version only, whatever the channel", () => {
    const later = sent({ channel: "message", date: "2027-09-03", sentAt: "2027-03-09T10:00:00.000000+00:00" });
    expect(saveTheDateChanges([sent(), later], "wedding", { ...now, date: "2027-09-03" })).toEqual([]);
    expect(saveTheDateChanges([sent()], "party", { ...now, date: null })).toEqual([]);
  });
});
