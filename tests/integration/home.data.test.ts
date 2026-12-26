import { beforeAll, describe, expect, it, vi } from "vitest";
import { showWelcome } from "@/features/home/model";
import {
  addPartnerB,
  anonClient,
  createUser,
  createWedding,
  serviceClient,
  signInAs,
  type TestClient,
  type TestPartnerB,
  type TestWedding,
} from "../support/supabase";
import { newGroup, newLink, newPerson, revoke, submitRpc } from "../acceptance/support/rsvp";

/**
 * T14: the Home against the real local stack, with the user's clients (RLS and the T2/T8/T9
 * triggers and RPCs decide; nothing mocks Supabase). "Today" is injected, the real time only
 * separates one session from the next (`nowMs`).
 */
const session = vi.hoisted(() => ({ client: undefined as unknown }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { addOption, chooseOption } from "@/features/decisions/data";
import { dismissWelcomeAction } from "@/features/home/actions";
import {
  answersOf,
  loadDay,
  loadInvitesTile,
  loadMoney,
  loadPeople,
  loadToThank,
} from "@/features/home/box-data";
import { dismissWelcome, loadHomeData, registerVisit } from "@/features/home/data";
import { budgetTotals, moneyEstimate, moneyLedger, moneyOutlook } from "@/domain/budget";
import { loadBudget } from "@/features/budget/data";
import { budgetInput } from "@/features/budget/model";
import { loadCostsSummary } from "@/features/other-costs/reads";

const TODAY = "2026-11-24";
const HOUR = 60 * 60 * 1000;

describe("Home (T14) on the local stack", () => {
  let wedding: TestWedding;
  let partnerB: TestPartnerB;
  let a: TestClient;
  let b: TestClient;
  let locationDecisionId: string;

  const loadA = (nowMs?: number) =>
    loadHomeData(a, wedding.founder.id, { today: TODAY, ...(nowMs ? { nowMs } : {}) });
  const loadB = (nowMs?: number) =>
    loadHomeData(b, partnerB.user.id, { today: TODAY, ...(nowMs ? { nowMs } : {}) });

  async function lastSeen(client: TestClient, userId: string): Promise<string | null> {
    const { data } = await client
      .from("user_wedding_state")
      .select("last_seen_at")
      .eq("user_id", userId)
      .maybeSingle();
    return data?.last_seen_at ?? null;
  }

  beforeAll(async () => {
    wedding = await createWedding();
    partnerB = await addPartnerB(wedding);
    a = wedding.founderClient;
    b = partnerB.client;
    await a
      .from("wedding_partners")
      .update({ first_name: "Tito" })
      .eq("user_id", wedding.founder.id);
    await serviceClient()
      .from("wedding_partners")
      .update({ first_name: "Jolanda" })
      .eq("user_id", partnerB.user.id);

    const done = await a.rpc("complete_onboarding", {
      p_scenarios: [{ kind: "fixed", date_from: "2027-09-03", label: "3 settembre 2027" }],
    });
    if (done.error) throw new Error(`complete_onboarding failed: ${done.error.message}`);

    const id = wedding.weddingId;
    const tasks = await a.from("tasks").insert([
      { wedding_id: id, title: "Chiamare il comune", due_date: "2026-11-20", assignee: "A" },
      { wedding_id: id, title: "Scegliere la musica", due_date: "2026-11-22", assignee: "B" },
    ]);
    if (tasks.error) throw new Error(`tasks: ${tasks.error.message}`);

    const version = await a
      .from("budget_versions")
      .insert({ wedding_id: id, total_cents: 2000000 });
    if (version.error) throw new Error(`budget_versions: ${version.error.message}`);
    const category = await a
      .from("budget_categories")
      .insert({ wedding_id: id, name: "Catering" })
      .select("id")
      .single();
    if (category.error) throw new Error(`budget_categories: ${category.error.message}`);
    const item = await a
      .from("budget_items")
      .insert({
        wedding_id: id,
        category_id: category.data.id,
        description: "Banchetto",
        status: "agreed",
        planned_cents: 900000,
        agreed_cents: 950000,
      })
      .select("id")
      .single();
    if (item.error) throw new Error(`budget_items: ${item.error.message}`);
    const payments = await a.from("payments").insert([
      {
        wedding_id: id,
        item_id: item.data.id,
        kind: "deposit",
        amount_cents: 150000,
        due_date: "2026-12-01",
        paid: false,
      },
      {
        wedding_id: id,
        item_id: item.data.id,
        kind: "other",
        amount_cents: 10000,
        due_date: "2026-11-28",
        paid: true,
        paid_on: "2026-11-23",
      },
      {
        wedding_id: id,
        item_id: item.data.id,
        kind: "balance",
        amount_cents: 800000,
        due_date: "2027-03-01",
        paid: false,
      },
    ]);
    if (payments.error) throw new Error(`payments: ${payments.error.message}`);

    const decision = await a.from("decisions").select("id").eq("key", "location").single();
    if (decision.error) throw new Error(`decisions: ${decision.error.message}`);
    locationDecisionId = decision.data.id;
  });

  it("first visit of the founder: countdown, 'Prossimo passo' in AC27 order, payments, no news (AC26, AC27)", async () => {
    const home = await loadA();
    if (!home) throw new Error("no home");
    expect(home).toMatchObject({ mySlot: "A", myName: "Tito", partnerName: "Jolanda" });

    expect(home.reference).toMatchObject({
      ok: true,
      data: { value: { kind: "provisional", date: "2027-09-03", days: 283, weeks: 40 } },
    });

    if (!home.steps.ok) throw new Error("steps failed");
    const { mine, all } = home.steps.data;
    expect(mine.primary).toMatchObject({ kind: "decision", decisionKind: "date" });
    // Decisions first (date, then location), then overdue tasks, then payments.
    expect(mine.secondary.map((s) => [s.kind, s.title])).toEqual([
      ["decision", "Scegli la location"],
      ["overdue-task", "Chiamare il comune"],
    ]);
    // With the switch the partner's overdue task joins the list, behind the decisions.
    expect(all.secondary.map((s) => s.title)).toEqual(["Scegli la location", "Chiamare il comune"]);
    expect(home.steps.data.hasPartnerTasks).toBe(true);

    // Only the unpaid payment due within 14 days; the paid one and the far one are out.
    if (!home.payments.ok) throw new Error("payments failed");
    expect(home.payments.data.budgetDefined).toBe(true);
    expect(home.payments.data.upcoming.map((p) => [p.itemDescription, p.amountCents])).toEqual([
      ["Banchetto", 150000],
    ]);

    // First visit: no "Novità", and the founder gets no welcome card.
    expect(home.visit.previousSeenAt).toBeNull();
    expect(home.news).toEqual({ ok: true, data: null });
    expect(showWelcome(home.visit, home.mySlot)).toBe(false);
  });

  it("the header, the access and the boxes of the new Home (FEAT-2026-029)", async () => {
    const home = await loadA(Date.now() + 60_000);
    if (!home) throw new Error("no home");
    expect(home.coupleName).toBe("Tito & Jolanda");
    expect(home.partnerJoined).toBe(true);
    expect(home.access).toEqual({
      readTasks: true,
      writeTasks: true,
      readBudget: true,
      readGuests: true,
      readGifts: true,
      invite: true,
    });
    expect(home.reference).toMatchObject({ ok: true, data: { period: null } });
    if (!home.steps.ok || !home.payments.ok) throw new Error("block failed");
    expect(home.steps.data.progress.done).toBe(0);
    expect(home.steps.data.progress.overdue).toBeGreaterThanOrEqual(2);
    expect(home.steps.data.progress.total).toBeGreaterThanOrEqual(2);
    // The task step carries what "Fatto" needs.
    const late = home.steps.data.mine.secondary.find((step) => step.kind === "overdue-task");
    expect(late).toMatchObject({ version: 1 });
    // Every dated payment still to make, also the far one.
    expect(home.payments.data.open.map((payment) => payment.amountCents)).toEqual([150000, 800000]);

    const people = await loadPeople(a, new Date(`${TODAY}T12:00:00Z`));
    expect(answersOf(people)).toMatchObject({ total: 0, yes: 0, no: 0, pending: 0, latest: [] });
    const invites = await loadInvitesTile(a, people, { first: "Tito", second: "Jolanda" });
    expect(invites).toMatchObject({ sent: 0, toSend: 0 });
    const money = await loadMoney(a);
    expect(money.budgetCents).toBe(2000000);
    expect(await loadToThank(a)).toBe(0);
    const day = await loadDay(a, "2027-09-03", Promise.resolve(people));
    expect(day).toMatchObject({ time: null, guests: null });
  });

  it("Home and Soldi make the same count on the same wedding (FEAT-2026-031)", async () => {
    const [home, money, snapshot, costs] = await Promise.all([
      loadA(Date.now() + 60_000),
      loadMoney(a),
      loadBudget(a, { userId: wedding.founder.id }),
      loadCostsSummary(a),
    ]);
    if (!home?.payments.ok || costs.status !== "ready") throw new Error("read failed");
    const totals = budgetTotals(budgetInput(snapshot));
    const soldi = moneyOutlook(
      totals.total,
      moneyLedger(budgetInput(snapshot)),
      moneyEstimate({
        state: costs.state,
        totalCents: costs.totalCents === null ? null : Number(costs.totalCents),
        sources: costs.sources,
      }),
    );
    expect(moneyOutlook(money.budgetCents, home.payments.data.ledger, money.estimate)).toEqual(
      soldi,
    );
    expect(home.payments.data.ledger).toMatchObject({ paid: 10000, remaining: 940000 });
  });

  it("who has answered, and whose link it was", async () => {
    const other = await createWedding();
    const group = await newGroup(other, "Famiglia Finta");
    const ids = [await newPerson(other, "Ines", group), await newPerson(other, "Ugo", group)];
    const link = await newLink(other, { groupId: group });
    const sent = await submitRpc(
      link.hash,
      ids.map((guestId) => ({ id: guestId, status: "yes" })),
    );
    expect(sent.error).toBeNull();
    const data = answersOf(await loadPeople(other.founderClient, new Date()));
    // the couple are not among those who answer: only Ines and Ugo (Invitati counts 4)
    expect(data).toMatchObject({ total: 2, yes: 2, no: 0, pending: 0 });
    expect(data.latest).toEqual([
      { name: "Famiglia Finta", yes: 2, no: 0, people: 2, fromGuest: true, daysAgo: 0 },
    ]);
  });

  it("a reload in the same session does not register again (the news are not wiped)", async () => {
    const before = await lastSeen(a, wedding.founder.id);
    expect(before).not.toBeNull();
    const again = await loadA(Date.now() + 60_000);
    expect(await lastSeen(a, wedding.founder.id)).toBe(before);
    expect(again?.visit.previousSeenAt).toBeNull();
  });

  it("the second partner's first visit shows the welcome card until 'Ho capito' (DES-20)", async () => {
    const first = await loadB();
    if (!first) throw new Error("no home");
    expect(first).toMatchObject({ mySlot: "B", myName: "Jolanda", partnerName: "Tito" });
    expect(first.visit).toMatchObject({ previousSeenAt: null, welcomeDismissedAt: null });
    expect(showWelcome(first.visit, first.mySlot)).toBe(true);
    // B's own list: the shared and B's tasks, not A's.
    if (!first.steps.ok) throw new Error("steps failed");
    expect(first.steps.data.mine.secondary.map((s) => s.title)).toContain("Scegliere la musica");
    expect(first.steps.data.mine.secondary.map((s) => s.title)).not.toContain("Chiamare il comune");

    expect(await dismissWelcome(b)).toEqual({ ok: true });
    const after = await loadB();
    expect(after?.visit.welcomeDismissedAt).not.toBeNull();
    expect(showWelcome(after!.visit, after!.mySlot)).toBe(false);
  });

  it("'Novità' list the partner's changes since the previous session, never your own (AC41)", async () => {
    // Tito does things after Jolanda's first visit.
    const loc = await addOption(a, {
      decisionId: locationDecisionId,
      option: {
        title: "Mamma Rosa",
        comune: "Lucca",
        link: null,
        notes: null,
        pros: [],
        cons: [],
        pricePerPerson: { adultCents: null, childCents: null, infantCents: null },
        costItems: [],
      },
    });
    if (!loc.ok) throw new Error(loc.message);
    const row = await a.from("decisions").select("version").eq("id", locationDecisionId).single();
    const chosen = await chooseOption(a, wedding.founder.id, {
      decisionId: locationDecisionId,
      optionId: loc.data.optionId,
      expectedVersion: row.data!.version,
    });
    expect(chosen.ok).toBe(true);
    const task = await a
      .from("tasks")
      .insert({ wedding_id: wedding.weddingId, title: "Scegliere le fedi" });
    expect(task.error).toBeNull();
    // Jolanda does one too: it must not show up for her.
    await b.from("tasks").insert({ wedding_id: wedding.weddingId, title: "Provare l'abito" });

    const back = await loadB(Date.now() + 2 * HOUR);
    if (!back?.news.ok || back.news.data === null) throw new Error("no news");
    const texts = back.news.data.map((n) => n.text);
    expect(texts).toContain("Tito ha scelto la location");
    expect(texts).toContain("Tito ha aggiunto un'opzione: Mamma Rosa");
    expect(texts).toContain("Tito ha aggiunto il compito «Scegliere le fedi»");
    expect(texts.join("|")).not.toContain("Provare l'abito");
    expect(texts.every((t) => t.startsWith("Tito "))).toBe(true);

    // Reload (same session): the same news, not an empty list.
    const reload = await loadB();
    expect(reload?.visit.previousSeenAt).toBe(back.visit.previousSeenAt);
    expect(reload?.news).toEqual(back.news);

    // Next session: they were seen.
    const next = await loadB(Date.now() + 4 * HOUR);
    expect(next?.news).toEqual({ ok: true, data: [] });
  });

  it("the date linked to a candidate location shows it with the countdown (AC60)", async () => {
    const date = await addOption(a, {
      decisionId: (await a.from("decisions").select("id").eq("key", "date").single()).data!.id,
      option: {
        title: "",
        comune: null,
        link: null,
        notes: null,
        pros: [],
        cons: [],
        pricePerPerson: { adultCents: null, childCents: null, infantCents: null },
        costItems: [],
      },
      scenario: {
        kind: "fixed",
        dateFrom: "2027-06-12",
        dateTo: null,
        locationOptionId: (
          await a.from("decision_options").select("id").eq("title", "Mamma Rosa").single()
        ).data!.id,
      },
    });
    expect(date.ok).toBe(true);
    const home = await loadA();
    expect(home?.reference).toMatchObject({
      ok: true,
      data: {
        value: { kind: "provisional", date: "2027-06-12" },
        locationName: "Mamma Rosa",
      },
    });
  });

  it("two requests registering at once do not wipe the news (concurrent tabs)", async () => {
    const stored = await lastSeen(a, wedding.founder.id);
    // Barrier at `record_seen`: each call has already READ the state when it reaches the RPC, so
    // waiting for both forces the interleaving (both read the same state, then both register).
    let arrived = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const gated = new Proxy(a, {
      get(target, prop, receiver) {
        if (prop === "rpc") {
          return async (fn: string, ...args: unknown[]) => {
            if (fn === "record_seen") {
              arrived += 1;
              if (arrived === 2) release();
              await gate;
            }
            return (target.rpc as (...a: unknown[]) => unknown)(fn, ...args);
          };
        }
        return Reflect.get(target, prop, receiver) as unknown;
      },
    });
    const [one, two] = await Promise.all([
      registerVisit(gated, wedding.founder.id, Date.now() + 8 * HOUR),
      registerVisit(gated, wedding.founder.id, Date.now() + 8 * HOUR),
    ]);
    expect(Date.parse(one.previousSeenAt!)).toBe(Date.parse(stored!));
    expect(Date.parse(two.previousSeenAt!)).toBe(Date.parse(stored!));
  });

  it("a burst of your own edits does not push the partner's change out of the news (REV-2)", async () => {
    const other = await createWedding();
    const second = await addPartnerB(other);
    const asA = other.founderClient;
    const asB = second.client;
    const loadOther = (nowMs?: number) =>
      loadHomeData(asB, second.user.id, { today: TODAY, ...(nowMs ? { nowMs } : {}) });
    await serviceClient()
      .from("wedding_partners")
      .update({ first_name: "Jolanda" })
      .eq("user_id", second.user.id);
    await asA
      .from("wedding_partners")
      .update({ first_name: "Tito" })
      .eq("user_id", other.founder.id);

    await loadOther(); // first visit of B
    const one = await asA
      .from("tasks")
      .insert({ wedding_id: other.weddingId, title: "Compito di Tito" });
    expect(one.error).toBeNull();
    // 250 newer rows of the viewer's own, more than the fetch window.
    const own = Array.from({ length: 250 }, (_, i) => ({
      wedding_id: other.weddingId,
      title: `Mio ${i}`,
    }));
    const bulk = await asB.from("tasks").insert(own);
    expect(bulk.error).toBeNull();

    const back = await loadOther(Date.now() + 2 * HOUR);
    if (!back?.news.ok || back.news.data === null) throw new Error("no news");
    expect(back.news.data.map((n) => n.text)).toEqual([
      "Tito ha aggiunto il compito «Compito di Tito»",
    ]);
  });

  it("one block failing leaves the others on screen (AC39)", async () => {
    const broken = new Proxy(a, {
      get(target, prop, receiver) {
        if (prop === "from") {
          return (table: string) =>
            target.from((table === "payments" ? "no_such_table" : table) as never);
        }
        return Reflect.get(target, prop, receiver) as unknown;
      },
    });
    const home = await loadHomeData(broken, wedding.founder.id, { today: TODAY });
    expect(home?.payments).toEqual({ ok: false });
    expect(home?.steps).toEqual({ ok: false }); // shares the budget read
    expect(home?.reference.ok).toBe(true);
    expect(home?.news.ok).toBe(true);
  });

  it("partner B's very first visit to a fresh space with no names loads without errors (e2e onboarding)", async () => {
    const fresh = await createWedding();
    const invited = await addPartnerB(fresh);
    const home = await loadHomeData(invited.client, invited.user.id, { today: TODAY });
    expect(home).toMatchObject({ mySlot: "B", myName: "" });
    expect(home?.partnerName).toBeTruthy(); // label or "il tuo partner", never empty
    expect(home?.visit.previousSeenAt).toBeNull();
    expect(home?.news).toEqual({ ok: true, data: null });
    expect(showWelcome(home!.visit, home!.mySlot)).toBe(true);
  });

  it("a space without date, budget or tasks:'Data da decidere', 'Budget da definire' (AC26)", async () => {
    const other = await createWedding();
    const home = await loadHomeData(other.founderClient, other.founder.id, { today: TODAY });
    expect(home?.reference).toMatchObject({ ok: true, data: { value: { kind: "none" } } });
    expect(home?.payments).toMatchObject({
      ok: true,
      data: { budgetDefined: false, upcoming: [] },
    });
    expect(home?.steps).toMatchObject({ ok: true, data: { mine: { primary: null } } });
  });

  it("a signed-in user without a wedding gets no Home, an anonymous one cannot register or dismiss", async () => {
    const lonely = await signInAs(await createUser());
    const home = await loadHomeData(lonely, "00000000-0000-0000-0000-000000000000", {
      today: TODAY,
    });
    expect(home).toBeNull();

    const anon = anonClient();
    expect((await anon.rpc("record_seen")).error).not.toBeNull();
    expect((await dismissWelcome(anon)).ok).toBe(false);
  });

  it("RSVP links and answers never reach 'Novità', though their audit rows exist and hold no answer (QA-10, AC14)", async () => {
    const other = await createWedding();
    const second = await addPartnerB(other);
    const asA = other.founderClient;
    const loadOther = (nowMs?: number) =>
      loadHomeData(second.client, second.user.id, { today: TODAY, ...(nowMs ? { nowMs } : {}) });
    await serviceClient()
      .from("wedding_partners")
      .update({ first_name: "Jolanda" })
      .eq("user_id", second.user.id);
    await asA
      .from("wedding_partners")
      .update({ first_name: "Tito" })
      .eq("user_id", other.founder.id);
    await loadOther(); // first visit of B: what follows is "news" for B

    // Tito does one thing the Home reports, then the whole RSVP life: link, answers, revoke, new link.
    const task = await asA
      .from("tasks")
      .insert({ wedding_id: other.weddingId, title: "Compito di Tito" });
    expect(task.error).toBeNull();
    const group = await newGroup(other, "Famiglia Segreta");
    const ada = await newPerson(other, "Ada", group);
    const link = await newLink(other, { groupId: group });
    const answered = await submitRpc(link.hash, [
      { id: ada, status: "yes", diet: ["vegan"], diet_note: "senza-noci-QA-4417" },
    ]);
    expect(answered.data).toMatchObject({ ok: true });
    const lone = await newPerson(other, "Bea");
    const second_ = await newLink(other, { guestId: lone });
    await revoke(other, second_.linkId);
    await newLink(other, { guestId: lone });

    const back = await loadOther(Date.now() + 2 * HOUR);
    if (!back?.news.ok || back.news.data === null) throw new Error("no news");
    // Ids are random hex: mask them so a short word (e.g. "ada") cannot match inside a uuid.
    const shown = JSON.stringify(back.news.data).replace(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
      "<uuid>",
    );
    expect(back.news.data.map((n) => n.text)).toEqual([
      "Tito ha aggiunto il compito «Compito di Tito»",
    ]);
    for (const word of [
      "rsvp",
      "Famiglia Segreta",
      "Ada",
      "Bea",
      "senza-noci",
      "vegan",
      link.token,
    ]) {
      expect(shown.toLowerCase(), word).not.toContain(word.toLowerCase());
    }

    // The exclusion is the whitelist's doing: the audit rows are there...
    const audit = await serviceClient()
      .from("audit_log")
      .select("table_name,op,old_data,new_data")
      .eq("wedding_id", other.weddingId)
      .in("table_name", ["rsvp_links", "rsvp_responses"]);
    const tables = new Set((audit.data ?? []).map((r) => r.table_name));
    expect(tables).toEqual(new Set(["rsvp_links", "rsvp_responses"]));
    // ...and carry no answer, no preference, no note and no token hash (AC14).
    const text = JSON.stringify(audit.data);
    expect(text).not.toMatch(/"(status|diet|diet_note|token_hash)"/);
    expect(text).not.toContain("senza-noci");
  });

  it("the couple's answers, 'Segna presenza', Annulla and the deadline never reach 'Novità' either (QA-32, FEAT-2026-005)", async () => {
    const other = await createWedding();
    const second = await addPartnerB(other);
    const asA = other.founderClient;
    const loadOther = (nowMs?: number) =>
      loadHomeData(second.client, second.user.id, { today: TODAY, ...(nowMs ? { nowMs } : {}) });
    await serviceClient()
      .from("wedding_partners")
      .update({ first_name: "Jolanda" })
      .eq("user_id", second.user.id);
    await asA
      .from("wedding_partners")
      .update({ first_name: "Tito" })
      .eq("user_id", other.founder.id);
    await loadOther();

    const task = await asA
      .from("tasks")
      .insert({ wedding_id: other.weddingId, title: "Compito di Tito" });
    expect(task.error).toBeNull();
    const group = await newGroup(other, "Famiglia Riservata");
    const eva = await newPerson(other, "Eva", group);
    const ugo = await newPerson(other, "Ugo", group);
    const set = await asA.rpc("rsvp_set_response", {
      p_guest_id: eva,
      p_status: "yes",
      p_diet: ["vegan"],
      p_diet_note: "senza-sesamo-QA-7788",
      p_expected: null as unknown as string,
    });
    expect(set.data).toMatchObject({ ok: true });
    const marked = await asA.rpc("rsvp_mark_presence", { p_ids: [eva, ugo], p_status: "no" });
    expect(marked.error).toBeNull();
    const restored = await asA.rpc("rsvp_restore_responses", {
      p_items: (marked.data as { changed: { id: string; previous: unknown; token: string }[] })
        .changed as never,
    });
    expect(restored.error).toBeNull();
    const until = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
    const deadline = await asA.rpc("rsvp_set_deadline", {
      p_until: until,
      p_expected_version: 0,
    });
    expect(deadline.error).toBeNull();

    const back = await loadOther(Date.now() + 2 * HOUR);
    if (!back?.news.ok || back.news.data === null) throw new Error("no news");
    // Ids are random hex: mask them so a short word (e.g. "ada") cannot match inside a uuid.
    const shown = JSON.stringify(back.news.data).replace(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
      "<uuid>",
    );
    expect(back.news.data.map((n) => n.text)).toEqual([
      "Tito ha aggiunto il compito «Compito di Tito»",
    ]);
    for (const word of [
      "rsvp",
      "Famiglia Riservata",
      "Eva",
      "Ugo",
      "sesamo",
      "vegan",
      "scadenza",
    ]) {
      expect(shown.toLowerCase(), word).not.toContain(word.toLowerCase());
    }
    const audit = await serviceClient()
      .from("audit_log")
      .select("table_name,old_data,new_data")
      .eq("wedding_id", other.weddingId)
      .in("table_name", ["rsvp_responses", "rsvp_settings"]);
    expect(new Set((audit.data ?? []).map((r) => r.table_name))).toEqual(
      new Set(["rsvp_responses", "rsvp_settings"]),
    );
    const answers = JSON.stringify(audit.data!.filter((r) => r.table_name === "rsvp_responses"));
    expect(answers).not.toMatch(/"(status|diet|diet_note)"/);
    expect(JSON.stringify(audit.data)).not.toContain("sesamo");
  });

  it("a guest's gift choice (reserve, cancel, Quota) and the couple's switch and 'Togli' never reach 'Novità'; the audit rows exist and hold no name or token (AC13, FEAT-2026-016)", async () => {
    const other = await createWedding();
    const second = await addPartnerB(other);
    const asA = other.founderClient;
    const loadOther = (nowMs?: number) =>
      loadHomeData(second.client, second.user.id, { today: TODAY, ...(nowMs ? { nowMs } : {}) });
    await serviceClient()
      .from("wedding_partners")
      .update({ first_name: "Jolanda" })
      .eq("user_id", second.user.id);
    await asA
      .from("wedding_partners")
      .update({ first_name: "Tito" })
      .eq("user_id", other.founder.id);
    await loadOther();

    const task = await asA
      .from("tasks")
      .insert({ wedding_id: other.weddingId, title: "Compito di Tito" });
    expect(task.error).toBeNull();
    const group = await newGroup(other, "Famiglia Riservata");
    await newPerson(other, "Ines", group);
    const link = await newLink(other, { groupId: group });
    const regalo = await asA
      .from("gift_items")
      .insert({ wedding_id: other.weddingId, kind: "item", name: "Frullatore finto" })
      .select("id")
      .single();
    const quota = await asA
      .from("gift_items")
      .insert({ wedding_id: other.weddingId, kind: "fund", name: "Viaggio finto" })
      .select("id")
      .single();
    expect(regalo.error).toBeNull();
    expect(quota.error).toBeNull();
    expect((await asA.rpc("gifts_set_visible", { p_visible: true })).error).toBeNull();
    const choose = (item: string, op: "reserve" | "cancel", kind: "item" | "fund" = "item") =>
      serviceClient().rpc("rsvp_gift_choose", {
        p_token_hash: link.hash,
        p_ip_key: null as never,
        p_item_id: item,
        p_op: op,
        p_kind: kind,
      });
    expect((await choose(regalo.data!.id, "reserve")).data).toMatchObject({ outcome: "reserved" });
    expect((await choose(quota.data!.id, "reserve", "fund")).data).toMatchObject({
      outcome: "joined",
    });
    expect((await choose(regalo.data!.id, "cancel")).data).toMatchObject({ outcome: "cancelled" });
    expect((await choose(regalo.data!.id, "reserve")).data).toMatchObject({ outcome: "reserved" });
    const mine = await serviceClient()
      .from("gift_reservations")
      .select("id")
      .eq("item_id", regalo.data!.id)
      .single();
    expect((await asA.rpc("gift_reservation_remove", { p_id: mine.data!.id })).error).toBeNull();
    expect((await asA.rpc("gifts_set_visible", { p_visible: false })).error).toBeNull();

    const back = await loadOther(Date.now() + 2 * HOUR);
    if (!back?.news.ok || back.news.data === null) throw new Error("no news");
    // Ids are random hex: mask them so a short word (e.g. "ada") cannot match inside a uuid.
    const shown = JSON.stringify(back.news.data).replace(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
      "<uuid>",
    );
    expect(back.news.data.map((n) => n.text).filter((t) => /Compito/.test(t))).toEqual([
      "Tito ha aggiunto il compito «Compito di Tito»",
    ]);
    // nothing about the choices: no reservation, participation, list switch or recipient name
    for (const word of [
      "Famiglia Riservata",
      "Ines",
      "prenot",
      "partecip",
      "lista",
      "Frullatore",
    ]) {
      expect(shown.toLowerCase(), word).not.toContain(word.toLowerCase());
    }
    // the audit rows are there, and carry ids only: no name, no token, no hash
    const audit = await serviceClient()
      .from("audit_log")
      .select("table_name,old_data,new_data")
      .eq("wedding_id", other.weddingId)
      .in("table_name", ["gift_reservations", "gift_settings"]);
    expect(new Set((audit.data ?? []).map((r) => r.table_name))).toEqual(
      new Set(["gift_reservations", "gift_settings"]),
    );
    const text = JSON.stringify(audit.data);
    expect(text).not.toContain("Famiglia Riservata");
    expect(text).not.toContain("Ines");
    expect(text).not.toContain(link.token);
    expect(text).not.toMatch(/token_hash/);
  });

  describe("server action", () => {
    it("dismisses the welcome with the session of the caller, and refuses without one", async () => {
      const second = await createWedding();
      const partner = await addPartnerB(second);
      session.client = partner.client;
      expect(await dismissWelcomeAction()).toEqual({ ok: true });
      const row = await partner.client
        .from("user_wedding_state")
        .select("welcome_dismissed_at")
        .eq("user_id", partner.user.id)
        .single();
      expect(row.data?.welcome_dismissed_at).not.toBeNull();

      session.client = anonClient();
      const result = await dismissWelcomeAction();
      expect(result).toMatchObject({ ok: false, code: "session" });
    });
  });
});
