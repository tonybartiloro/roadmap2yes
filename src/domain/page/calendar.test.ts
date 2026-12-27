import { describe, expect, it } from "vitest";
import { calendarFile, calendarTitle, type CalendarInput } from "./calendar";

const INPUT: CalendarInput = {
  event: "wedding",
  couple: ["Jolanda", "Tito"],
  date: "2027-09-04",
  time: "16:30",
  location: ["Villa dei Cipressi", "Via Vecchia 1, Fiesole"],
  url: `https://example.test/rsvp/${"C".repeat(43)}`,
  uid: "0123-wedding@roadmap2yes",
  now: new Date("2027-05-01T10:00:00.123Z"),
};
const file = (over: Partial<CalendarInput> = {}) => calendarFile({ ...INPUT, ...over });
const unfold = (text: string) => text.replace(/\r\n /g, "");
const line = (text: string, name: string) =>
  unfold(text)
    .split("\r\n")
    .find((l) => l.startsWith(`${name}:`) || l.startsWith(`${name};`));

describe("calendarFile (FEAT-2026-039, rule 12)", () => {
  it("is one event with CRLF lines, a stable UID and the personal link", () => {
    const out = file();
    expect(out.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:")).toBe(true);
    expect(out.endsWith("END:VEVENT\r\nEND:VCALENDAR\r\n")).toBe(true);
    expect(out.replaceAll("\r\n", "")).not.toMatch(/[\r\n]/);
    expect(line(out, "UID")).toBe("UID:0123-wedding@roadmap2yes");
    expect(line(out, "DTSTAMP")).toBe("DTSTAMP:20270501T100000Z");
    expect(line(out, "URL")).toBe(`URL:${INPUT.url}`);
    expect(line(out, "SUMMARY")).toBe("SUMMARY:Matrimonio di Jolanda e Tito");
    expect(line(out, "LOCATION")).toBe("LOCATION:Villa dei Cipressi\\, Via Vecchia 1\\, Fiesole");
  });

  it.each([
    // summer and winter time, and the two nights the clocks change
    ["2027-09-04", "16:30", "20270904T143000Z", "20270904T203000Z"],
    ["2027-12-04", "16:30", "20271204T153000Z", "20271204T213000Z"],
    ["2027-03-28", "16:30", "20270328T143000Z", "20270328T203000Z"],
    ["2027-10-30", "22:00", "20271030T200000Z", "20271031T020000Z"],
    ["2027-10-31", "16:30", "20271031T153000Z", "20271031T213000Z"],
  ])("%s at %s in Italy lasts six hours from %s", (date, time, start, end) => {
    const out = file({ date: date as CalendarInput["date"], time });
    expect(line(out, "DTSTART")).toBe(`DTSTART:${start}`);
    expect(line(out, "DTEND")).toBe(`DTEND:${end}`);
  });

  it("gives the party four hours and its own title", () => {
    const out = file({ event: "party", time: "22:30" });
    expect(line(out, "SUMMARY")).toBe("SUMMARY:Party di Jolanda e Tito");
    expect(line(out, "DTSTART")).toBe("DTSTART:20270904T203000Z");
    expect(line(out, "DTEND")).toBe("DTEND:20270905T003000Z");
  });

  it("without a time is an all-day event, over the end of a month too", () => {
    const out = file({ time: null, date: "2027-09-30" });
    expect(line(out, "DTSTART")).toBe("DTSTART;VALUE=DATE:20270930");
    expect(line(out, "DTEND")).toBe("DTEND;VALUE=DATE:20271001");
  });

  it("escapes what the couple wrote, so it cannot add lines", () => {
    const out = file({ location: ["Villa; A, B\\C\r\nATTENDEE:x\ty"] });
    expect(line(out, "LOCATION")).toBe("LOCATION:Villa\\; A\\, B\\\\C\\nATTENDEE:x y");
    expect(out).not.toContain("\r\nATTENDEE");
  });

  it("folds at 75 octets without cutting a character", () => {
    const venue = "Città è così 🎉 ".repeat(20).trim();
    const out = file({ location: [venue] });
    const encoder = new TextEncoder();
    for (const physical of out.split("\r\n")) {
      expect(encoder.encode(physical).length).toBeLessThanOrEqual(75);
    }
    expect(line(out, "LOCATION")).toBe(`LOCATION:${venue}`);
  });

  it("leaves out what is missing", () => {
    expect(file({ location: [null, "  "] })).not.toContain("LOCATION");
    expect(calendarTitle("wedding", [])).toBe("Matrimonio");
    expect(calendarTitle("party", ["Jolanda"])).toBe("Party di Jolanda");
  });
});
