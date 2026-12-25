import { describe, expect, it } from "vitest";
import { countdown } from "@/domain/home";
import {
  buildSteps,
  heroView,
  needsRegister,
  periodText,
  taskProgress,
  weekdayDate,
  quietMessage,
  reconcileVisit,
  SESSION_GAP_MS,
  showWelcome,
  stepView,
  type HomeTask,
  type StateRow,
} from "./model";
import type { ReferenceData } from "./types";

const TODAY = "2026-11-24";
const NOW = Date.parse("2026-11-24T10:00:00Z");

const row = (over: Partial<StateRow> = {}): StateRow => ({
  last_seen_at: null,
  previous_seen_at: null,
  welcome_dismissed_at: null,
  ...over,
});

const task = (over: Partial<HomeTask> & { id: string }): HomeTask => ({
  title: `Compito ${over.id}`,
  status: "todo",
  dueDate: null,
  dueOverridden: false,
  source: "user",
  templateKey: null,
  templateVersion: null,
  category: null,
  deleted: false,
  assignee: "both",
  ...over,
});

describe("visit registration (AC41)", () => {
  it("registers when there is no state or no last visit", () => {
    expect(needsRegister(null, NOW)).toBe(true);
    expect(needsRegister(row(), NOW)).toBe(true);
  });

  it("does not register again inside the same session (a reload keeps the news)", () => {
    const last = new Date(NOW - SESSION_GAP_MS + 1000).toISOString();
    expect(needsRegister(row({ last_seen_at: last }), NOW)).toBe(false);
  });

  it("registers again once the gap has passed", () => {
    const last = new Date(NOW - SESSION_GAP_MS).toISOString();
    expect(needsRegister(row({ last_seen_at: last }), NOW)).toBe(true);
  });

  it("keeps the database answer when nobody else registered in between", () => {
    const before = row({ last_seen_at: "2026-11-20T08:00:00+00:00" });
    const after = row({
      last_seen_at: "2026-11-24T10:00:00+00:00",
      previous_seen_at: "2026-11-20T08:00:00.000000+00:00",
    });
    expect(reconcileVisit(before, after).previousSeenAt).toBe("2026-11-20T08:00:00.000000+00:00");
  });

  it("recovers the real previous session when a concurrent request registered first", () => {
    const before = row({ last_seen_at: "2026-11-20T08:00:00+00:00" });
    const after = row({
      last_seen_at: "2026-11-24T10:00:01+00:00",
      previous_seen_at: "2026-11-24T10:00:00+00:00", // the other request's "now"
    });
    expect(reconcileVisit(before, after).previousSeenAt).toBe("2026-11-20T08:00:00+00:00");
  });

  it("a first visit stays a first visit even if a concurrent request registered first", () => {
    const after = row({
      last_seen_at: "2026-11-24T10:00:01+00:00",
      previous_seen_at: "2026-11-24T10:00:00+00:00",
    });
    expect(reconcileVisit(null, after).previousSeenAt).toBeNull();
    expect(reconcileVisit(row(), after).previousSeenAt).toBeNull();
  });

  it("the welcome card is for partner B on a first visit, until closed", () => {
    const first = { previousSeenAt: null, welcomeDismissedAt: null };
    expect(showWelcome(first, "B")).toBe(true);
    expect(showWelcome(first, "A")).toBe(false);
    expect(showWelcome({ ...first, welcomeDismissedAt: "2026-11-24T10:00:00Z" }, "B")).toBe(false);
    expect(showWelcome({ ...first, previousSeenAt: "2026-11-20T08:00:00Z" }, "B")).toBe(false);
  });
});

describe("Prossimo passo, per person (design §3.3)", () => {
  const tasks = [
    task({ id: "a", assignee: "A", dueDate: "2026-11-30" }),
    task({ id: "b", assignee: "B", dueDate: "2026-11-26" }),
    task({ id: "c", assignee: "both", dueDate: "2026-12-05" }),
    task({ id: "d", assignee: "B", dueDate: "2026-11-27", deleted: true }),
  ];

  it("by default keeps only the viewer's and the shared tasks", () => {
    const steps = buildSteps({ openDecisions: [], tasks, payments: [], mySlot: "A", today: TODAY });
    expect(steps.mine.primary?.id).toBe("a");
    expect(steps.mine.secondary.map((s) => s.id)).toEqual(["c"]);
  });

  it("with the switch it adds the partner's, never the deleted ones", () => {
    const steps = buildSteps({ openDecisions: [], tasks, payments: [], mySlot: "A", today: TODAY });
    expect(steps.all.primary?.id).toBe("b");
    expect(steps.all.secondary.map((s) => s.id)).toEqual(["a", "c"]);
    expect(steps.hasPartnerTasks).toBe(true);
  });

  it("the switch is not offered when the partner has nothing open", () => {
    const steps = buildSteps({
      openDecisions: [],
      tasks: tasks.filter((t) => t.assignee !== "B"),
      payments: [],
      mySlot: "A",
      today: TODAY,
    });
    expect(steps.hasPartnerTasks).toBe(false);
  });

  it("lists the live tasks the app has closed, whoever they are of (FEAT-2026-036)", () => {
    const closed = { status: "done", autoDone: true } as const;
    const steps = buildSteps({
      openDecisions: [],
      tasks: [
        ...tasks,
        { ...task({ id: "e", assignee: "B", dueDate: "2026-11-26" }), ...closed },
        { ...task({ id: "f", dueDate: null, deleted: true }), ...closed },
        task({ id: "g", status: "done", dueDate: null }),
      ],
      payments: [],
      mySlot: "A",
      today: TODAY,
    });
    expect(steps.closedByApp).toEqual(["e"]);
  });

  it("an open decision leads, then the payments due within 14 days", () => {
    const steps = buildSteps({
      openDecisions: [{ id: "dec", kind: "date", title: "Scegli la data" }],
      tasks: [],
      payments: [{ id: "p", title: "Acconto catering", dueDate: "2026-12-01" }],
      mySlot: "A",
      today: TODAY,
    });
    expect(steps.mine.primary).toMatchObject({ kind: "decision", decisionKind: "date" });
    expect(steps.mine.secondary).toMatchObject([{ kind: "payment", id: "p" }]);
  });
});

describe("quiet message", () => {
  it("names the next task beyond the 30-day window, in weeks and with its date", () => {
    const later = task({ id: "x", title: "Prenotare il fotografo", dueDate: "2027-01-05" });
    expect(quietMessage([later], TODAY)).toBe(
      "Il prossimo passo è «Prenotare il fotografo», tra 6 settimane: entro il 5 gen 2027.",
    );
  });

  it("is empty when there is nothing ahead", () => {
    expect(quietMessage([], TODAY)).toBe("");
  });
});

describe("step view", () => {
  it("links a decision to its page and a payment to the budget; neither can be marked done", () => {
    expect(
      stepView({ kind: "decision", id: "1", title: "Scegli la data", decisionKind: "date" }, TODAY),
    ).toMatchObject({ href: "/scelte/date", task: null });
    expect(
      stepView(
        { kind: "decision", id: "2", title: "Scegli la location", decisionKind: "location" },
        TODAY,
      ).href,
    ).toBe("/scelte/location");
    const payment = { kind: "payment", id: "3", title: "Acconto", dueDate: "2026-12-01" } as const;
    expect(stepView({ ...payment, overdue: false }, TODAY)).toMatchObject({
      href: "/budget",
      detail: "Da pagare entro il 1 dicembre",
      task: null,
      late: false,
    });
    expect(stepView({ ...payment, overdue: true, amountCents: 500000 }, TODAY)).toMatchObject({
      detail: "€\u00a05.000 scaduto il 1 dicembre",
      late: true,
    });
  });

  it("a task opens itself in the Percorso, carries its version and says when it is due", () => {
    const soon = { kind: "upcoming-task", id: "4", title: "T", dueDate: "2026-11-25" } as const;
    expect(stepView({ ...soon, version: 3 }, TODAY)).toMatchObject({
      href: "/percorso?compito=4",
      task: { id: "4", version: 3 },
      detail: "Entro il 25 novembre (domani)",
    });
    expect(
      stepView({ kind: "overdue-task", id: "5", title: "T", dueDate: "2025-09-03" }, TODAY),
    ).toMatchObject({ late: true, detail: "In ritardo dal 3 settembre 2025" });
  });
});

describe("tasks of the ring", () => {
  it("counts the live tasks of both, the done ones and the late ones", () => {
    const tasks = [
      task({ id: "a", status: "done" }),
      task({ id: "b", assignee: "B", dueDate: "2026-11-01" }),
      task({ id: "c", dueDate: "2027-01-01" }),
      task({ id: "d", deleted: true }),
    ];
    expect(taskProgress(tasks, TODAY)).toEqual({ done: 1, total: 3, overdue: 1 });
  });
});

describe("header (design §6)", () => {
  const reference = (date: string, over: Partial<ReferenceData> = {}, status = "definitive") => ({
    value: countdown(
      {
        scenarioId: "s",
        date,
        isPeriod: false,
        status: status as "definitive" | "provisional",
        source: "automatic",
      },
      TODAY,
    ),
    setBy: null,
    locationName: null,
    ...over,
  });

  it("a chosen date: the days, the weekday, the whole sentence for screen readers", () => {
    expect(heroView(reference("2027-09-03"))).toMatchObject({
      state: "countdown",
      headline: "283",
      unit: "giorni al sì",
      line: "venerdì 3 settembre 2027",
      tag: null,
      label: "Mancano 283 giorni al sì, venerdì 3 settembre 2027",
    });
  });

  it("one day to go is singular", () => {
    expect(heroView(reference("2026-11-25"))).toMatchObject({
      headline: "1",
      unit: "giorno al sì",
      label: "Manca 1 giorno al sì, mercoledì 25 novembre 2026",
    });
  });

  it("four figures", () => {
    expect(heroView(reference("2030-05-01")).headline).toBe("1254");
  });

  it("a provisional date says so, with the linked place and who chose it", () => {
    const view = heroView(
      reference("2027-09-03", { locationName: "Mamma Rosa", setBy: "Tito" }, "provisional"),
    );
    expect(view).toMatchObject({
      unit: "giorni, se fosse",
      line: "il 3 settembre 2027",
      tag: "Data provvisoria · Mamma Rosa · scelta da Tito",
    });
  });

  it("a period", () => {
    const period = { from: "2028-05-01", to: "2028-06-30" };
    expect(heroView(reference("2028-05-01", { period }, "provisional")).line).toBe(
      "Tra maggio e giugno 2028",
    );
    expect(periodText("2027-12-01", "2028-01-31")).toBe("Tra dicembre 2027 e gennaio 2028");
    expect(periodText("2028-06-01", "2028-06-30")).toBe("A giugno 2028");
  });

  it("no date, a provisional date already past, the day, and after", () => {
    const none = { value: { kind: "none" }, setBy: null, locationName: null } as const;
    expect(heroView(none)).toMatchObject({
      state: "none",
      headline: "Quando vi sposate?",
      unit: null,
    });
    expect(heroView(reference("2026-09-03", {}, "provisional"))).toMatchObject({
      state: "expired",
      headline: "Scegliete una nuova data",
      line: "Il 3 settembre 2026 è passato.",
    });
    expect(heroView(reference(TODAY))).toMatchObject({ state: "today", headline: "Oggi sposi" });
    expect(heroView(reference("2026-11-12"))).toMatchObject({
      state: "after",
      headline: "12",
      unit: "giorni da sposi",
    });
  });

  it("a provisional date of today is not the wedding day (REV-2)", () => {
    const view = heroView(reference(TODAY, {}, "provisional"));
    expect(view).toMatchObject({
      state: "countdown",
      headline: "Sarebbe oggi",
      unit: null,
      line: "Se fosse il 24 novembre 2026",
      tag: "Data provvisoria",
    });
  });

  it.each([
    ["the day before", "2026-11-25", "2026-12-31", "countdown", "1"],
    ["the first day", TODAY, "2026-12-31", "period", "Siete nel periodo che avevate in mente"],
    ["the last day", "2026-11-01", TODAY, "period", "Siete nel periodo che avevate in mente"],
    ["the day after", "2026-11-01", "2026-11-23", "expired", "Scegliete una nuova data"],
  ])("a period, %s", (_edge, from, to, state, headline) => {
    const view = heroView(reference(from, { period: { from, to } }, "provisional"));
    expect(view).toMatchObject({ state, headline });
    if (state === "period") {
      expect(view.line).toBe("Scegliete il giorno, così le scadenze si calcolano su quello.");
    }
    if (state === "expired") expect(view.line).toBe("Il periodo che avevate in mente è passato.");
  });

  it("counts whole days across the clock change", () => {
    const value = countdown(
      {
        scenarioId: "s",
        date: "2027-03-29",
        isPeriod: false,
        status: "definitive",
        source: "chosen",
      },
      "2027-03-27",
    );
    expect(heroView({ value, setBy: null, locationName: null }).headline).toBe("2");
    expect(weekdayDate("2027-03-28")).toBe("domenica 28 marzo 2027");
  });
});
