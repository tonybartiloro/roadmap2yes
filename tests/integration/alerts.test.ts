import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  newGroup,
  newLink,
  newPerson,
  newWedding,
  submitRpc,
  type TestLink,
} from "../acceptance/support/rsvp";
import { sql } from "../acceptance/support/sql";
import { pretendBrowser, startStandIn } from "../support/push-stand-in";
import { randomCode, serviceClient, signInAs, type TestWedding } from "../support/supabase";

/**
 * Phone alerts (FEAT-2026-039, ADR-0022) on the real database, against a local stand-in for the push service:
 * the guest's answer is untouched whatever the alerts do, and each row of the outcome table.
 */
const hole = vi.hoisted(() => ({
  open: null as null | ((...args: never[]) => unknown),
  later: [] as (() => Promise<void>)[],
  /** `true` = a database without the migration: every push_* function is missing. */
  oldDatabase: false,
  /** The signed-in client of the server actions. */
  session: null as null | { auth: unknown },
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => hole.session }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/push/transport", () => ({ openRequest: (...args: never[]) => hole.open!(...args) }));
vi.mock("next/server", () => ({ after: (work: () => Promise<void>) => hole.later.push(work) }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => {
    const client = serviceClient();
    if (!hole.oldDatabase) return client;
    return {
      rpc: (name: string, args: never) =>
        name.startsWith("push_")
          ? {
              abortSignal: async () => ({
                data: null,
                error: { code: "PGRST202", message: "Could not find the function" },
              }),
            }
          : client.rpc(name as "rsvp_submit", args),
    };
  },
}));

import { weddingKeys } from "@/features/alerts/keys";
import { afterAnswer, flushAlerts, sendTestAlert } from "@/features/alerts/run";
import { changeCodeAction } from "@/features/auth/actions";
import { submitRsvp } from "@/features/rsvp/public-actions";

const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
let standIn: Awaited<ReturnType<typeof startStandIn>>;
let w: TestWedding;
let group: string;
let anna: string;
let nina: string;
let family: TestLink;
let single: TestLink;
let device: string;
let phone = pretendBrowser();

const hexOf = (value: Buffer) => `\\x${value.toString("hex")}`;

async function switchOn(browser = pretendBrowser()) {
  phone = browser;
  const saved = await w.founderClient.rpc("push_device_save", {
    p_endpoint: browser.endpoint,
    p_p256dh: hexOf(browser.p256dh),
    p_auth: hexOf(browser.auth),
    p_kind: "iPhone",
  });
  expect(saved.error).toBeNull();
  device = (saved.data as { id: string }).id;
}

let turn = 0;
/** A guest's answer that changes something. */
async function answers(link: TestLink, id: string) {
  turn += 1;
  const done = await submitRpc(link.hash, [
    { id, status: "yes", diet: ["vegan"], diet_note: `NOCCIOLE-${turn}` },
  ]);
  expect(done.error).toBeNull();
}

const tell = (link: TestLink) => afterAnswer(link.token, new Date(), 0);
const sent = () => standIn.received.filter((r) => r.path.endsWith(phone.name));
const lastText = () =>
  (JSON.parse(phone.read(sent().at(-1)!.body)) as { notification: { title: string } }).notification
    .title;
const state = () =>
  sql(
    `select coalesce(last_status, '-') || ' ' || pending from public.push_devices where id = '${device}'`,
  );

beforeAll(async () => {
  standIn = await startStandIn();
  hole.open = standIn.open as never;
  w = await newWedding();
  group = await newGroup(w, "Famiglia Finta");
  anna = await newPerson(w, "Anna", group);
  nina = await newPerson(w, "Nina");
  family = await newLink(w, { groupId: group });
  single = await newLink(w, { guestId: nina });
  expect(await weddingKeys(w.weddingId)).not.toBeNull();
});

afterEach(() => {
  standIn.up();
  standIn.answers.clear();
  hole.oldDatabase = false;
  hole.later.length = 0;
});

afterAll(async () => {
  // nothing of these tests may be left for another run's morning job
  sql(`delete from public.push_devices where wedding_id = '${w.weddingId}'`);
  await standIn.close();
});

describe("the guest's answer", () => {
  const form = () => {
    const data = new FormData();
    data.set("p", anna);
    data.set(`status:${anna}`, "yes");
    return data;
  };
  const submit = () => submitRsvp(family.token, { status: "idle" } as never, form());

  it.each(["a silent service", "a service that is down", "a database without the migration"])(
    "is saved and answered at once with %s",
    async (trouble) => {
      await switchOn();
      sql(`delete from public.rsvp_responses where id = '${anna}'`);
      if (trouble === "a silent service") standIn.answers.set(phone.name, 0);
      if (trouble === "a service that is down") standIn.down();
      hole.oldDatabase = trouble === "a database without the migration";
      const from = Date.now();
      const result = await submit();
      expect(result.status).toBe("saved");
      expect(Date.now() - from).toBeLessThan(3000);
      // the alerts only run after the answer has left
      expect(hole.later).toHaveLength(1);
      expect(sent()).toEqual([]);
      expect(sql(`select status from public.rsvp_responses where id = '${anna}'`)).toBe("yes");
      // and whatever they meet, they never throw
      await expect(tell(family)).resolves.toBeUndefined();
      if (hole.oldDatabase) expect(sent()).toEqual([]);
    },
  );
});

describe("the outcome table", () => {
  it("accepted: said, one message for a burst, discreet and with no diet", async () => {
    await switchOn();
    standIn.received.length = 0;
    await answers(family, anna);
    await answers(single, nina);
    await tell(family);
    await tell(single);
    expect(sent()).toHaveLength(1);
    expect(lastText()).toBe("2 risposte nuove");
    expect(phone.read(sent()[0]!.body)).not.toMatch(/NOCCIOLE|vegan|Nina|Famiglia/);
    expect(state()).toBe("sent false");
  });

  it("with names on, the latest invitation; a new alert replaces the one before", async () => {
    await w.founderClient.rpc("push_device_names", { p_device: device, p_show: true });
    standIn.received.length = 0;
    await answers(family, anna);
    await tell(family);
    expect(lastText()).toBe("Famiglia Finta e un altro: 2 sì");
    expect(sent()[0]!.headers["topic"]).toBe("risposte");
  });

  it("no answer in time: counted as said", async () => {
    await switchOn();
    standIn.answers.set(phone.name, 0);
    await answers(family, anna);
    await tell(family);
    expect(state()).toBe("sent false");
  });

  it.each([404, 410])("%i: the device goes by itself", async (status) => {
    await switchOn();
    standIn.answers.set(phone.name, status);
    await answers(family, anna);
    await tell(family);
    expect(state()).toBe("");
  });

  it.each([429, 500, "closed"] as const)(
    "%s: still to say, and the morning job says it",
    async (status) => {
      await switchOn();
      if (status === "closed") standIn.down();
      else standIn.answers.set(phone.name, status);
      await answers(family, anna);
      await tell(family);
      expect(state()).toBe("retry true");
      standIn.up();
      standIn.answers.clear();
      standIn.received.length = 0;
      await flushAlerts(null, new Date());
      expect(sent()).toHaveLength(1);
      expect(state()).toBe("sent false");
    },
  );

  it.each([400, 401, 403])(
    "%i: a code in the log and the page asks to switch on again",
    async (status) => {
      await switchOn();
      standIn.answers.set(phone.name, status);
      logged.mockClear();
      await answers(family, anna);
      await tell(family);
      expect(state()).toBe("refused false");
      expect(logged.mock.calls).toContainEqual([`[push] http_${status}`]);
    },
  );
});

describe("a new code (the other devices are signed out)", () => {
  it("stops the alerts of every device but the one in use", async () => {
    const own = await newWedding();
    const other = await signInAs(own.founder);
    const [here, lost] = [pretendBrowser(), pretendBrowser()];
    for (const browser of [here, lost]) {
      const saved = await own.founderClient.rpc("push_device_save", {
        p_endpoint: browser.endpoint,
        p_p256dh: hexOf(browser.p256dh),
        p_auth: hexOf(browser.auth),
        p_kind: "Android",
      });
      expect(saved.error).toBeNull();
    }
    const form = new FormData();
    const code = randomCode();
    form.set("currentCode", own.founder.code);
    form.set("newCode", code);
    form.set("push", here.endpoint);
    hole.session = own.founderClient;
    const done = await changeCodeAction({ status: "idle" } as never, form);
    expect(done.status).toBe("success");
    // the other session is over ...
    expect((await other.auth.refreshSession()).error).not.toBeNull();
    // ... and its alerts with it
    expect(
      sql(`select endpoint from public.push_devices where wedding_id = '${own.weddingId}'`),
    ).toBe(here.endpoint);
    sql(`delete from public.push_devices where wedding_id = '${own.weddingId}'`);
  });
});

describe("the rest", () => {
  it("two runs together send one alert", async () => {
    await switchOn();
    await answers(family, anna);
    await serviceClient().rpc("push_note", { p_token_hash: family.hash });
    standIn.received.length = 0;
    await Promise.all([
      flushAlerts(w.weddingId, new Date()),
      flushAlerts(w.weddingId, new Date()),
      flushAlerts(w.weddingId, new Date()),
    ]);
    expect(sent()).toHaveLength(1);
  });

  it("opening the app starts the count again; the couple's own answers are not told", async () => {
    standIn.received.length = 0;
    const seen = await w.founderClient.rpc("push_seen", { p_endpoint: phone.endpoint });
    expect(seen.data).toBe(device);
    await answers(single, nina);
    await tell(single);
    expect(lastText()).toBe("È arrivata una risposta");
    standIn.received.length = 0;
    const row = await w.founderClient.from("rsvp_responses").select("updated_at").eq("id", nina);
    const set = await w.founderClient.rpc("rsvp_set_response", {
      p_guest_id: nina,
      p_status: "no",
      p_diet: [],
      p_diet_note: null as never,
      p_expected: row.data![0]!.updated_at,
    });
    expect(set.error).toBeNull();
    await tell(single);
    expect(sent()).toEqual([]);
  });

  it("a test alert goes to the asking device only, five times in ten minutes", async () => {
    const user = sql(`select user_id from public.push_devices where id = '${device}'`);
    standIn.received.length = 0;
    const now = new Date();
    for (let i = 0; i < 5; i += 1) expect(await sendTestAlert(device, user, now)).toBe("sent");
    expect(await sendTestAlert(device, user, now)).toBe("limit");
    expect(lastText()).toBe("Avviso di prova: gli avvisi funzionano");
    expect(standIn.received.every((r) => r.path.endsWith(phone.name))).toBe(true);
    const other = await newWedding();
    const stranger = (await other.founderClient.auth.getUser()).data.user!.id;
    expect(await sendTestAlert(device, stranger, now)).toBe("gone");
  });

  it("another wedding reads nothing and removes nothing; nobody reads an address", async () => {
    const other = await newWedding();
    const mine = await other.founderClient.from("push_devices").select("id");
    expect(mine.data).toEqual([]);
    const removed = await other.founderClient.rpc("push_device_remove", {
      p_endpoint: phone.endpoint,
    });
    expect(removed.data).toBe(false);
    for (const column of ["endpoint", "p256dh", "auth"]) {
      const read = await w.founderClient.from("push_devices").select(column);
      expect(read.error?.code, column).toBe("42501");
    }
  });

  it("if the secret of the server changes, new keys take the place of the old ones", async () => {
    const before = (await weddingKeys(w.weddingId))!.publicKey.toString("hex");
    expect((await weddingKeys(w.weddingId))!.publicKey.toString("hex")).toBe(before);
    vi.stubEnv("RSVP_LINK_SECRET", "another-fake-secret-0123456789abcdefghij");
    const after = (await weddingKeys(w.weddingId))!.publicKey.toString("hex");
    vi.unstubAllEnvs();
    expect(after).not.toBe(before);
    expect(state()).toBe("");
  });

  it("logs codes only", () => {
    for (const call of logged.mock.calls) {
      expect(String(call[0])).toMatch(/^\[(push|rsvp)\] [\w:]+$/);
      expect(call).toHaveLength(1);
    }
  });
});
