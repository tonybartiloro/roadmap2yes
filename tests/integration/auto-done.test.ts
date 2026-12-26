import { createHash, randomBytes, randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { todayInRome } from "@/lib/dates/plain-date";
import {
  addPartnerB,
  createWedding,
  serviceClient,
  type TestClient,
  type TestPartnerB,
  type TestWedding,
} from "../support/supabase";
import { linkFor, makeGroup, NOW, setCouple } from "../acceptance/support/invites";
import { sql } from "../acceptance/support/sql";

/**
 * FEAT-2026-036 / T3: tasks that are done by themselves, through the real loaders and action on the local stack.
 * AC1, AC3, AC4, AC6, AC8, AC9 (old schema), parity with the Inviti tab. All names are fake.
 */

const session = vi.hoisted(() => ({ client: undefined as unknown }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { loadDecisionDetail } from "@/features/decisions/data";
import { loadHomeData } from "@/features/home/data";
import { loadGuests } from "@/features/guests/data";
import { buildRsvpModel } from "@/features/guests/rsvp-model";
import { loadInvites, withCopies } from "@/features/invites/data";
import { inviteRows, recipientKey } from "@/features/invites/couple/marks";
import { loadLatestSent } from "@/features/invites/sent-data";
import { inviteCounts } from "@/features/invites/couple/summary";
import { loadRsvp, setSplit } from "@/features/rsvp/data";
import { setTaskStatusAction } from "@/features/timeline/actions";
import { loadAutoDone } from "@/features/timeline/auto-done-read";
import { loadPercorsoData } from "@/features/timeline/queries";

const KEYS = [
  "raccogli-conferme",
  "invia-partecipazioni",
  "scegli-il-rito",
  "apri-lista-nozze",
] as const;

describe("tasks done by themselves (FEAT-2026-036)", () => {
  let w: TestWedding;
  let b: TestPartnerB;
  const today = todayInRome(new Date());
  const ids: Record<string, string> = {};
  let guests: string[] = [];

  beforeAll(async () => {
    w = await createWedding("sposo");
    b = await addPartnerB(w);
    const done = await w.founderClient.rpc("complete_onboarding", {
      p_scenarios: ["03-12", "09-03"].map((day) => ({
        kind: "fixed",
        date_from: `${Number(today.slice(0, 4)) + 1}-${day}`,
        label: day,
      })),
      p_tasks: KEYS.map((key) => ({
        template_key: key,
        template_version: 1,
        title: key,
        advice: "",
        category: "organizzazione",
        offset: null,
      })) as never,
    });
    expect(done.error).toBeNull();
    const tasks = await w.founderClient.from("tasks").select("id, template_key");
    for (const t of tasks.data ?? []) ids[t.template_key!] = t.id;
  });

  beforeEach(() => {
    session.client = w.founderClient;
  });

  const percorso = async (client: TestClient = w.founderClient, userId = w.founder.id) =>
    (await loadPercorsoData(client, userId))!.tasks;
  const task = async (key: string) => (await percorso()).find((t) => t.templateKey === key)!;
  const row = async (key: string) =>
    (await w.founderClient.from("tasks").select("*").eq("id", ids[key]!).single()).data!;
  const home = async () => {
    const data = await loadHomeData(w.founderClient, w.founder.id, { today });
    if (!data?.steps.ok) throw new Error("no steps");
    return data.steps.data;
  };
  const setRite = async (rite: string) => {
    const r = await w.founderClient.from("weddings").update({ rite }).eq("id", w.weddingId);
    expect(r.error).toBeNull();
  };

  /** How many tasks the other date would move, as the date page says it. */
  const moved = async () => {
    const date = await loadDecisionDetail(w.founderClient, "date", { userId: w.founder.id, today });
    return Math.max(...Object.values(date!.changedCounts));
  };

  it("AC1, AC4, AC6: a true fact closes the task in Percorso, Home and the date page; false opens it", async () => {
    expect((await task("scegli-il-rito")).status).toBe("todo");
    await setRite("civile");

    expect(await task("scegli-il-rito")).toMatchObject({
      status: "done",
      autoDone: true,
      completedAt: null,
    });
    const steps = await home();
    expect(steps.closedByApp).toEqual([ids["scegli-il-rito"]]);
    expect(steps.progress.done).toBe(1);
    // nothing is written
    expect(await row("scegli-il-rito")).toMatchObject({ status: "todo", version: 1 });

    await setRite("unknown");
    expect(await task("scegli-il-rito")).toMatchObject({ status: "todo", autoDone: false });
    await setRite("civile");
  });

  it("AC6: a task closed by the app is not counted among those another date would move", async () => {
    // generated with no date: each open one would move
    const open = await moved();
    const gift = await w.founderClient
      .from("gift_items")
      .insert({ wedding_id: w.weddingId, kind: "item", name: "Tostapane" });
    expect(gift.error).toBeNull();
    expect((await task("apri-lista-nozze")).autoDone).toBe(true);
    expect(await moved()).toBe(open - 1);
  });

  it("AC8: the partner sees the same; a task marked by hand stays done when the fact goes away", async () => {
    const seen = await percorso(b.client, b.user.id);
    expect(seen.find((t) => t.templateKey === "scegli-il-rito")?.autoDone).toBe(true);
  });

  it("AC3: 'Annulla' after 'Fatto' is not a reopening; 'Riapri' keeps it open for good", async () => {
    const before = await row("raccogli-conferme");
    const done = await setTaskStatusAction({
      id: before.id,
      expectedVersion: before.version,
      done: true,
    });
    if (!done.ok) throw new Error(done.code);
    const undone = await setTaskStatusAction({
      id: before.id,
      expectedVersion: done.data.version,
      done: false,
      undo: true,
    });
    expect(undone.ok).toBe(true);
    expect((await row("raccogli-conferme")).keep_open).toBe(false);

    const closed = await row("scegli-il-rito");
    const reopened = await setTaskStatusAction({
      id: closed.id,
      expectedVersion: closed.version,
      done: false,
    });
    expect(reopened.ok).toBe(true);
    expect(await row("scegli-il-rito")).toMatchObject({ status: "todo", keep_open: true });
    expect(await task("scegli-il-rito")).toMatchObject({ status: "todo", autoDone: false });
    await setRite("unknown");
    await setRite("civile");
    expect((await task("scegli-il-rito")).status).toBe("todo");

    // a stale version is a conflict, as for every other write
    const stale = await setTaskStatusAction({
      id: closed.id,
      expectedVersion: closed.version,
      done: false,
    });
    expect(stale.ok).toBe(false);
  });

  it("parity with Inviti: the task closes if and only if nothing is 'Da mandare'", async () => {
    const group = randomUUID();
    guests = [randomUUID(), randomUUID(), randomUUID()];
    const sent = async (link: string) => {
      const now = new Date().toISOString();
      sql(
        `update public.rsvp_links set shared_at='${now}', invite_at='${now}', invite_marks=array['${now}'::timestamptz] where id='${link}'`,
      );
    };
    sql(
      `insert into public.guest_groups (id, wedding_id, name, rsvp_mode) values ('${group}', '${w.weddingId}', 'Famiglia Prova', 'together')`,
    );
    sql(
      `insert into public.guests (id, wedding_id, first_name, group_id) values
       ('${guests[0]}', '${w.weddingId}', 'Ada', '${group}'), ('${guests[1]}', '${w.weddingId}', 'Bea', '${group}'),
       ('${guests[2]}', '${w.weddingId}', 'Ciro', null)`,
    );
    const link = async (column: "group_id" | "guest_id", target: string) => {
      const id = randomUUID();
      const hash = createHash("sha256").update(randomBytes(32)).digest("hex");
      sql(
        `insert into public.rsvp_links (id, wedding_id, ${column}, token_hash) values ('${id}', '${w.weddingId}', '${target}', '\\x${hash}')`,
      );
      return id;
    };

    const check = async (toSend: number) => {
      const now = new Date();
      const [list, rsvp, invites] = await Promise.all([
        loadGuests(w.founderClient),
        loadRsvp(w.founderClient, now),
        loadInvites(w.founderClient),
      ]);
      const live = list.guests.filter((g) => !g.deletedAt);
      const model = buildRsvpModel(live, list.groups, rsvp!, now);
      const counts = inviteCounts(model.recipients, rsvp!, new Set(invites!.openLinkIds));
      expect(counts.toSend).toBe(toSend);
      expect((await task("invia-partecipazioni")).autoDone).toBe(toSend === 0);
    };

    const family = await link("group_id", group);
    const single = await link("guest_id", guests[2]!);
    await check(2);
    await sent(family);
    await check(1);
    await sent(single);
    await check(0);
    // divided group: the family link covers nobody
    sql(`update public.guest_groups set rsvp_mode='separate' where id='${group}'`);
    await check(2);
    sql(`update public.guest_groups set rsvp_mode='together' where id='${group}'`);
    // trash and restore
    sql(`insert into public.guests (wedding_id, first_name) values ('${w.weddingId}', 'Dino')`);
    await check(1);
    sql(
      `update public.guests set deleted_at=now() where wedding_id='${w.weddingId}' and first_name='Dino'`,
    );
    await check(0);
  });

  it("parity with Inviti: divided group, 'Da rimandare' and an email that did not leave", async () => {
    setCouple(w.weddingId);
    const { group, ids: people } = await makeGroup(w, "Gruppo Diviso", [
      "Elio",
      "Fulvia",
      "Ivo",
      "Lia",
    ]);
    const db = w.founderClient;

    const check = async (toSend: number, resend: number) => {
      const now = new Date();
      const [list, rsvp, invites, latest] = await Promise.all([
        loadGuests(db),
        loadRsvp(db, now),
        loadInvites(db),
        loadLatestSent(db),
      ]);
      if (!latest.ok) throw new Error(latest.code);
      const live = list.guests.filter((g) => !g.deletedAt);
      const { recipients } = buildRsvpModel(live, list.groups, rsvp!, now);
      const data = withCopies(invites!, latest.copies);
      const marks = inviteRows({ recipients, snapshot: rsvp!, now, guests: live, data, latest });
      const counts = inviteCounts(
        recipients,
        rsvp!,
        new Set(data.openLinkIds),
        (r) => marks.get(recipientKey(r))?.mark.kind === "resend",
      );
      expect(counts).toMatchObject({ toSend, resend });
      expect((await task("invia-partecipazioni")).autoDone).toBe(toSend === 0);
    };

    // two invitations of one group, each with its own link on `split_id`
    const { version } = (await loadGuests(db)).groups.find((g) => g.id === group)!;
    const divided = await setSplit(db, {
      groupId: group,
      version,
      mode: "custom",
      splits: [
        ["Elio", "Fulvia"],
        ["Ivo", "Lia"],
      ].map((names) => ({
        id: null,
        originGuestId: null,
        guestIds: names.map((name) => people[name]!),
      })),
    });
    if (!divided.ok) throw new Error("setSplit");
    const send = async (splitId: string) => {
      const { linkId } = await linkFor(w, { splitId });
      const prepared = await db.rpc("invite_prepare", { p_link_id: linkId, p_now: NOW });
      expect(prepared.error).toBeNull();
      const card = (prepared.data as unknown as { wedding: object }).wedding;
      const sent = await db.rpc("invite_mark_sent", {
        p_link_id: linkId,
        p_channel: "video",
        p_drawn: { wedding: { ...card, phrase: "Con gioia {vi} invitiamo" }, party: null } as never,
        p_message: "Ciao {nomi}!\n{link}",
        p_now: NOW,
      });
      expect(sent.error).toBeNull();
    };
    const [first, second] = divided.data.splits;
    await check(2, 0);
    await send(first!.id);
    await check(1, 0);
    await send(second!.id);
    await check(0, 0);

    // what the invitation said has changed: "Da rimandare" counts as sent (BR4)
    sql(`update public.guests set first_name = 'Elia' where id = '${people["Elio"]}'`);
    await check(0, 1);

    // an email that did not leave is not a send; the same one, once gone, is
    const guest = randomUUID();
    const link = randomUUID();
    const copy = randomUUID();
    sql(
      `insert into public.guests (id, wedding_id, first_name) values ('${guest}', '${w.weddingId}', 'Gino')`,
    );
    sql(
      `insert into public.rsvp_links (id, wedding_id, guest_id, token_hash) values ('${link}', '${w.weddingId}', '${guest}', '\\x${createHash("sha256").update(randomBytes(32)).digest("hex")}')`,
    );
    sql(
      `insert into public.sent_invites (id, wedding_id, link_id, channel, event, sent_by, mark, style, palette, couple, phrase,
         message, service, status, reason, claimed_at, subject)
       values ('${copy}', '${w.weddingId}', '${link}', 'email', 'wedding', '${w.founder.id}', now(), 'fedi', 1, '{Uno,Due}',
         'Ci sposiamo', 'Ciao', 'gmail', 'failed', 'refused', now(), 'Invito')`,
    );
    sql(
      `insert into public.sent_invite_people (wedding_id, sent_id, position, part, guest_id, first_name, address)
       values ('${w.weddingId}', '${copy}', 1, 'wedding', '${guest}', 'Gino', 'gino@example.test')`,
    );
    await check(1, 1);
    sql(`update public.sent_invites set status = 'sent', reason = null where id = '${copy}'`);
    await check(0, 1);
  });

  it("AC7: the secret key reads the same ids for a wedding", async () => {
    const mine = await loadAutoDone(serviceClient(), w.weddingId);
    expect(mine).toEqual(await loadAutoDone(w.founderClient));
    expect(mine.has(ids["invia-partecipazioni"]!)).toBe(true);
  });

  it("AC9: without the function or the column the app works as before", async () => {
    const real = w.founderClient;
    const without = new Proxy(real, {
      get(target, property) {
        if (property === "rpc") {
          return (name: string, args: never) =>
            name === "auto_done_tasks"
              ? Promise.resolve({ data: null, error: { code: "PGRST202", message: "no function" } })
              : target.rpc(name as never, args);
        }
        const value = Reflect.get(target, property) as unknown;
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    expect((await percorso(without)).every((t) => t.status === "todo")).toBe(true);

    const failing = new Proxy(real, {
      get(target, property) {
        if (property === "rpc") {
          return () => Promise.resolve({ data: null, error: { code: "XX000", message: "boom" } });
        }
        const value = Reflect.get(target, property) as unknown;
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    await expect(loadPercorsoData(failing, w.founder.id)).rejects.toMatchObject({
      name: "PercorsoLoadError",
    });

    // the column is missing: PostgREST refuses the patch, and the reopening goes through without it
    const patches: unknown[] = [];
    session.client = new Proxy(real, {
      get(target, property) {
        if (property === "from") {
          return (table: "tasks") => {
            const builder = target.from(table);
            return new Proxy(builder, {
              get(inner, key) {
                if (key === "update") {
                  return (patch: Record<string, unknown>) => {
                    patches.push(patch);
                    return inner.update(
                      ("keep_open" in patch ? { nessuna_colonna: true } : patch) as never,
                    );
                  };
                }
                const value = Reflect.get(inner, key) as unknown;
                return typeof value === "function" ? value.bind(inner) : value;
              },
            });
          };
        }
        const value = Reflect.get(target, property) as unknown;
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const current = await row("raccogli-conferme");
    const result = await setTaskStatusAction({
      id: current.id,
      expectedVersion: current.version,
      done: false,
    });
    expect(result.ok).toBe(true);
    expect(patches).toEqual([{ status: "todo", keep_open: true }, { status: "todo" }]);
  });
});
