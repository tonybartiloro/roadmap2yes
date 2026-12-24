import { describe, expect, it } from "vitest";
import { compareNames, groupAnswer, groupTableText } from "./view";

const g = (firstName: string, lastName: string | null) => ({ firstName, lastName });

describe("compareNames (design 2.1: alphabetical flat list)", () => {
  it("sorts by last name, then first name, ignoring case and accents", () => {
    const sorted = [
      g("Mario", "Rossi"),
      g("Anna", "Verdi"),
      g("Luca", "Rossi"),
      g("Èva", "Bianchi"),
      g("Carlo", "Neri"),
      g("anna", "Rossi"),
    ].toSorted(compareNames);
    expect(sorted.map((x) => `${x.firstName} ${x.lastName}`)).toEqual([
      "Èva Bianchi",
      "Carlo Neri",
      "anna Rossi",
      "Luca Rossi",
      "Mario Rossi",
      "Anna Verdi",
    ]);
  });

  it("puts people without a last name first, by first name", () => {
    const sorted = [g("Zoe", null), g("Mario", "Rossi"), g("Anna", null)].toSorted(compareNames);
    expect(sorted.map((x) => x.firstName)).toEqual(["Anna", "Zoe", "Mario"]);
  });
});

describe("group rows (design §3)", () => {
  it("says where a group sits, without counting who comes only to the party", () => {
    const labels = new Map([
      ["t1", "Tavolo 1"],
      ["t2", "Tavolo 2"],
    ]);
    const at = (...ids: (string | null)[]) => ids.map((tableId) => ({ tableId }));
    expect(groupTableText(at("t2", "t2"), labels)).toBe("Tavolo 2");
    expect(groupTableText(at("t1", "t2"), labels)).toBe("2 tavoli");
    expect(groupTableText(at("t2", null), labels)).toBe("Tavolo 2, 1 senza");
    expect(groupTableText(at(null, "gone"), labels)).toBe("Senza tavolo");
    expect(groupTableText([...at("t1"), { tableId: null, partyOnly: true }], labels)).toBe(
      "Tavolo 1",
    );
    expect(groupTableText(at("t1"), null)).toBeNull();
  });

  it("says the answer of a group in words", () => {
    expect(groupAnswer(["yes", "yes"])?.text).toBe("Vengono");
    expect(groupAnswer(["yes"])?.text).toBe("Viene");
    expect(groupAnswer(["no", "no"])?.text).toBe("Non vengono");
    expect(groupAnswer(["pending", "pending"])?.text).toBe("In attesa");
    expect(groupAnswer(["yes", "no"])?.text).toBe("1 sì, 1 no");
    expect(groupAnswer(["yes", "pending"])?.text).toBe("1 su 2");
    expect(groupAnswer([])).toBeNull();
  });
});
