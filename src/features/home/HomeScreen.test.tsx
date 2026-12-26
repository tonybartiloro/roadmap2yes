// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { countdown } from "@/domain/home";
import { buildSteps } from "./model";
import type { HomeData, ReferenceData, StepsData } from "./types";

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/" }));

const actions = vi.hoisted(() => ({ dismissWelcomeAction: vi.fn() }));
vi.mock("./actions", () => actions);
const timeline = vi.hoisted(() => ({ setTaskStatusAction: vi.fn() }));
vi.mock("@/features/timeline/actions", () => timeline);

type ToastOptions = { action?: { label: string; onClick: () => void } };
const toast = vi.hoisted(() =>
  Object.assign(vi.fn<(message: string, options?: ToastOptions) => void>(), { error: vi.fn() }),
);
vi.mock("sonner", () => ({ toast }));
vi.mock("@/features/photos/settings/QrImage", () => ({ QrImage: () => null, saveQr: vi.fn() }));

import { HomeScreen } from "./HomeScreen";
import { CONFLICT, SAVE_FAILED } from "./TodoCard";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const TODAY = "2026-11-24";

const reference = (
  date = "2027-09-03",
  status: "provisional" | "definitive" = "definitive",
  extra: Partial<ReferenceData> = {},
) => ({
  ok: true as const,
  data: {
    value: countdown(
      { scenarioId: "s1", date, isPeriod: false, status, source: "automatic" },
      TODAY,
    ),
    setBy: null,
    locationName: null,
    ...extra,
  },
});
const NO_DATE = {
  ok: true as const,
  data: { value: { kind: "none" as const }, setBy: null, locationName: null },
};

const steps = (
  over: Partial<Parameters<typeof buildSteps>[0]> = {},
  extra: Partial<StepsData> = {},
): { ok: true; data: StepsData } => ({
  ok: true,
  data: {
    ...buildSteps({
      openDecisions: [],
      tasks: [],
      payments: [],
      mySlot: "A",
      today: TODAY,
      ...over,
    }),
    ...extra,
  },
});

const task = (
  id: string,
  title: string,
  dueDate: string,
  assignee: "A" | "B" | "both" = "both",
) => ({
  id,
  title,
  status: "todo" as const,
  dueDate,
  dueOverridden: false,
  source: "user" as const,
  templateKey: null,
  templateVersion: null,
  category: null,
  deleted: false,
  assignee,
  version: 2,
});

const ALL = {
  readTasks: true,
  writeTasks: true,
  readBudget: true,
  readGuests: true,
  readGifts: true,
  invite: true,
};

const PAYMENT = {
  paymentId: "p1",
  itemId: "i1",
  itemDescription: "Banchetto",
  categoryId: "c1",
  categoryName: "Catering",
  amountCents: 150000,
  dueDate: "2026-12-01",
  daysUntil: 7,
  overdue: false,
};

function makeHome(over: Partial<HomeData> = {}): HomeData {
  return {
    userId: "u1",
    mySlot: "A",
    myName: "Tito",
    partnerName: "Jolanda",
    coupleName: "Jolanda & Tito",
    inviteNames: { first: "Tito", second: "Jolanda" },
    partnerJoined: true,
    access: ALL,
    today: TODAY,
    visit: { previousSeenAt: "2026-11-20T08:00:00Z", welcomeDismissedAt: null },
    reference: reference(),
    steps: steps(),
    payments: {
      ok: true,
      data: { upcoming: [], open: [], budgetDefined: true, committed: { paid: 0, remaining: 0 } },
    },
    news: { ok: true, data: [] },
    ...over,
  };
}

const slots = {
  rings: <p>anelli</p>,
  tiles: <p>riquadri</p>,
  day: <p>la giornata</p>,
  thanks: <p>i ringraziamenti</p>,
};

const show = (over: Partial<HomeData> = {}, email: "off" | "fault" | null = null) =>
  render(<HomeScreen data={makeHome(over)} email={email} slots={slots} />);

const todo = () => screen.getByRole("region", { name: "Da fare adesso" });
const fatto = () => screen.getByRole<HTMLButtonElement>("button", { name: "Fatto" });

beforeEach(() => {
  window.localStorage.clear();
  vi.clearAllMocks();
});
afterEach(cleanup);

describe("header states (design §6)", () => {
  it("the names are the title; the count is one link to the date, read in one go", () => {
    show();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Jolanda & Tito");
    const link = screen.getByRole("link", {
      name: "Mancano 283 giorni al sì, venerdì 3 settembre 2027",
    });
    expect(link.getAttribute("href")).toBe("/scelte/date");
    expect(screen.getByRole("link", { name: "Aiuto" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "roadmap2yes, home" })).toBeTruthy();
    expect(screen.getByText("anelli")).toBeTruthy();
    expect(screen.getByText("riquadri")).toBeTruthy();
  });

  it("long names stay whole", () => {
    show({ coupleName: "Massimiliano & Maria Francesca" });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Massimiliano & Maria Francesca",
    );
  });

  it("a long sentence is set smaller than a short one (QA-3)", () => {
    const period = { from: "2026-11-01", to: "2026-12-31" };
    show({ reference: reference(period.from, "provisional", { period }) });
    const long = screen.getByText("Siete nel periodo che avevate in mente");
    expect(long.getAttribute("data-long")).toBe("");
    cleanup();
    show({ reference: NO_DATE });
    expect(screen.getByText("Quando vi sposate?").getAttribute("data-long")).toBeNull();
  });

  it("1254 days take the narrow figures", () => {
    show({ reference: reference("2030-05-01") });
    expect(screen.getByText("1254").getAttribute("data-long")).toBe("");
  });

  it("a provisional date says 'se fosse' and 'Data provvisoria'", () => {
    show({ reference: reference("2027-09-03", "provisional") });
    expect(screen.getByText("giorni, se fosse")).toBeTruthy();
    expect(screen.getByText("Data provvisoria")).toBeTruthy();
  });

  it("no date: it asks for it once, and the boxes are the rings on every screen", () => {
    show({ reference: NO_DATE });
    expect(screen.getByText("Quando vi sposate?")).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Scegli la data" })).toHaveLength(1);
    expect(screen.queryByText("riquadri")).toBeNull();
    expect(screen.getByText("anelli").parentElement!.className).not.toContain("lg:hidden");
  });

  it("a provisional date already past asks for a new one", () => {
    show({ reference: reference("2026-09-03", "provisional") });
    expect(screen.getByText("Il 3 settembre 2026 è passato.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Scegli la data" }).getAttribute("href")).toBe(
      "/scelte/date",
    );
  });

  it("the wedding day: only the day's card, no tasks, rings or notices", () => {
    show({ reference: reference(TODAY), partnerJoined: false }, "off");
    expect(screen.getByText("Oggi sposi")).toBeTruthy();
    expect(screen.getByText("la giornata")).toBeTruthy();
    for (const text of ["anelli", "riquadri"]) expect(screen.queryByText(text)).toBeNull();
    expect(screen.queryByRole("region", { name: "Da fare adesso" })).toBeNull();
    expect(screen.queryByText(/email/i)).toBeNull();
    expect(screen.queryByRole("link", { name: /Invita/ })).toBeNull();
  });

  it("a provisional date of today keeps 'Da fare adesso' and the boxes (REV-2)", () => {
    show({ reference: reference(TODAY, "provisional") });
    expect(screen.queryByText("Oggi sposi")).toBeNull();
    expect(screen.getByText("Sarebbe oggi")).toBeTruthy();
    expect(screen.queryByText("la giornata")).toBeNull();
    expect(screen.getByText("anelli")).toBeTruthy();
    expect(todo()).toBeTruthy();
  });

  it("inside the period: it asks for the day, 'Da fare adesso' and the boxes stay", () => {
    const period = { from: "2026-11-01", to: "2026-12-31" };
    show({ reference: reference(period.from, "provisional", { period }) });
    expect(screen.getByText("Siete nel periodo che avevate in mente")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Scegli la data" }).getAttribute("href")).toBe(
      "/scelte/date",
    );
    expect(screen.getByText("anelli")).toBeTruthy();
    expect(screen.getByText("riquadri")).toBeTruthy();
    expect(todo()).toBeTruthy();
  });

  it("after: days as spouses, who to thank, and only what is still to pay", () => {
    show({
      reference: reference("2026-11-12"),
      payments: {
        ok: true,
        data: {
          upcoming: [],
          open: [PAYMENT],
          budgetDefined: true,
          committed: { paid: 0, remaining: 0 },
        },
      },
    });
    expect(screen.getByText("giorni da sposi")).toBeTruthy();
    expect(screen.getByText("i ringraziamenti")).toBeTruthy();
    const open = screen.getByRole("region", { name: "Ancora da pagare" });
    expect(within(open).getByText("Banchetto")).toBeTruthy();
    expect(screen.queryByText("anelli")).toBeNull();
    expect(screen.queryByRole("region", { name: "Da fare adesso" })).toBeNull();
  });
});

describe("tasks the app has closed (FEAT-2026-036)", () => {
  const closed = (...ids: string[]) => steps({}, { closedByApp: ids });
  const row = () => screen.queryByRole("link", { name: /si (è chiuso|sono chiusi) da sol/ });
  // an explicit "nothing read": a cleared storage would leave the in-memory copy of a past test
  beforeEach(() => window.localStorage.setItem("r2y-auto-seen:u1", "[]"));

  it("says how many and leads to the Percorso, just before the news", () => {
    show({
      steps: closed("a", "b"),
      partnerJoined: false,
      news: { ok: false },
    });
    expect(row()!.textContent).toBe(
      "2 compiti si sono chiusi da soliNel Percorso trovate quali e perché",
    );
    expect(row()!.getAttribute("href")).toBe("/percorso");
    const news = screen.getByText("Non riesco a mostrarti le novità");
    expect(row()!.compareDocumentPosition(news) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const invite = screen.getByRole("link", { name: /Invita Jolanda/ });
    expect(invite.compareDocumentPosition(row()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("speaks of one in the singular", () => {
    show({ steps: closed("a") });
    expect(row()!.textContent).toBe(
      "1 compito si è chiuso da soloNel Percorso trovate quale e perché",
    );
  });

  it("is gone once read in the Percorso, and only counts the new ones", () => {
    window.localStorage.setItem("r2y-auto-seen:u1", JSON.stringify(["a"]));
    show({ steps: closed("a") });
    expect(row()).toBeNull();
    cleanup();
    show({ steps: closed("a", "b") });
    expect(row()!.textContent).toContain("1 compito si è chiuso da solo");
  });

  it.each([
    ["on the wedding day", { reference: reference(TODAY) }],
    ["after it", { reference: reference("2026-11-12") }],
    ["without 'tasks/read'", { access: { ...ALL, readTasks: false } }],
  ])("is not there %s", (_, over) => {
    show({ steps: closed("a"), ...over });
    expect(row()).toBeNull();
  });
});

describe("Da fare adesso", () => {
  const one = steps({ tasks: [task("t1", "Contattare il comune", "2026-11-30")] });

  it("a task has 'Fatto' and 'Apri' on that task", () => {
    show({ steps: one });
    const card = todo();
    expect(within(card).getByRole("heading", { name: "Contattare il comune" })).toBeTruthy();
    expect(within(card).getByRole("button", { name: "Fatto" })).toBeTruthy();
    expect(within(card).getByRole("link", { name: "Apri" }).getAttribute("href")).toBe(
      "/percorso?compito=t1",
    );
    expect(within(card).queryByText(/Ricordamelo/)).toBeNull();
  });

  it("a late task says since when", () => {
    show({ steps: steps({ tasks: [task("t1", "Contattare il comune", "2026-09-03")] }) });
    expect(within(todo()).getByText("In ritardo dal 3 settembre")).toBeTruthy();
    expect(within(todo()).queryByText(/recuperare/)).toBeNull();
  });

  it("a decision or a payment only has 'Apri'", () => {
    show({
      steps: steps({ openDecisions: [{ id: "d1", kind: "date", title: "Scegli la data" }] }),
    });
    expect(within(todo()).queryByRole("button", { name: "Fatto" })).toBeNull();
    expect(within(todo()).getByRole("link", { name: "Apri" }).getAttribute("href")).toBe(
      "/scelte/date",
    );
  });

  it("read-only: no 'Fatto'", () => {
    show({ steps: one, access: { ...ALL, writeTasks: false } });
    expect(screen.queryByRole("button", { name: "Fatto" })).toBeNull();
    expect(within(todo()).getByRole("link", { name: "Apri" })).toBeTruthy();
  });

  it("without 'tasks/read' there is no card", () => {
    show({ access: { ...ALL, readTasks: false, writeTasks: false } });
    expect(screen.queryByRole("region", { name: "Da fare adesso" })).toBeNull();
  });

  it("nothing urgent: it names the next step with its date", () => {
    show({ steps: steps({ tasks: [task("t1", "Prenotare il fotografo", "2027-01-05")] }) });
    expect(within(todo()).getByRole("heading", { name: "Per ora niente di urgente" })).toBeTruthy();
    expect(within(todo()).getByText(/«Prenotare il fotografo».*entro il 5 gen 2027/)).toBeTruthy();
  });

  it("everything done", () => {
    show({ steps: steps({}, { progress: { done: 20, total: 20, overdue: 0 } }) });
    expect(within(todo()).getByRole("heading", { name: "Avete fatto tutto" })).toBeTruthy();
    expect(within(todo()).getByText("20 attività su 20")).toBeTruthy();
    expect(
      within(todo()).getByRole("link", { name: "Apri il Percorso" }).getAttribute("href"),
    ).toBe("/percorso");
  });

  it("the following steps are behind 'Poi: …', with the switch for the partner's", async () => {
    const data = steps({
      tasks: [
        task("t1", "Contattare il comune", "2026-11-25"),
        task("t2", "Scegliere il catering", "2026-11-27"),
        task("t3", "Prenotare il fotografo", "2026-11-26", "B"),
      ],
    });
    const user = userEvent.setup();
    const view = show({ steps: data });
    await user.click(screen.getByRole("button", { name: "Poi Scegliere il catering" }));
    const sheet = screen.getByRole("dialog", { name: "Poi" });
    expect(within(sheet).queryByText("Prenotare il fotografo")).toBeNull();
    await user.click(
      within(sheet).getByRole("switch", { name: "Mostra anche i compiti di Jolanda" }),
    );
    expect(within(sheet).getByText("Prenotare il fotografo")).toBeTruthy();
    expect(window.localStorage.getItem("r2y-home-partner-tasks")).toBe("1");
    view.unmount();

    show({ steps: data });
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Poi Prenotare il fotografo · Scegliere il catering" }),
      ).toBeTruthy(),
    );
  });
});

describe("Fatto (AC6)", () => {
  const one = steps({ tasks: [task("t1", "Contattare il comune", "2026-11-30")] });
  const ok = (version: number) => ({ ok: true, data: { id: "t1", version } });

  it("marks the task done with its version, and 'Annulla' reopens it", async () => {
    timeline.setTaskStatusAction.mockResolvedValueOnce(ok(3)).mockResolvedValueOnce(ok(4));
    const user = userEvent.setup();
    show({ steps: one });
    await user.click(fatto());
    expect(timeline.setTaskStatusAction).toHaveBeenCalledWith({
      id: "t1",
      expectedVersion: 2,
      done: true,
    });
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(screen.getByText("«Contattare il comune» fatto.")).toBeTruthy();
    const [message, options] = toast.mock.calls[0]!;
    expect(message).toBe("Fatto");
    expect(options?.action?.label).toBe("Annulla");

    options!.action!.onClick();
    await waitFor(() =>
      expect(screen.getByText("«Contattare il comune» è di nuovo da fare.")).toBeTruthy(),
    );
    // the answer of the action carries the new page: no second load
    expect(nav.refresh).not.toHaveBeenCalled();
    expect(timeline.setTaskStatusAction).toHaveBeenLastCalledWith({
      id: "t1",
      expectedVersion: 3,
      done: false,
      undo: true,
    });
  });

  /** The new page arrives with the answer of the action, before the action itself returns. */
  it("new page before the action returns: focus on the new title, 'Fatto' free (REV-1)", async () => {
    const two = steps({ tasks: [task("t2", "Scegliere il catering", "2026-12-01")] });
    let answer!: (value: unknown) => void;
    timeline.setTaskStatusAction.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const user = userEvent.setup();
    const view = show({ steps: one });
    await user.click(fatto());
    view.rerender(<HomeScreen data={makeHome({ steps: two })} slots={slots} />);
    expect(document.activeElement?.textContent).toBe("Scegliere il catering");
    expect(fatto().disabled).toBe(false);
    answer(ok(3));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(fatto().disabled).toBe(false);
    expect(screen.queryByRole("button", { name: "Un attimo…" })).toBeNull();
  });

  describe("the next task does not wait for the page", () => {
    const both = steps({
      tasks: [
        task("t1", "Contattare il comune", "2026-11-25"),
        task("t2", "Scegliere il catering", "2026-11-27"),
      ],
    });
    const heading = () => within(todo()).getByRole("heading").textContent;
    const pending = () => {
      let answer!: (value: unknown) => void;
      timeline.setTaskStatusAction.mockReturnValueOnce(
        new Promise((resolve) => (answer = resolve)),
      );
      return (value: unknown) => answer(value);
    };
    const tapped = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.click(fatto());
      await waitFor(() => expect(heading()).toBe("Scegliere il catering"), { timeout: 390 });
    };

    it("shows it within 0.4 s, with the focus, while the write is still going", async () => {
      const answer = pending();
      const user = userEvent.setup();
      show({ steps: both });
      await tapped(user);
      expect(document.activeElement?.textContent).toBe("Scegliere il catering");
      // a second tap right after the swap was meant for the first task
      await user.click(fatto());
      expect(timeline.setTaskStatusAction).toHaveBeenCalledTimes(1);
      answer(ok(3));
      await waitFor(() => expect(toast).toHaveBeenCalled());
      expect(heading()).toBe("Scegliere il catering");
    });

    it.each([
      ["a failed write", { ok: false, code: "unknown", message: "x" }, SAVE_FAILED],
      ["a conflict", { ok: false, code: "conflict", message: "x", conflict: {} }, CONFLICT],
    ])("%s brings the task back, with the message and the focus", async (_n, result, message) => {
      const answer = pending();
      const user = userEvent.setup();
      show({ steps: both });
      await tapped(user);
      answer(result);
      await waitFor(() => expect(heading()).toBe("Contattare il comune"));
      expect(screen.getByRole("alert").textContent).toBe(message);
      expect(fatto().disabled).toBe(false);
      expect(document.activeElement?.textContent).toBe("Contattare il comune");
    });

    it("'Annulla' brings it back before the page has, and 'Fatto' uses the new version", async () => {
      timeline.setTaskStatusAction.mockResolvedValueOnce(ok(3)).mockResolvedValueOnce(ok(4));
      timeline.setTaskStatusAction.mockResolvedValueOnce(ok(5));
      const user = userEvent.setup();
      show({ steps: both });
      await tapped(user);
      toast.mock.calls[0]![1]!.action!.onClick();
      await waitFor(() => expect(heading()).toBe("Contattare il comune"));
      await new Promise((resolve) => setTimeout(resolve, 320));
      await user.click(fatto());
      expect(timeline.setTaskStatusAction).toHaveBeenLastCalledWith({
        id: "t1",
        expectedVersion: 4,
        done: true,
      });
    });

    it("if the page brings another task, that one is shown", async () => {
      timeline.setTaskStatusAction.mockResolvedValue(ok(3));
      const user = userEvent.setup();
      const view = show({ steps: both });
      await tapped(user);
      const other = steps({ tasks: [task("t9", "Chiamare il fioraio", "2026-11-26")] });
      view.rerender(<HomeScreen data={makeHome({ steps: other })} slots={slots} />);
      expect(heading()).toBe("Chiamare il fioraio");
      expect(fatto().disabled).toBe(false);
    });
  });

  it("Fatto, Annulla, Fatto again (REV-1)", async () => {
    const two = steps({ tasks: [task("t2", "Scegliere il catering", "2026-12-01")] });
    timeline.setTaskStatusAction.mockResolvedValue(ok(3));
    const user = userEvent.setup();
    const view = show({ steps: one });
    const page = (data: ReturnType<typeof steps>) =>
      view.rerender(<HomeScreen data={makeHome({ steps: data })} slots={slots} />);
    await user.click(fatto());
    page(two);
    toast.mock.calls[0]![1]!.action!.onClick();
    page(one);
    expect(fatto().disabled).toBe(false);
    await user.click(fatto());
    await waitFor(() => expect(timeline.setTaskStatusAction).toHaveBeenCalledTimes(3));
  });

  it("the only step: 'Annulla' before the page has changed frees 'Fatto' (REV-80)", async () => {
    timeline.setTaskStatusAction.mockResolvedValueOnce(ok(3)).mockResolvedValueOnce(ok(4));
    timeline.setTaskStatusAction.mockResolvedValueOnce(ok(5));
    const user = userEvent.setup();
    show({ steps: one });
    await user.click(fatto());
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(fatto().disabled).toBe(true);
    toast.mock.calls[0]![1]!.action!.onClick();
    await waitFor(() => expect(fatto().disabled).toBe(false));
    await user.click(fatto());
    expect(timeline.setTaskStatusAction).toHaveBeenLastCalledWith({
      id: "t1",
      expectedVersion: 4,
      done: true,
    });
  });

  it("a double tap sends once", async () => {
    let answer!: (value: unknown) => void;
    timeline.setTaskStatusAction.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const user = userEvent.setup();
    show({ steps: one });
    await user.dblClick(fatto());
    expect(timeline.setTaskStatusAction).toHaveBeenCalledTimes(1);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Un attimo…" }).disabled).toBe(
      true,
    );
    answer(ok(3));
    await waitFor(() => expect(toast).toHaveBeenCalled());
  });

  it("a conflict says so and reloads; nothing else is written", async () => {
    timeline.setTaskStatusAction.mockResolvedValue({
      ok: false,
      code: "conflict",
      message: "x",
      conflict: {},
    });
    const user = userEvent.setup();
    show({ steps: one });
    await user.click(fatto());
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
    expect(screen.getByRole("alert").textContent).toBe(CONFLICT);
    expect(toast.error).toHaveBeenCalledWith(CONFLICT);
    expect(toast).not.toHaveBeenCalled();
  });

  it.each([
    ["a refused save", () => Promise.resolve({ ok: false, code: "unknown", message: "x" })],
    ["a lost connection", () => Promise.reject(new Error("offline"))],
  ])("%s leaves the task as it was, with 'Riprova'", async (_name, answer) => {
    timeline.setTaskStatusAction.mockImplementation(answer);
    const user = userEvent.setup();
    show({ steps: one });
    await user.click(fatto());
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(SAVE_FAILED));
    expect(fatto().disabled).toBe(false);
    expect(within(todo()).getByRole("heading", { name: "Contattare il comune" })).toBeTruthy();
  });
});

describe("rows and blocks", () => {
  it("email off or not sending (AC59), and not when it works", () => {
    const view = show({}, "off");
    expect(screen.getByText("Le email sono spente")).toBeTruthy();
    view.unmount();
    const fault = show({}, "fault");
    expect(screen.getByRole("link", { name: /Le email non partono.*Controlla/ })).toBeTruthy();
    fault.unmount();
    show();
    expect(screen.queryByText(/Le email/)).toBeNull();
  });

  it("'Invita …' only while the partner has no access, and never to who cannot invite", () => {
    const view = show({ partnerJoined: false });
    expect(screen.getByRole("link", { name: /Invita Jolanda/ }).getAttribute("href")).toBe(
      "/altro/invito",
    );
    view.unmount();
    show({ partnerJoined: false, access: { ...ALL, invite: false } });
    expect(screen.queryByRole("link", { name: /Invita/ })).toBeNull();
  });

  it("the news are one row that opens the list (AC41)", async () => {
    const item = {
      id: "n1",
      at: "2026-11-22T10:00:00Z",
      actorId: "u2",
      source: "decision" as const,
      text: "Jolanda ha scelto la location",
    };
    const user = userEvent.setup();
    show({ news: { ok: true, data: [item, { ...item, id: "n2", text: "Altra cosa" }] } });
    await user.click(screen.getByRole("button", { name: /2 novità/ }));
    const sheet = screen.getByRole("dialog", { name: "Novità dall'ultimo accesso" });
    expect(within(sheet).getByText("Altra cosa")).toBeTruthy();
  });

  it("no news says so", () => {
    show();
    expect(screen.getByText("Nessuna novità dall'ultima volta.")).toBeTruthy();
  });

  it("payments near name the supplier when there is one", () => {
    const named = { ...PAYMENT, supplierName: "Fiori Prova" };
    show({
      payments: {
        ok: true,
        data: {
          upcoming: [named],
          open: [named],
          budgetDefined: true,
          committed: { paid: 0, remaining: 0 },
        },
      },
    });
    const block = screen.getByRole("region", { name: "Pagamenti vicini" });
    expect(within(block).getByText("Fiori Prova")).toBeTruthy();
    expect(within(block).queryByText("Banchetto")).toBeNull();
  });

  it("payments near, only if there are any", () => {
    const view = show({
      payments: {
        ok: true,
        data: {
          upcoming: [PAYMENT],
          open: [PAYMENT],
          budgetDefined: true,
          committed: { paid: 0, remaining: 0 },
        },
      },
    });
    const block = screen.getByRole("region", { name: "Pagamenti vicini" });
    expect(within(block).getByText(/Catering · Entro il 1 dic 2026/)).toBeTruthy();
    view.unmount();
    show();
    expect(screen.queryByRole("region", { name: "Pagamenti vicini" })).toBeNull();
  });

  it("the second partner's first visit: the welcome card before 'Da fare adesso', no news", async () => {
    actions.dismissWelcomeAction.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    show({
      mySlot: "B",
      myName: "Jolanda",
      partnerName: "Tito",
      visit: { previousSeenAt: null, welcomeDismissedAt: null },
      news: { ok: true, data: null },
    });
    const welcome = screen.getByRole("heading", { name: "Ciao Jolanda, ti stavamo aspettando" });
    expect(welcome.compareDocumentPosition(todo()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText(/novità/)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Ho capito" }));
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: /ti stavamo aspettando/ })).toBeNull(),
    );
    expect(actions.dismissWelcomeAction).toHaveBeenCalledTimes(1);
  });

  it("if saving 'Ho capito' fails the card stays hidden on this device", async () => {
    actions.dismissWelcomeAction.mockResolvedValue({ ok: false, code: "x", message: "x" });
    const home = {
      mySlot: "B" as const,
      visit: { previousSeenAt: null, welcomeDismissedAt: null },
      news: { ok: true as const, data: null },
    };
    const user = userEvent.setup();
    const view = show(home);
    await user.click(screen.getByRole("button", { name: "Ho capito" }));
    await waitFor(() => expect(window.localStorage.getItem("r2y-welcome-dismissed:u1")).toBe("1"));
    view.unmount();
    show(home);
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: /ti stavamo aspettando/ })).toBeNull(),
    );
  });

  it("a failed block shows its own error with 'Riprova' and the others stay", async () => {
    const user = userEvent.setup();
    show({ reference: { ok: false }, payments: { ok: false }, news: { ok: false } });
    expect(screen.getByText("Non riesco a mostrarti il conto alla rovescia")).toBeTruthy();
    expect(screen.getByText("Non riesco a mostrarti i pagamenti")).toBeTruthy();
    expect(screen.getByText("Non riesco a mostrarti le novità")).toBeTruthy();
    expect(todo()).toBeTruthy();
    await user.click(screen.getAllByRole("button", { name: "Riprova" })[0]!);
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
  });

  it("the Home has no line about a data copy (R-18)", () => {
    show();
    expect(screen.queryByText(/export|copia/i)).toBeNull();
  });
});

describe("the guests' photos (BR12, BR17)", () => {
  const card = {
    count: "46 foto e 5 video",
    thumbs: ["/foto/dati/m/a", "/foto/dati/m/b"],
    qr: null,
  };
  const onTheDay = () => reference(TODAY);

  it("nothing new with no photos to show", () => {
    show({ photos: null });
    expect(screen.queryByRole("region", { name: "Foto degli ospiti" })).toBeNull();
  });

  it("shows how many, the way to them and the QR", async () => {
    const user = userEvent.setup();
    show({
      photos: { card: { ...card, qr: { id: "q", url: "https://example.test/f" } }, notices: [] },
    });
    const region = screen.getByRole("region", { name: "Foto degli ospiti" });
    expect(within(region).getByText("46 foto e 5 video")).toBeTruthy();
    expect(within(region).getByRole("link", { name: "Guarda le foto" }).getAttribute("href")).toBe(
      "/invitati/foto",
    );
    await user.click(within(region).getByRole("button", { name: "Mostra il QR" }));
    expect(screen.getByRole("dialog", { name: "Il QR degli ospiti" })).toBeTruthy();
  });

  it("on the day keeps 'La giornata', after the card in the reading order", () => {
    show({ reference: onTheDay(), photos: { card, notices: [] } });
    const region = screen.getByRole("region", { name: "Foto degli ospiti" });
    const day = screen.getByText("la giornata");
    expect(region.compareDocumentPosition(day) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("puts the notices on every day, each leading where it is fixed", () => {
    show({
      reference: onTheDay(),
      photos: {
        card: null,
        notices: [
          {
            id: "s1",
            tone: "fault",
            title: "Foto: Google Drive non risponde",
            detail: "Controllate il collegamento.",
            href: "/altro/foto-ospiti",
          },
        ],
      },
    });
    const link = screen.getByRole("link", { name: /Google Drive non risponde/ });
    expect(link.getAttribute("href")).toBe("/altro/foto-ospiti");
    expect(screen.getByText("la giornata")).toBeTruthy();
  });
});
