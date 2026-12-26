import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { countdown } from "@/domain/home";
import type { HomeData } from "./types";

const reads = vi.hoisted(() => ({
  loadPeople: vi.fn(),
  loadMoney: vi.fn(),
  loadInvitesTile: vi.fn(),
  loadDay: vi.fn(),
  loadToThank: vi.fn(),
  answersOf: vi.fn(() => ({ total: 0, yes: 0, no: 0, pending: 0, latest: [] })),
}));
vi.mock("./box-data", () => reads);
vi.mock("./actions", () => ({ dismissWelcomeAction: vi.fn() }));
vi.mock("@/features/timeline/actions", () => ({ setTaskStatusAction: vi.fn() }));
vi.mock("@/features/invites/public/InviteCard", () => ({ InviteCard: () => null }));

import {
  AnswersTileSection,
  DaySection,
  InvitesTileSection,
  MoneyRingSection,
  MoneyTileSection,
  ThanksSection,
} from "./sections";
import { SectionError } from "./SectionError";
import { slotsOf } from "./slots";

const TODAY = "2026-11-24";
const NOW = new Date(`${TODAY}T10:00:00Z`);
const db = {} as never;

const ALL = {
  readTasks: true,
  writeTasks: true,
  readBudget: true,
  readGuests: true,
  readGifts: true,
  invite: true,
};

function home(
  date: string | null,
  status: "provisional" | "definitive" = "definitive",
  access: Partial<typeof ALL> = {},
): HomeData {
  return {
    access: { ...ALL, ...access },
    reference: {
      ok: true,
      data: {
        value: date
          ? countdown(
              { scenarioId: "s", date, isPeriod: false, status, source: "automatic" },
              TODAY,
            )
          : { kind: "none" },
        setBy: null,
        locationName: null,
      },
    },
    steps: { ok: false },
    payments: { ok: false },
    inviteNames: { first: "Tito", second: "Jolanda" },
  } as unknown as HomeData;
}

/** The components drawn in a slot, whatever wraps them. */
function drawn(node: ReactNode): unknown[] {
  if (Array.isArray(node)) return node.flatMap(drawn);
  if (!isValidElement(node)) return [];
  const element = node as ReactElement<{ children?: ReactNode }>;
  const nested = drawn(element.props.children);
  return typeof element.type === "function" ? [element.type, ...nested] : nested;
}
const names = (node: ReactNode) => drawn(node).map((type) => (type as { name: string }).name);

beforeEach(() => {
  for (const read of Object.values(reads)) read.mockClear();
  reads.loadPeople.mockResolvedValue({});
  reads.loadMoney.mockResolvedValue({});
});

describe("which boxes (REV-8)", () => {
  it("a normal day: three rings and three tiles", () => {
    const slots = slotsOf(db, home("2027-09-03"), NOW);
    expect(Object.keys(slots).sort()).toEqual(["rings", "tiles"]);
    expect(names(slots.rings)).toEqual([
      "AnswersRingSection",
      "MoneyRingSection",
      "SectionError", // the tasks could not be read
    ]);
    expect(names(slots.tiles)).toEqual([
      "AnswersTileSection",
      "MoneyTileSection",
      "InvitesTileSection",
    ]);
  });

  it("without a permission the box is not there and nothing is read for it", () => {
    const slots = slotsOf(db, home("2027-09-03", "definitive", { readGuests: false }), NOW);
    expect(names(slots.rings)).toEqual(["MoneyRingSection", "SectionError"]);
    expect(names(slots.tiles)).toEqual(["MoneyTileSection"]);
    expect(reads.loadPeople).not.toHaveBeenCalled();
    reads.loadMoney.mockClear();
    const none = slotsOf(
      db,
      home("2027-09-03", "definitive", {
        readGuests: false,
        readBudget: false,
        readTasks: false,
      }),
      NOW,
    );
    expect(none).toEqual({});
    expect(reads.loadMoney).not.toHaveBeenCalled();
  });

  it("no date: rings only", () => {
    expect(Object.keys(slotsOf(db, home(null), NOW))).toEqual(["rings"]);
  });

  it("the wedding day is a chosen date: a provisional one keeps rings and tiles", () => {
    expect(Object.keys(slotsOf(db, home(TODAY), NOW))).toEqual(["day"]);
    expect(names(slotsOf(db, home(TODAY), NOW).day)).toEqual([DaySection.name]);
    expect(Object.keys(slotsOf(db, home(TODAY, "provisional"), NOW)).sort()).toEqual([
      "rings",
      "tiles",
    ]);
  });

  it("after: only who to thank, for who can read the gifts", () => {
    expect(names(slotsOf(db, home("2026-11-01"), NOW).thanks)).toEqual([ThanksSection.name]);
    expect(slotsOf(db, home("2026-11-01", "definitive", { readGifts: false }), NOW)).toEqual({});
    expect(reads.loadPeople).not.toHaveBeenCalled();
  });
});

const PAID = {
  upcoming: [],
  open: [],
  budgetDefined: true,
  ledger: { paid: 0, remaining: 0, items: [] },
};

describe("a box that fails (REV-8)", () => {
  const broken = () => {
    const promise = Promise.reject(new Error("boom"));
    promise.catch(() => undefined);
    return promise;
  };

  it("shows its own error", async () => {
    reads.loadInvitesTile.mockRejectedValue(new Error("boom"));
    reads.loadToThank.mockRejectedValue(new Error("boom"));
    for (const [section, title] of [
      [AnswersTileSection({ people: broken() as never }), "Non riesco a mostrarti le risposte"],
      [MoneyTileSection({ money: broken(), payments: PAID }), "Non riesco a mostrarti i soldi"],
      [MoneyRingSection({ money: broken(), payments: PAID }), "Soldi"],
      // without what is committed the figure could be wrong: an error, never a number
      [
        MoneyTileSection({ money: Promise.resolve({} as never), payments: null }),
        "Non riesco a mostrarti i soldi",
      ],
      [MoneyRingSection({ money: Promise.resolve({} as never), payments: null }), "Soldi"],
      [
        InvitesTileSection({
          db,
          people: Promise.resolve({} as never),
          couple: { first: null, second: null },
        }),
        "Non riesco a mostrarti gli inviti",
      ],
      [ThanksSection({ db }), "Non riesco a mostrarti i regali"],
    ] as const) {
      const element = (await section) as ReactElement<{ title: string }>;
      expect(element.type).toBe(SectionError);
      expect(element.props.title).toBe(title);
    }
  });

  it("but a service that is down is not hidden", async () => {
    reads.loadToThank.mockRejectedValue(new TypeError("fetch failed"));
    await expect(ThanksSection({ db })).rejects.toThrow("fetch failed");
  });
});

describe("breakpoints (REV-6)", () => {
  it("follow md: and lg: in rem, so a bigger browser font keeps them together", () => {
    for (const file of ["../../app/globals.css", "hero.module.css"]) {
      const css = readFileSync(join(__dirname, file), "utf8");
      expect(css.match(/@media[^{]*\b(768|1024)px/g), file).toBeNull();
      expect(css, file).toMatch(/@media[^{]*48rem/);
    }
  });
});
