import { describe, expect, it } from "vitest";
import {
  atStart,
  initialQueue,
  queueInput,
  reduceQueue,
  remaining,
  skippedCount,
  upcoming,
  type QueueAction,
  type QueueState,
} from "./queue";
import type { Recipient, RsvpLink, RsvpSnapshot } from "./view";

const run = (state: QueueState<string>, ...actions: QueueAction<string>[]) =>
  actions.reduce(reduceQueue<string>, state);
const NOW = new Date("2027-06-01T10:00:00Z");

describe("queue reducer (AC13, BR10, DES-86)", () => {
  const start = initialQueue<string>(["a", "b", "c", "d"]);

  it("starts at the first one with M fixed", () => {
    expect(start.current).toBe("a");
    expect(start.total).toBe(4);
    expect(remaining(start)).toBe(4);
    expect(upcoming(start)).toBe("b");
  });

  it("mark advances; the strip keeps its target; M never moves", () => {
    const s = run(start, { type: "mark", id: "a", undo: "u-a" });
    expect(s.current).toBe("b");
    expect(s.last).toEqual({ id: "a", undo: "u-a" });
    expect([s.total, remaining(s)]).toEqual([4, 3]);
    // A refresh changes nothing here: the reducer never sees the snapshot.
    const s2 = run(s, { type: "mark", id: "b", undo: "u-b" });
    expect(s2.last?.id).toBe("b"); // the strip is replaced by the next mark
    expect(s2.current).toBe("c");
  });

  it("undo goes back to the undone recipient and gives N back", () => {
    let s = run(start, { type: "mark", id: "a", undo: "x" }, { type: "mark", id: "b", undo: "y" });
    s = run(s, { type: "undo", id: "a" });
    expect(s.current).toBe("a");
    expect(s.last?.id).toBe("b"); // the strip belongs to the latest mark, not to the undone one
    expect(run(s, { type: "undo", id: "b" }).last).toBeNull();
    expect(remaining(s)).toBe(3);
    // marking a again moves on to the next pending one, not back to b
    expect(run(s, { type: "mark", id: "a", undo: "z" }).current).toBe("c");
  });

  it("undo of something not marked is ignored", () => {
    expect(run(start, { type: "undo", id: "c" })).toBe(start);
  });

  it("skip keeps N, goes on, and the skipped ones wait for the restart", () => {
    let s = run(start, { type: "skip" });
    expect([s.current, remaining(s), skippedCount(s)]).toEqual(["b", 4, 1]);
    s = run(s, { type: "mark", id: "b", undo: "u" }, { type: "skip" }, { type: "skip" });
    expect(s.current).toBeNull(); // end: a, c, d skipped, b marked
    expect([remaining(s), skippedCount(s)]).toEqual([3, 3]);
    s = run(s, { type: "restart" });
    expect(s.current).toBe("a");
    expect([s.total, remaining(s), skippedCount(s)]).toEqual([4, 3, 0]);
    expect(s.last?.id).toBe("b"); // the strip survives the restart
  });

  it("mark -> refresh -> undo -> skip -> restart on one fixed list", () => {
    let s = run(start, { type: "mark", id: "a", undo: "u" }); // mark; refresh is a no-op
    s = run(s, { type: "undo", id: "a" }, { type: "skip" }); // a skipped after the undo
    expect(s.current).toBe("b");
    s = run(s, { type: "mark", id: "b", undo: "v" }, { type: "mark", id: "c", undo: "w" });
    s = run(s, { type: "mark", id: "d", undo: "x" });
    expect(s.current).toBeNull();
    expect([remaining(s), skippedCount(s), s.total]).toEqual([1, 1, 4]);
    expect(run(s, { type: "restart" }).current).toBe("a");
  });

  it("drop skips a recipient whose link stopped working, and says who", () => {
    const s = run(start, { type: "drop", id: "a" });
    expect([s.current, s.dropped, remaining(s), s.total]).toEqual(["b", "a", 3, 4]);
    expect(run(s, { type: "skip" }).dropped).toBeNull();
    expect(run(s, { type: "restart" }).status["a"]).toBe("dropped");
  });

  it("unsent (the phone says late that nothing left): waits with the skipped, nobody else moves", () => {
    const sent = run(start, { type: "mark", id: "a", undo: "x" });
    const s = run(sent, { type: "unsent", id: "a" });
    expect([s.current, s.last, s.dropped, s.seq]).toEqual(["b", null, "a", sent.seq]);
    expect([remaining(s), skippedCount(s)]).toEqual([4, 1]);
    expect(run(s, { type: "restart" }).current).toBe("a");
    // of an older one: the strip of the latest stays
    const two = run(sent, { type: "mark", id: "b", undo: "y" }, { type: "unsent", id: "a" });
    expect([two.current, two.last?.id]).toEqual(["c", "b"]);
    expect(run(start, { type: "unsent", id: "a" })).toBe(start);
  });

  it("a mark that comes when it is not on screen any more counts and moves nobody", () => {
    const s = run(start, { type: "skip" }, { type: "mark", id: "a", undo: "x" });
    expect([s.current, s.last?.id, remaining(s)]).toEqual(["b", "a", 3]);
  });

  it("atStart: until somebody has been dealt with, and again after the only undo", () => {
    expect(atStart(start)).toBe(true);
    const sent = run(start, { type: "mark", id: "a", undo: "x" });
    expect(atStart(sent)).toBe(false);
    expect(atStart(run(sent, { type: "undo", id: "a" }))).toBe(true);
    expect(atStart(run(start, { type: "skip" }))).toBe(false);
    expect(atStart(initialQueue<string>([]))).toBe(false);
  });

  it("an empty list has nobody", () => {
    const s = initialQueue<string>([]);
    expect([s.current, s.total, upcoming(s)]).toEqual([null, 0, null]);
  });
});

describe("queueInput (D11)", () => {
  const rec = (id: string, memberIds = [id]): Recipient => ({
    kind: "guest",
    id,
    name: id,
    memberIds,
  });
  const link = (id: string, extra: Partial<RsvpLink>): RsvpLink => ({
    id: `l-${id}`,
    groupId: null,
    guestId: id,
    working: true,
    revokedAt: null,
    sharedAt: null,
    createdAt: "2027-01-01T00:00:00Z",
    ...extra,
  });
  const snapshot = (extra: Partial<RsvpSnapshot>): RsvpSnapshot => ({
    expiresOn: "2027-10-03",
    links: [],
    resendGuestIds: [],
    responses: [],
    ...extra,
  });

  it("puts 'Da rimandare' in missing, 'Da condividere' in ready, 'Condiviso' nowhere", () => {
    const out = queueInput(
      [rec("a"), rec("b"), rec("c"), rec("d")],
      snapshot({
        links: [link("a", {}), link("b", { sharedAt: "2027-05-01T00:00:00Z" })],
        resendGuestIds: ["c"],
      }),
      NOW,
    );
    expect(out.ready.map((r) => r.id)).toEqual(["a"]);
    expect(out.missing.map((r) => r.id)).toEqual(["c", "d"]);
    expect(out.resendIds).toEqual(["c"]);
    expect(out.expired).toBe(false);
  });

  it("flags expiry and offers nothing", () => {
    const out = queueInput(
      [rec("a")],
      snapshot({ expiresOn: "2027-05-01", links: [link("a", {})] }),
      NOW,
    );
    expect(out).toMatchObject({ expired: true, ready: [], missing: [] });
  });
});
