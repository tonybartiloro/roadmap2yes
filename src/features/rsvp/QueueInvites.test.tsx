// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav }));
vi.mock("next/font/google", () => {
  const font = () => ({ style: { fontFamily: "serif" }, variable: "font" });
  return { Cormorant_Garamond: font, Italiana: font };
});
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
const actions = vi.hoisted(() => ({
  prepareInviteAction: vi.fn(),
  markSentAction: vi.fn(),
  unmarkSentAction: vi.fn(),
  openInviteAction: vi.fn(),
  lastSentAction: vi.fn(),
}));
vi.mock("@/features/invites/send-actions", () => actions);
const rsvp = vi.hoisted(() => ({
  createLinksAction: vi.fn(),
  getLinkUrlAction: vi.fn(),
  markSharedAction: vi.fn(),
  unmarkSharedAction: vi.fn(),
}));
vi.mock("./actions", () => rsvp);
vi.mock("@/features/invites/couple/InvitePreview", () => ({
  InvitePreview: ({ heading }: { heading: string }) => <h4 data-testid="live">{heading}</h4>,
}));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

import type { InviteContent } from "@/domain/invites";
import {
  STILL_OPEN,
  type DrawnPart,
  type PreparedInvite,
} from "@/features/invites/couple/send-invite";
import { DEFAULT_SETTINGS, NO_TEXTS, type InvitesData } from "@/features/invites/data";
import { createVideoRunner } from "@/features/invites/files/runner";
import { SHARE_BACK_MS, SHARE_OPEN_MS } from "@/features/invites/files/share";
import type { VideoOptions } from "@/features/invites/files/video";
import { MARK_UNSURE, type InviteSendSource } from "./invite-send";
import { QueueSheet } from "./QueueSheet";
import { DOUBLE_TAP_MS } from "./QueueInvites";
import type { Recipient, RsvpLink, RsvpSnapshot } from "./view";

const ok = <T,>(data: T) => ({ ok: true as const, data });
const no = (code: string) => ({ ok: false as const, code, message: "x" });
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((a, b) => ((resolve = a), (reject = b)));
  return { promise, resolve, reject };
};
const abort = () => new DOMException("no", "AbortError");
const AT = "2027-06-14T10:00:00.123456+00:00";
const NOW = new Date("2027-06-01T10:00:00Z");

// ---------------------------------------------------------------- four recipients, one name each

const NAMES = ["Anna", "Luca", "Marta", "Paolo"] as const;
type Name = (typeof NAMES)[number];
const person = (name: Name): Recipient => ({ kind: "guest", id: name, name, memberIds: [name] });
const link = (name: Name, extra: Partial<RsvpLink> = {}): RsvpLink => ({
  id: `link-${name}`,
  groupId: null,
  guestId: name,
  working: true,
  revokedAt: null,
  sharedAt: null,
  inviteAt: null,
  createdAt: "2027-01-01T00:00:00Z",
  ...extra,
});
/** The page's data; `shared`: who it says has it already. */
const snap = (shared: readonly Name[] = [], extra: Partial<RsvpSnapshot> = {}): RsvpSnapshot => ({
  expiresOn: "2027-10-03",
  links: NAMES.map((n) => link(n, shared.includes(n) ? { sharedAt: AT, inviteAt: AT } : {})),
  resendGuestIds: [],
  responses: [],
  ...extra,
});
const data: InvitesData = {
  settings: DEFAULT_SETTINGS,
  texts: NO_TEXTS,
  date: "2027-06-12",
  datePeriod: false,
  place: "Villa Aurora, Siena",
  openLinkIds: [],
};
const invite: InviteSendSource = {
  data,
  partnerA: "Jolanda",
  partnerB: "Tito",
  guests: NAMES.map((n) => ({ id: n, firstName: n, category: "adult" as const })),
};
const urlOf = (linkId: string) => `https://example.test/rsvp/${linkId}`;
const card = (names: readonly string[], extra: Partial<DrawnPart> = {}): DrawnPart => ({
  event: "wedding",
  style: DEFAULT_SETTINGS.weddingStyle,
  palette: DEFAULT_SETTINGS.weddingPalette,
  couple: ["Jolanda", "Tito"],
  date: "2027-06-12",
  time: null,
  place: "Villa Aurora, Siena",
  phrase: null,
  people: names.map((first_name) => ({ id: first_name, first_name })),
  ...extra,
});
const prepared = (linkId: string, extra: Partial<PreparedInvite> = {}): PreparedInvite => ({
  drawn: { wedding: card([linkId.replace("link-", "")]), party: null },
  chat: { wedding: null, party: null },
  url: urlOf(linkId),
  opens: false,
  oldLink: false,
  last: null,
  ...extra,
});
const textFor = (name: string) =>
  `Ciao ${name}, questo è il nostro invito! Per aprirlo e rispondere:\n${urlOf(`link-${name}`)}`;

// ---------------------------------------------------------------- the videos, by hand

type Work = {
  who: string;
  options: VideoOptions;
  file: File;
  over: boolean;
  finish: () => void;
  /** The phone took it away in the background. */
  lose: () => void;
};
let works: Work[];
let auto: boolean;
let format: () => Promise<{ codec: string } | null>;
const make = (content: InviteContent, options: VideoOptions) =>
  new Promise<File>((resolve, reject) => {
    const who = content.names.join(" ");
    const file = new File([who], "invito.mp4", { type: "video/mp4" });
    const work: Work = {
      who,
      options,
      file,
      over: false,
      finish: () => {
        work.over = true;
        resolve(file);
      },
      lose: () => {
        work.over = true;
        reject(Object.assign(new Error("lost"), { name: "VideoError", reason: "lost" }));
      },
    };
    options.signal.addEventListener("abort", () => {
      work.over = true;
      reject(options.signal.reason);
    });
    works.push(work);
    if (auto) work.finish();
  });
const createRunner: typeof createVideoRunner = (options) =>
  createVideoRunner({ ...options, make, format: () => format() as never });
const work = (who: string) => works.filter((w) => w.who === who).at(-1)!;
const finish = (who: string) => act(async () => work(who).finish());

// ---------------------------------------------------------------- the phone

let shares: { data: ShareData; answer: ReturnType<typeof deferred<void>> }[];
const order: string[] = [];
function browser(can: { files?: boolean; share?: boolean } = {}) {
  const it = navigator as unknown as Record<string, unknown>;
  delete it["share"];
  delete it["canShare"];
  if (can.share === false) return;
  Object.defineProperty(navigator, "share", {
    configurable: true,
    value: vi.fn((payload: ShareData) => {
      order.push("share");
      const answer = deferred<void>();
      shares.push({ data: payload, answer });
      return answer.promise;
    }),
  });
  Object.defineProperty(navigator, "canShare", {
    configurable: true,
    value: (payload: ShareData) => (payload.files ? can.files !== false : true),
  });
}
const shared = () => act(async () => shares.at(-1)!.answer.resolve());
let hidden = false;
const view = (visible: boolean) =>
  act(async () => {
    hidden = !visible;
    document.dispatchEvent(new Event("visibilitychange"));
  });

// ---------------------------------------------------------------- the queue

type Props = React.ComponentProps<typeof QueueSheet>;
const props = (extra: Partial<Props> = {}): Props => ({
  recipients: NAMES.map(person),
  snapshot: snap(),
  dateChosen: true,
  couple: ["Jolanda", "Tito"],
  firstNamesOf: (r) => [r.name],
  invite,
  now: NOW,
  onOpenChange: vi.fn(),
  createRunner,
  ...extra,
});
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const tap = (name: string) => userEvent.click(button(name));
/** Past the moment in which a tap is the second half of the one before. */
const settle = () =>
  act(async () => new Promise<void>((done) => setTimeout(done, DOUBLE_TAP_MS + 30)));
const on = async (name: string) => {
  await screen.findByRole("heading", { name });
  await screen.findByText(new RegExp(`^Dopo il testo l'app aggiunge il link: .*link-${name}$`));
  await settle();
};
const open = async (extra: Partial<Props> = {}) => {
  const result = render(<QueueSheet {...props(extra)} />);
  await on("Anna");
  return result;
};
const sendCurrent = async () => {
  await waitFor(() => expect(button("Manda l'invito").disabled).toBe(false));
  await tap("Manda l'invito");
  await shared();
};
const counter = (text: string) => screen.findByText(text);

beforeEach(() => {
  vi.resetAllMocks();
  works = [];
  auto = true;
  format = async () => ({ codec: "avc1.42e01f" });
  shares = [];
  order.length = 0;
  hidden = false;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  browser();
  actions.prepareInviteAction.mockImplementation(async ({ linkId }: { linkId: string }) =>
    ok(prepared(linkId)),
  );
  actions.markSentAction.mockImplementation(async ({ linkId }: { linkId: string }) => {
    order.push("mark");
    return ok({ sentId: `sent-${linkId}`, sentAt: AT });
  });
  actions.unmarkSentAction.mockResolvedValue(ok({ restored: true, opens: false }));
  actions.lastSentAction.mockResolvedValue(ok({ last: null, opens: false }));
  actions.openInviteAction.mockResolvedValue(ok({ mark: AT }));
  rsvp.getLinkUrlAction.mockImplementation(async ({ linkId }: { linkId: string }) =>
    ok({ url: urlOf(linkId) }),
  );
  rsvp.markSharedAction.mockResolvedValue(ok({ previous: { shared_at: null } }));
  Object.defineProperty(document, "execCommand", {
    configurable: true,
    value: vi.fn(() => {
      order.push("copy");
      return true;
    }),
  });
  URL.createObjectURL = vi.fn(() => "blob:finto");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});
afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  // one share at a time in the whole page: none is left open for the next test
  for (const s of shares) s.answer.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
});

describe("the queue with the video (AC11)", () => {
  it("four in a row: one tap each sends video, text and link of THAT person; focus, count and end", async () => {
    await open();
    for (const [i, name] of NAMES.entries()) {
      await on(name);
      expect(document.activeElement).toBe(screen.getByRole("heading", { name }));
      expect(screen.getByText(`${i === 3 ? "Ne resta" : "Ne restano"} ${4 - i} su 4`)).toBeTruthy();
      order.length = 0;
      await sendCurrent();
      expect(order.slice(0, 3)).toEqual(["copy", "mark", "share"]);
      expect(shares.at(-1)!.data).toEqual({ files: [work(name).file], text: textFor(name) });
      expect(actions.markSentAction).toHaveBeenLastCalledWith({
        linkId: `link-${name}`,
        channel: "video",
        drawn: {
          wedding: {
            ...card([name]),
            phrase: "Con gioia {vi} invitiamo al nostro matrimonio",
          },
          party: null,
        },
        message: "Ciao {nomi}, questo è il nostro invito! Per aprirlo e rispondere:\n{link}",
      });
      expect(await screen.findByText(`Appena segnato: ${name}`)).toBeTruthy();
      expect(screen.getByText(/incollalo: è già copiato/)).toBeTruthy();
    }
    expect(await screen.findByRole("heading", { name: "Hai mandato tutti i link" })).toBeTruthy();
    expect(works.map((w) => w.who)).toEqual([...NAMES]); // each made once
  });

  it("makes only the next one ahead, adopts it at once, and draws one thing at a time", async () => {
    auto = false;
    await open();
    expect(works.map((w) => w.who)).toEqual(["Anna"]);
    expect(screen.getByTestId("invite-preview-still")).toBeTruthy();
    await finish("Anna");
    expect(works.map((w) => w.who)).toEqual(["Anna", "Luca"]);
    expect(button("Manda l'invito").disabled).toBe(false);
    // Luca's is being drawn: Anna's preview stands still, and starts when it is over
    expect(screen.queryByTestId("live")).toBeNull();
    await finish("Luca");
    expect((await screen.findByTestId("live")).textContent).toBe("Anteprima per Anna");
    expect(works).toHaveLength(2); // nobody else yet
    await tap("Manda l'invito");
    await shared();
    await on("Luca");
    expect(button("Manda l'invito").disabled).toBe(false);
    expect(works.map((w) => w.who)).toEqual(["Anna", "Luca", "Marta"]);
    await tap("Manda l'invito");
    expect(shares.at(-1)!.data.files![0]).toBe(work("Luca").file);
  });

  it("nothing is made with the page hidden; lost on the way, it is made again without errors", async () => {
    auto = false;
    await open();
    await view(false);
    await finish("Anna");
    expect(works).toHaveLength(1); // Luca's waits
    await view(true);
    await waitFor(() => expect(works.map((w) => w.who)).toEqual(["Anna", "Luca"]));
    // taken away in the background, then adopted
    await tap("Salta");
    await on("Luca");
    await view(false);
    const before = works.length;
    await act(async () => work("Luca").lose());
    await view(true);
    await waitFor(() => expect(works).toHaveLength(before + 1));
    expect(screen.queryByRole("alert")).toBeNull();
    await finish("Luca");
    expect(button("Manda l'invito").disabled).toBe(false);
  });

  it("says 'Video pronto' once for each person, never the percents", async () => {
    auto = false;
    await open();
    const said = screen
      .getAllByRole("status")
      .find((el) => el.className.includes("sr-only")) as HTMLElement;
    const heard: string[] = [];
    new MutationObserver(() => heard.push(said.textContent)).observe(said, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    for (const p of [0.2, 0.5, 0.8]) await act(async () => work("Anna").options.onProgress!(p));
    expect(screen.getByText("Preparo il video… 80%")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("80");
    await finish("Anna");
    await finish("Luca");
    await tap("Manda l'invito");
    await shared();
    await on("Luca");
    expect(heard).toEqual(["Video pronto per Anna.", "Video pronto per Luca."]);
  });

  it("past 60 s it offers the message alone and goes on; the next is not held", async () => {
    auto = false;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open();
    await act(async () => vi.advanceTimersByTimeAsync(61_000));
    expect(
      screen.getAllByText("Ci sta mettendo troppo. Puoi mandare solo il messaggio.").length,
    ).toBeGreaterThan(0);
    expect(button("Manda solo il messaggio").dataset["variant"]).not.toBe("outline");
    expect(work("Anna").over).toBe(false);
    act(() => button("Manda solo il messaggio").click());
    await shared();
    await act(async () => vi.advanceTimersByTimeAsync(500));
    expect(actions.markSentAction.mock.calls[0]![0].channel).toBe("message");
    expect(screen.getByRole("heading", { name: "Luca" })).toBeTruthy();
    expect(works.map((w) => w.who)).toEqual(["Anna", "Luca"]);
  });

  it("Annulla stops the video of this one only", async () => {
    auto = false;
    await open();
    await tap("Annulla");
    expect(screen.getByText("Video annullato.")).toBeTruthy();
    expect(button("Manda l'invito").disabled).toBe(true);
    await tap("Prepara il video");
    await waitFor(() => expect(works).toHaveLength(2));
    await tap("Annulla");
    await tap("Salta");
    await on("Luca");
    await waitFor(() => expect(work("Luca").over).toBe(false));
  });
});

describe("'Con il video' (AC11)", () => {
  it("is on, at the start only; off, the message with the link leaves for everybody and no video is made", async () => {
    await open();
    const choice = screen.getByRole("switch", { name: "Con il video" });
    expect(choice.getAttribute("aria-checked")).toBe("true");
    expect(
      screen.getByText("Spento: manda solo il messaggio con il link; conta come invito mandato."),
    ).toBeTruthy();
    await userEvent.click(choice);
    expect(screen.queryByRole("button", { name: "Manda l'invito" })).toBeNull();
    works = [];
    for (const name of ["Anna", "Luca"]) {
      await on(name);
      await tap("Manda solo il messaggio");
      expect(shares.at(-1)!.data).toEqual({ text: textFor(name) });
      await shared();
      await screen.findByText(`Appena segnato: ${name}`);
      expect(screen.queryByRole("switch")).toBeNull();
    }
    expect(actions.markSentAction.mock.calls.map(([sent]) => [sent.linkId, sent.channel])).toEqual([
      ["link-Anna", "message"],
      ["link-Luca", "message"],
    ]);
    expect(works).toHaveLength(0);
  });

  it("can be chosen before the missing links are created", async () => {
    const some = snap();
    render(
      <QueueSheet
        {...props({
          snapshot: { ...some, links: some.links.filter((l) => l.guestId !== "Paolo") },
        })}
      />,
    );
    await userEvent.click(screen.getByRole("switch", { name: "Con il video" }));
    await tap("Continua con quelli pronti (3)");
    await on("Anna");
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
    expect(works).toHaveLength(0);
  });

  it("a browser that makes no video: said once, then the message only", async () => {
    format = async () => null;
    await open();
    const why =
      "Questo browser non riesce a creare il video. Il messaggio con il link apre comunque l'invito animato.";
    expect((await screen.findByRole("alert")).textContent).toBe(why);
    expect(screen.queryByRole("switch")).toBeNull();
    await tap("Manda solo il messaggio");
    await shared();
    await on("Luca");
    expect(screen.queryByText(why)).toBeNull();
    expect(button("Manda solo il messaggio").disabled).toBe(false);
  });

  it("where files cannot be shared: Scarica il video, and only L'ho mandato counts and goes on", async () => {
    browser({ files: false });
    await open();
    await waitFor(() => expect(button("Scarica il video").disabled).toBe(false));
    await tap("Scarica il video");
    expect(actions.openInviteAction).toHaveBeenCalledWith({ linkId: "link-Anna" });
    expect(actions.markSentAction).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Anna" })).toBeTruthy();
    await tap("L'ho mandato");
    expect(actions.markSentAction.mock.calls[0]![0]).toMatchObject({
      linkId: "link-Anna",
      channel: "video",
      opened: AT,
    });
    await on("Luca");
    expect(screen.queryByRole("button", { name: "L'ho mandato" })).toBeNull();
  });

  it("no share at all: WhatsApp counts at the tap; Copia messaggio counts too", async () => {
    browser({ share: false });
    await open();
    const wa = screen.getByRole("link", { name: "Manda solo il messaggio" }) as HTMLAnchorElement;
    expect(decodeURIComponent(wa.href.split("?text=")[1]!)).toBe(textFor("Anna"));
    await userEvent.click(wa);
    await on("Luca");
    await tap("Copia messaggio");
    expect(await screen.findByText("Appena segnato: Luca")).toBeTruthy();
    expect(screen.getByText("Copiato.")).toBeTruthy();
    expect(actions.markSentAction).toHaveBeenCalledTimes(2);
  });
});

describe("undo and answers that come late", () => {
  it("Annulla on the one before, while the next is being prepared: back to it, and it can leave again", async () => {
    auto = false;
    const { rerender } = await open();
    await finish("Anna");
    await tap("Manda l'invito");
    await shared();
    await on("Luca");
    expect(work("Luca").over).toBe(false);
    rerender(<QueueSheet {...props({ snapshot: snap(["Anna"]) })} />); // the page has caught up
    const undo = deferred<unknown>();
    actions.unmarkSentAction.mockReturnValue(undo.promise);
    await tap("Annulla l'invio di Anna");
    expect(screen.getByRole("heading", { name: "Luca" })).toBeTruthy(); // not before the answer
    await act(async () => undo.resolve(ok({ restored: true, opens: false })));
    await on("Anna");
    expect(actions.unmarkSentAction).toHaveBeenCalledWith({ sentId: "sent-link-Anna" });
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Anna" }));
    expect(screen.queryByText(/Appena segnato/)).toBeNull();
    expect(await counter("Ne restano 4 su 4")).toBeTruthy();
    rerender(<QueueSheet {...props({ snapshot: snap() })} />);
    await finish("Anna"); // made again: at most two are kept
    expect(button("Manda l'invito").disabled).toBe(false);
    await tap("Manda l'invito");
    await shared();
    await on("Luca");
    expect(screen.queryByText(/l'ho saltato/)).toBeNull();
  });

  it("an undo that fails stays on the strip, and nothing moves", async () => {
    await open();
    await sendCurrent();
    await on("Luca");
    actions.unmarkSentAction.mockResolvedValue(no("unknown"));
    await tap("Annulla l'invio di Anna");
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Anna: Non sono riuscito ad annullare. Riprova.",
    );
    expect(screen.getByRole("heading", { name: "Luca" })).toBeTruthy();
    expect(button("Annulla l'invio di Anna")).toBeTruthy();
  });

  it("QA5-2: while a send is open Copia messaggio waits; a cancelled one leaves nothing copied without a mark", async () => {
    await open();
    await waitFor(() => expect(button("Manda l'invito").disabled).toBe(false));
    await tap("Manda l'invito");
    order.length = 0;
    expect(button("Copia messaggio").getAttribute("aria-disabled")).toBe("true");
    await tap("Copia messaggio");
    expect(order).toEqual([]);
    await act(async () => shares[0]!.answer.reject(abort()));
    await tap("Copia messaggio");
    expect(order).toEqual(["copy", "mark"]);
  });

  it("Annulla of the one before shows that it waits, and so does its Copia messaggio, which a failed one leaves there (REV4-18)", async () => {
    vi.mocked(document.execCommand).mockReturnValueOnce(false);
    await open();
    await sendCurrent();
    await on("Luca");
    const undo = deferred<unknown>();
    actions.unmarkSentAction.mockReturnValue(undo.promise);
    expect(button("Copia messaggio di Anna")).toBeTruthy(); // the copy in the tap had failed
    await tap("Annulla l'invio di Anna");
    expect(button("Annulla l'invio di Anna").disabled).toBe(true);
    expect(button("Annulla l'invio di Anna").textContent).toBe("Un attimo…");
    expect(button("Copia messaggio di Anna").getAttribute("aria-disabled")).toBe("true");
    order.length = 0;
    await tap("Copia messaggio di Anna");
    expect(order).toEqual([]);
    await act(async () => undo.resolve(no("unknown")));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Non sono riuscito ad annullare",
    );
    expect(button("Copia messaggio di Anna").getAttribute("aria-disabled")).toBeNull();
    actions.unmarkSentAction.mockResolvedValue(ok({ restored: true, opens: false }));
    await tap("Annulla l'invio di Anna");
    await on("Anna");
    expect(screen.queryByText(/tocca Copia messaggio e incollalo/)).toBeNull(); // about the send taken back
  });

  it("skipped with its share still open: the next one says why it cannot leave yet", async () => {
    await open();
    await waitFor(() => expect(button("Manda l'invito").disabled).toBe(false));
    await tap("Manda l'invito");
    await tap("Salta");
    await on("Luca");
    await waitFor(() => expect(button("Manda l'invito").disabled).toBe(false));
    await tap("Manda l'invito");
    expect(shares).toHaveLength(1);
    expect(screen.getByRole("alert").textContent).toBe(
      "La condivisione di prima è ancora aperta: aspetta qualche secondo e riprova.",
    );
    await shared();
    await tap("Manda l'invito");
    expect(shares).toHaveLength(2);
  });

  it("a cancelled share takes the copy back and stays, whatever the page says meanwhile", async () => {
    const { rerender } = await open();
    await waitFor(() => expect(button("Manda l'invito").disabled).toBe(false));
    await tap("Manda l'invito");
    rerender(<QueueSheet {...props({ snapshot: snap(["Anna"]) })} />); // the mark, before the end of the share
    expect(screen.getByRole("heading", { name: "Anna" })).toBeTruthy();
    await act(async () => shares[0]!.answer.reject(abort()));
    expect(actions.unmarkSentAction).toHaveBeenCalledWith({ sentId: "sent-link-Anna" });
    expect(screen.getByRole("heading", { name: "Anna" })).toBeTruthy();
    expect(screen.queryByText(/Appena segnato|l'ho saltato/)).toBeNull();
    rerender(<QueueSheet {...props({ snapshot: snap() })} />);
    await sendCurrent();
    await on("Luca");
  });

  it("a cancelled share that cannot be taken back stays here, with its own Annulla", async () => {
    actions.unmarkSentAction.mockResolvedValueOnce(no("unknown"));
    await open();
    await waitFor(() => expect(button("Manda l'invito").disabled).toBe(false));
    await tap("Manda l'invito");
    await act(async () => shares[0]!.answer.reject(abort()));
    expect((await screen.findByRole("alert")).textContent).toMatch(/potrebbe già aprire l'invito/);
    expect(screen.getByRole("heading", { name: "Anna" })).toBeTruthy();
    await tap("Annulla l'invio di Anna");
    await waitFor(() => expect(screen.queryByText(/Condiviso il/)).toBeNull());
    expect(screen.getByRole("heading", { name: "Anna" })).toBeTruthy();
  });

  it("a share that never answers does not hold the queue; if at last it did not leave, it waits with the skipped", async () => {
    // not the clock of the taps: Luca comes in with these and is tapped with the real ones
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["setTimeout", "clearTimeout"] });
    await open();
    await waitFor(() => expect(button("Manda l'invito").disabled).toBe(false));
    act(() => button("Manda l'invito").click());
    await view(false);
    await view(true);
    await act(async () => vi.advanceTimersByTimeAsync(SHARE_BACK_MS + 100));
    vi.useRealTimers();
    expect(await screen.findByText("Appena segnato: Anna")).toBeTruthy();
    await on("Luca");
    await sendCurrent();
    await on("Marta");
    // the phone speaks up two people later
    actions.lastSentAction.mockResolvedValue(
      ok({ last: { id: "sent-link-Anna", sentAt: AT, mine: true, current: true }, opens: true }),
    );
    actions.unmarkSentAction.mockImplementation(async () => {
      actions.lastSentAction.mockResolvedValue(ok({ last: null, opens: false }));
      return ok({ restored: true, opens: false });
    });
    await act(async () => shares[0]!.answer.reject(abort()));
    expect(
      await screen.findByText("A Anna non è partito: lo ritrovi alla fine, con i saltati."),
    ).toBeTruthy();
    expect(actions.unmarkSentAction).toHaveBeenCalledWith({ sentId: "sent-link-Anna" });
    expect(screen.getByRole("heading", { name: "Marta" })).toBeTruthy();
    expect(screen.getByText("Appena segnato: Luca")).toBeTruthy();
    expect(screen.getByText("Ne restano 3 su 4")).toBeTruthy();
    await tap("Salta");
    await on("Paolo");
    await tap("Salta");
    await userEvent.click(await screen.findByRole("button", { name: "Ricomincia dai saltati" }));
    await on("Anna");
    await sendCurrent();
    await on("Marta");
  });

  it("a share that never answers with the page never hidden: let go after a while, and the queue goes on", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["setTimeout", "clearTimeout"] });
    await open();
    await waitFor(() => expect(button("Manda l'invito").disabled).toBe(false));
    act(() => button("Manda l'invito").click());
    await act(async () => vi.advanceTimersByTimeAsync(SHARE_OPEN_MS + 100));
    vi.useRealTimers();
    expect(await screen.findByText("Appena segnato: Anna")).toBeTruthy();
    expect(button("Annulla l'invio di Anna").disabled).toBe(false);
    await on("Luca");
    await sendCurrent();
    await on("Marta");
  });

  it("a lost answer of the mark: it stays with Riprova, and Salta does not lose it", async () => {
    actions.markSentAction.mockRejectedValue(new Error("offline"));
    await open();
    await sendCurrent();
    expect((await screen.findByRole("alert")).textContent).toBe(MARK_UNSURE);
    expect(screen.getByRole("heading", { name: "Anna" })).toBeTruthy();
    await tap("Salta");
    await on("Luca");
    expect(screen.getByRole("alert").textContent).toBe(`Anna: ${MARK_UNSURE}`);
    actions.markSentAction.mockResolvedValue(ok({ sentId: "late", sentAt: AT }));
    await tap("Riprova");
    expect(await screen.findByText("Appena segnato: Anna")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Luca" })).toBeTruthy();
    expect(screen.getByText("Ne restano 3 su 4")).toBeTruthy();
  });

  it("too many in the archive: it stays and says that the link does not open the invitation", async () => {
    actions.markSentAction.mockResolvedValue(no("too_many_sent"));
    await open();
    await sendCurrent();
    expect((await screen.findByRole("alert")).textContent).toMatch(/pagina di prima, non l'invito/);
    expect(screen.getByRole("heading", { name: "Anna" })).toBeTruthy();
  });

  it("the second half of a double tap never reaches the next person", async () => {
    browser({ share: false });
    await open();
    await tap("Copia messaggio");
    await screen.findByRole("heading", { name: "Luca" });
    act(() => button("Copia messaggio").click());
    act(() => button("Salta").click());
    await act(async () => {});
    expect(actions.markSentAction).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { name: "Luca" })).toBeTruthy();
  });

  /** What `execCommand("copy")` put on the clipboard, in order. */
  const clipboard = () => {
    const copied: string[] = [];
    vi.mocked(document.execCommand).mockImplementation(() => {
      copied.push((document.querySelector("textarea[readonly]") as HTMLTextAreaElement).value);
      return true;
    });
    return copied;
  };

  it("REV3-6: the second half of a double tap on the big button leaves the clipboard to the one before", async () => {
    const copied = clipboard();
    await open();
    await sendCurrent();
    await screen.findByRole("heading", { name: "Luca" });
    act(() => button("Manda l'invito").click());
    act(() => button("Manda solo il messaggio").click());
    expect(copied).toEqual([textFor("Anna")]);
    expect(shares).toHaveLength(1);
    expect(screen.getByText(/incollalo: è già copiato/)).toBeTruthy();
  });

  it("REV3-6: a phone that hands the tap over late, or a slow double tap, does not reach the next one either", async () => {
    const copied = clipboard();
    await open();
    await sendCurrent();
    await screen.findByRole("heading", { name: "Luca" });
    const shown = new Event("now").timeStamp;
    await settle();
    // the finger came down when Luca had just appeared; the page heard of it only now
    const late = new MouseEvent("click", { bubbles: true, cancelable: true });
    Object.defineProperty(late, "timeStamp", { value: shown + 20 });
    act(() => void button("Manda l'invito").dispatchEvent(late));
    expect(copied).toEqual([textFor("Anna")]);
    expect(shares).toHaveLength(1);
    // on purpose, it works
    await tap("Manda l'invito");
    expect(copied).toEqual([textFor("Anna"), textFor("Luca")]);
  });

  it("QA4-1: Annulla of the one just sent answers at once, also in the moment when the others wait", async () => {
    await open();
    await sendCurrent();
    await screen.findByRole("heading", { name: "Luca" });
    act(() => button("Annulla l'invio di Anna").click());
    await settle();
    expect(actions.unmarkSentAction).toHaveBeenCalledTimes(1);
    expect(shares).toHaveLength(1); // and nothing left for Luca
  });

  it("REV3-13: who keeps tapping is let through after a moment", async () => {
    await open();
    await sendCurrent();
    await screen.findByRole("heading", { name: "Luca" });
    // one tap every 400 ms, by the clock of the taps: each would restart the wait of the one before
    const start = new Event("now").timeStamp;
    const passed: number[] = [];
    for (let after = 0; after <= 4_000 && passed.length === 0; after += 400) {
      const click = new MouseEvent("click", { bubbles: true, cancelable: true });
      Object.defineProperty(click, "timeStamp", { value: start + after });
      act(() => void button("Manda l'invito").dispatchEvent(click));
      if (shares.length > 1) passed.push(after);
    }
    expect(passed[0]).toBeGreaterThan(DOUBLE_TAP_MS);
    expect(passed[0]).toBeLessThanOrEqual(1_600);
  });

  it("REV3-6: once somebody else's message was copied, the strip does not say 'è già copiato' any more", async () => {
    const copied = clipboard();
    await open();
    await sendCurrent();
    await on("Luca");
    await tap("Manda l'invito");
    await act(async () => shares.at(-1)!.answer.reject(abort()));
    expect(screen.getByText("Appena segnato: Anna")).toBeTruthy();
    expect(screen.queryByText(/incollalo: è già copiato/)).toBeNull();
    await tap("Copia messaggio di Anna");
    expect(copied.at(-1)).toBe(textFor("Anna"));
    expect(actions.markSentAction).toHaveBeenCalledTimes(2); // Anna's and Luca's: this copy is no send
  });
});

describe("the same card twice (REV3-3)", () => {
  const twins = (): Partial<Props> => ({
    recipients: ["uno", "due"].map((id) => ({
      kind: "guest" as const,
      id,
      name: `Anna ${id}`,
      memberIds: ["Anna"],
    })),
    snapshot: {
      ...snap(),
      links: ["uno", "due"].map((id) => link("Anna", { id: `link-${id}`, guestId: id })),
    },
  });

  it("two namesakes in a row, the second the last: both leave, each with its own link", async () => {
    actions.prepareInviteAction.mockImplementation(async ({ linkId }: { linkId: string }) =>
      ok(prepared(linkId, { drawn: { wedding: card(["Anna"]), party: null } })),
    );
    render(<QueueSheet {...props(twins())} />);
    for (const id of ["uno", "due"]) {
      await screen.findByRole("heading", { name: `Anna ${id}` });
      await screen.findByText(new RegExp(`link-${id}$`));
      await settle();
      expect(button("Manda l'invito").disabled).toBe(false);
      await tap("Manda l'invito");
      expect(shares.at(-1)!.data.text).toContain(urlOf(`link-${id}`));
      await shared();
    }
    expect(await screen.findByRole("heading", { name: "Hai mandato tutti i link" })).toBeTruthy();
    expect(works).toHaveLength(1); // the same card, the same file
  });

  it("the last one read again with the same data keeps its video", async () => {
    const { rerender } = await open({ recipients: [person("Anna")] });
    await waitFor(() => expect(button("Manda l'invito").disabled).toBe(false));
    actions.prepareInviteAction.mockClear();
    // the page says something else than the server, which gives the same answer
    const place = "Villa dei Cipressi, Fiesole";
    rerender(
      <QueueSheet
        {...props({
          recipients: [person("Anna")],
          invite: { ...invite, data: { ...data, place } },
        })}
      />,
    );
    await waitFor(() => expect(actions.prepareInviteAction).toHaveBeenCalledTimes(1));
    await settle();
    expect(button("Manda l'invito").disabled).toBe(false);
  });
});

describe("Scarica il video (REV3-4)", () => {
  it("archives what was in the file and in the text copied with it, not what changed since", async () => {
    browser({ files: false });
    const { rerender } = await open();
    await waitFor(() => expect(button("Scarica il video").disabled).toBe(false));
    await tap("Scarica il video");
    const place = "Villa dei Cipressi, Fiesole";
    actions.prepareInviteAction.mockImplementation(async ({ linkId }: { linkId: string }) =>
      ok(prepared(linkId, { drawn: { wedding: card(["Anna"], { place }), party: null } })),
    );
    actions.prepareInviteAction.mockClear();
    rerender(<QueueSheet {...props({ invite: { ...invite, data: { ...data, place } } })} />);
    await waitFor(() => expect(actions.prepareInviteAction).toHaveBeenCalledTimes(1));
    await tap("Modifica il messaggio");
    const box = screen.getByLabelText("Messaggio");
    await userEvent.type(box, " Mai copiato");
    await tap("L'ho mandato");
    const sent = actions.markSentAction.mock.calls[0]![0];
    expect(sent.drawn.wedding.place).toBe("Villa Aurora, Siena");
    expect(sent.message).toMatch(/^Ciao \{nomi\}/);
    await on("Luca");
  });

  it("REV3-12: a message sent after the download and undone: L'ho mandato still counts", async () => {
    browser({ files: false });
    await open();
    await waitFor(() => expect(button("Scarica il video").disabled).toBe(false));
    await tap("Scarica il video");
    await tap("Manda solo il messaggio");
    await shared();
    await on("Luca");
    await tap("Annulla l'invio di Anna");
    await on("Anna");
    actions.markSentAction.mockClear();
    await tap("L'ho mandato");
    expect(actions.markSentAction).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ linkId: "link-Anna", channel: "video", opened: AT }),
    );
    await on("Luca");
  });

  it("the text copied again after the download is the one archived", async () => {
    browser({ files: false });
    await open();
    await waitFor(() => expect(button("Scarica il video").disabled).toBe(false));
    await tap("Scarica il video");
    await tap("Modifica il messaggio");
    const box = screen.getByLabelText("Messaggio");
    await userEvent.clear(box);
    await userEvent.type(box, "Ciao Anna");
    await tap("Copia messaggio");
    expect(actions.markSentAction).not.toHaveBeenCalled();
    await tap("L'ho mandato");
    expect(actions.markSentAction.mock.calls[0]![0].messageText).toBe("Ciao Anna\n{link}");
  });
});

describe("a database without the archive (REV3-5)", () => {
  const previous = {
    shared_at: null,
    shared_by: null,
    people: [],
    invite_at: null,
    invite_mark: AT,
  };
  const old = { invite: { ...invite, archive: false } };

  it("the message leaves with the mark of release 2, nothing is prepared, no video; Annulla works", async () => {
    actions.prepareInviteAction.mockResolvedValue(no("not_migrated"));
    rsvp.markSharedAction.mockResolvedValue(ok({ previous }));
    rsvp.unmarkSharedAction.mockResolvedValue(ok({ linkId: "link-Anna" }));
    await open(old);
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("button", { name: "Manda l'invito" })).toBeNull();
    expect(screen.getByTestId("live").textContent).toBe("Anteprima per Anna");
    await tap("Manda solo il messaggio");
    expect(shares[0]!.data).toEqual({ text: textFor("Anna") });
    await shared();
    await on("Luca");
    expect(rsvp.markSharedAction).toHaveBeenCalledWith({ linkId: "link-Anna", invite: true });
    await tap("Annulla l'invio di Anna");
    await on("Anna");
    expect(rsvp.unmarkSharedAction).toHaveBeenCalledWith({ linkId: "link-Anna", previous });
    expect(actions.prepareInviteAction).not.toHaveBeenCalled();
    expect(actions.markSentAction).not.toHaveBeenCalled();
    expect(works).toHaveLength(0);
  });
});

describe("what is not said by itself", () => {
  it("SEC3-6: after Annulla the link still opens the invitation, and it is said", async () => {
    actions.unmarkSentAction.mockResolvedValue(ok({ restored: true, opens: true }));
    actions.lastSentAction.mockResolvedValue(ok({ last: null, opens: true }));
    await open();
    await sendCurrent();
    await on("Luca");
    await tap("Annulla l'invio di Anna");
    await on("Anna");
    expect(screen.getByText(STILL_OPEN)).toBeTruthy();
    await sendCurrent();
    await on("Luca");
    expect(screen.queryByText(STILL_OPEN)).toBeNull();
  });

  it("REV3-11: no way to copy: the text by hand does not count, and it is said", async () => {
    vi.mocked(document.execCommand).mockReturnValue(false);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    await open();
    await tap("Copia messaggio");
    expect(screen.getByLabelText("Messaggio da copiare")).toBeTruthy();
    expect(screen.getByText(/^Copiato così non conta come invio/)).toBeTruthy();
    expect(actions.markSentAction).not.toHaveBeenCalled();
  });
});

describe("who is on screen", () => {
  it("closed and opened again, it starts from who is missing", async () => {
    render(<QueueSheet {...props({ snapshot: snap(["Anna", "Luca"]) })} />);
    await on("Marta");
    expect(screen.getByText("Riparti da chi manca (2)")).toBeTruthy();
    expect(screen.getByText("Ne restano 2 su 2")).toBeTruthy();
    expect(actions.prepareInviteAction).not.toHaveBeenCalledWith({ linkId: "link-Anna" });
  });

  it("sent by the partner meanwhile, or with a dead link: skipped, and said", async () => {
    actions.prepareInviteAction.mockImplementation(async ({ linkId }: { linkId: string }) =>
      linkId === "link-Anna"
        ? ok(
            prepared(linkId, {
              last: { id: "other", sentAt: AT, mine: false, current: true },
              opens: true,
            }),
          )
        : linkId === "link-Luca"
          ? no("link_not_working")
          : ok(prepared(linkId)),
    );
    render(<QueueSheet {...props()} />);
    await on("Marta");
    expect(screen.getByText("Il link di Luca non funziona più: l'ho saltato.")).toBeTruthy();
    expect(screen.getByText("Ne restano 2 su 4")).toBeTruthy();
    expect(actions.markSentAction).not.toHaveBeenCalled();
  });

  it("over 12 names: the notice comes before that send, and only there", async () => {
    const many = Array.from({ length: 13 }, (_, i) => `Nina ${i + 1}`);
    actions.prepareInviteAction.mockImplementation(async ({ linkId }: { linkId: string }) =>
      ok(
        prepared(
          linkId,
          linkId === "link-Luca" ? { drawn: { wedding: card(many), party: null } } : {},
        ),
      ),
    );
    await open();
    expect(screen.queryByText(/Qui ci sono/)).toBeNull();
    await sendCurrent();
    await on("Luca");
    expect(screen.getByText("Qui ci sono 13 nomi: nell'invito saranno piccoli.")).toBeTruthy();
    expect(button("Manda l'invito").disabled).toBe(true);
    expect(button("Manda solo il messaggio").disabled).toBe(true);
    await tap("Mandalo lo stesso");
    await waitFor(() => expect(button("Manda l'invito").disabled).toBe(false));
  });

  it("over 12 names in a group: Dividi il gruppo hands that group over", async () => {
    const many = Array.from({ length: 13 }, (_, i) => `Leo ${i + 1}`);
    actions.prepareInviteAction.mockImplementation(async ({ linkId }: { linkId: string }) =>
      ok(prepared(linkId, { drawn: { wedding: card(many), party: null } })),
    );
    const group: Recipient = { kind: "group", id: "g", name: "Famiglia", memberIds: ["Anna"] };
    const onSplitGroup = vi.fn();
    render(
      <QueueSheet
        {...props({
          recipients: [group],
          snapshot: { ...snap(), links: [link("Anna", { groupId: "g", guestId: null })] },
          onSplitGroup,
        })}
      />,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Dividi il gruppo" }));
    expect(onSplitGroup).toHaveBeenCalledWith(group);
  });

  it("no date: no video, the reason, and the message still leaves", async () => {
    actions.prepareInviteAction.mockImplementation(async ({ linkId }: { linkId: string }) =>
      ok(prepared(linkId, { drawn: { wedding: card(["Anna"], { date: null }), party: null } })),
    );
    await open({ dateChosen: false });
    expect(screen.getByText(/Senza data non posso fare il video/)).toBeTruthy();
    expect(works).toHaveLength(0);
    await tap("Manda solo il messaggio");
    await shared();
    await on("Luca");
  });

  it("a message that misses a value: nothing to send, only Salta", async () => {
    actions.prepareInviteAction.mockImplementation(async ({ linkId }: { linkId: string }) =>
      ok(
        prepared(linkId, {
          drawn: { wedding: card(["Anna"], { place: null }), party: null },
          chat: { wedding: "A {luogo}: {nomi}", party: null },
        }),
      ),
    );
    render(<QueueSheet {...props()} />);
    expect(await screen.findByText(/Il messaggio usa \{luogo\}, che ora manca/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Manda|Copia/ })).toBeNull();
    expect(button("Salta")).toBeTruthy();
  });

  it("no name of a partner: today's queue, with today's mark and nothing prepared", async () => {
    render(<QueueSheet {...props({ invite: { ...invite, partnerA: null, partnerB: null } })} />);
    expect(await screen.findByText(/Senza il nome di almeno uno sposo/)).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
    await userEvent.click(await screen.findByRole("link", { name: "WhatsApp" }));
    await waitFor(() =>
      expect(rsvp.markSharedAction).toHaveBeenCalledWith({ linkId: "link-Anna" }),
    );
    expect(await screen.findByText("Appena segnato: Anna")).toBeTruthy();
    expect(actions.prepareInviteAction).not.toHaveBeenCalled();
  });

  it("an invitation that cannot be read: the reason, Riprova and Salta", async () => {
    actions.prepareInviteAction.mockResolvedValueOnce(no("network"));
    render(<QueueSheet {...props()} />);
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Non riesco a preparare l'invito di Anna.",
    );
    expect(button("Salta")).toBeTruthy();
    const again = deferred<unknown>();
    actions.prepareInviteAction.mockReturnValueOnce(again.promise);
    await tap("Riprova");
    expect(screen.getByRole("status", { name: "Preparo l'invito" })).toBeTruthy();
    await act(async () => again.resolve(ok(prepared("link-Anna"))));
    await on("Anna");
  });

  it("the choices changed since it was read ahead: it is read again once, and the new one leaves", async () => {
    const { rerender } = await open();
    const place = "Villa dei Cipressi, Fiesole";
    actions.prepareInviteAction.mockImplementation(async ({ linkId }: { linkId: string }) =>
      ok(
        prepared(linkId, {
          drawn: { wedding: card([linkId.replace("link-", "")], { place }), party: null },
        }),
      ),
    );
    actions.prepareInviteAction.mockClear();
    rerender(<QueueSheet {...props({ invite: { ...invite, data: { ...data, place } } })} />);
    await waitFor(() => expect(actions.prepareInviteAction).toHaveBeenCalledTimes(1));
    await sendCurrent();
    expect(actions.markSentAction.mock.calls[0]![0].drawn.wedding.place).toBe(place);
  });

  it("the message by hand is for this person only", async () => {
    await open();
    await tap("Modifica il messaggio");
    const box = within(screen.getByTestId("queue-invite")).getByLabelText("Messaggio");
    await userEvent.clear(box);
    await userEvent.type(box, "Ciao Anna");
    await tap("Manda solo il messaggio");
    expect(shares[0]!.data.text).toBe(`Ciao Anna\n${urlOf("link-Anna")}`);
    expect(actions.markSentAction.mock.calls[0]![0].messageText).toBe("Ciao Anna\n{link}");
    await shared();
    await on("Luca");
    expect(screen.queryByLabelText("Messaggio")).toBeNull();
    expect(screen.getByText(/^Ciao Luca, questo è il nostro invito/)).toBeTruthy();
  });
});
