import { beforeEach, describe, expect, it, vi } from "vitest";

const submit = vi.fn();
const programme = vi.fn();
vi.mock("./public-rpc", () => ({
  rsvpSubmit: (input: unknown) => submit(input),
  rsvpLoadProgramme: (input: unknown) => programme(input),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }),
}));
const NOW = new Date("2027-03-10T10:00:00Z");
vi.mock("@/lib/clock", () => ({ getNow: async () => NOW }));

import { submitRsvp } from "./public-actions";
import { IDLE } from "./public/state";

const TOKEN = "D-nIsgqL5dGbgoSIb9_oamFr3fXgA_dVLTkmc1J0vno";
const A = "00000000-0000-4000-8000-00000000000a";

function form(entries: [string, string][]): FormData {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
}
const yes = form([
  ["p", A],
  [`status:${A}`, "yes"],
  [`note:${A}`, "   "],
  [`seen:${A}`, "2027-03-09T08:00:00.5+00:00"],
]);

beforeEach(() => {
  submit.mockReset();
  programme.mockReset();
  programme.mockResolvedValue(undefined);
});

describe("submitRsvp", () => {
  it.each([
    ["a programme", { moments: [] }],
    ["none", null],
  ])("after a save it brings %s, read for the saved people", async (_, read) => {
    submit.mockResolvedValue({ state: "ok", people: [], changedMeanwhile: [] });
    programme.mockResolvedValue(read);
    const state = await submitRsvp(TOKEN, IDLE, yes);
    expect(state).toStrictEqual({ status: "saved", people: [], changed: [], programme: read });
    expect(programme).toHaveBeenCalledWith({ token: TOKEN, people: [], now: NOW });
  });

  it("a programme that could not be read leaves the key out, and the answers are saved", async () => {
    submit.mockResolvedValue({ state: "ok", people: [], changedMeanwhile: [] });
    expect(await submitRsvp(TOKEN, IDLE, yes)).toStrictEqual({
      status: "saved",
      people: [],
      changed: [],
    });
  });

  it("no programme is read when nothing was saved", async () => {
    for (const state of ["neutral", "retry", "invalid"]) {
      submit.mockResolvedValue({ state });
      await submitRsvp(TOKEN, IDLE, yes);
    }
    expect(programme).not.toHaveBeenCalled();
  });

  it("sends the bound token, the server clock, the proxy IP, a blank note as null and seen_at untouched", async () => {
    submit.mockResolvedValue({ state: "ok", people: [], changedMeanwhile: [A] });
    const state = await submitRsvp(TOKEN, IDLE, yes);
    expect(state).toEqual({ status: "saved", people: [], changed: [A] });
    expect(submit).toHaveBeenCalledWith({
      token: TOKEN,
      ip: "203.0.113.7",
      now: NOW,
      answers: [
        { id: A, status: "yes", diet: [], diet_note: null, seen_at: "2027-03-09T08:00:00.5+00:00" },
      ],
    });
  });

  it("maps a refused late submit to the closed state with the saved people", async () => {
    submit.mockResolvedValue({ state: "closed", deadlineOn: "2027-03-09", people: [] });
    expect(await submitRsvp(TOKEN, IDLE, yes)).toEqual({
      status: "closed",
      people: [],
      deadlineOn: "2027-03-09",
    });
  });

  it("never touches the DB for a malformed token", async () => {
    expect(await submitRsvp("short", IDLE, yes)).toEqual({ status: "unavailable" });
    expect(submit).not.toHaveBeenCalled();
  });

  it("zero or malformed choices: only an empty probe reaches the DB, and a late guest still sees 'closed' (REV-61)", async () => {
    submit.mockResolvedValue({ state: "invalid" });
    const none = await submitRsvp(TOKEN, IDLE, form([["p", A]]));
    expect(none).toMatchObject({ status: "error", kind: "none" });
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ answers: [] }));
    submit.mockResolvedValue({
      state: "closed",
      deadlineOn: "2027-03-09",
      people: [
        {
          id: A,
          first_name: "Anna",
          last_name: null,
          category: "adult",
          status: "yes",
          diet: ["vegan"],
          diet_note: "secret note",
          answered_at: "2027-03-01T10:00:00+00:00",
        },
      ],
    });
    const late = await submitRsvp(TOKEN, IDLE, form([["p", A]]));
    expect(late).toMatchObject({ status: "closed", deadlineOn: "2027-03-09" });
    // SEC-20: the free note and the timestamp never reach the closed view.
    expect(JSON.stringify(late)).not.toContain("secret note");
    expect(JSON.stringify(late)).not.toContain("2027-03-01");
    submit.mockResolvedValue({ state: "neutral" });
    expect(await submitRsvp(TOKEN, IDLE, form([["p", A]]))).toEqual({ status: "unavailable" });
  });

  it.each([
    [{ state: "neutral" }, { status: "unavailable" }],
    [
      { state: "blocked", retryAfterSeconds: 60 },
      { status: "error", kind: "blocked" },
    ],
    [{ state: "invalid" }, { status: "error", kind: "invalid" }],
    [{ state: "retry" }, { status: "error", kind: "save" }],
  ])("maps %j", async (result, expected) => {
    submit.mockResolvedValue(result);
    expect(await submitRsvp(TOKEN, IDLE, yes)).toMatchObject(expected);
  });

  it("validates its arguments at runtime and ignores a token field in the form (REV-116)", async () => {
    const bad = [
      [["x".repeat(43)], yes],
      [{ toString: 1 }, yes],
      [TOKEN, { getAll: () => [] }],
      [TOKEN, null],
    ] as unknown as [string, FormData][];
    for (const [token, data] of bad) {
      expect(await submitRsvp(token, IDLE, data)).toEqual({ status: "unavailable" });
    }
    expect(submit).not.toHaveBeenCalled();

    submit.mockResolvedValue({ state: "ok", people: [], changedMeanwhile: [] });
    const other = "Z".repeat(43);
    const withField = new FormData();
    for (const [k, v] of [
      ["token", other],
      ["p", A],
      [`status:${A}`, "yes"],
    ])
      withField.append(k!, v!);
    await submitRsvp(TOKEN, IDLE, withField);
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ token: TOKEN }));
  });

  it("keeps the submitted choices on an error and returns nothing but codes", async () => {
    submit.mockResolvedValue({ state: "blocked", retryAfterSeconds: 60 });
    const state = await submitRsvp(TOKEN, IDLE, yes);
    expect(state).toMatchObject({ values: { [A]: { status: "yes" } } });
    expect(JSON.stringify(state)).not.toContain(TOKEN);
  });
});
