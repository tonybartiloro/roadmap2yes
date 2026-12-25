/**
 * The guest's uploads (plan "Guest page and upload engine"), without React: two files at a time, previews first,
 * it waits when the network goes and goes on from where it was, and no chosen file ever disappears on its own.
 * Everything that touches the browser or the network comes in through `EngineDeps`.
 */
import {
  checkFile,
  guessType,
  refusalText,
  type FileKind,
  type PhotoLimits,
} from "@/domain/photos";
import type {
  CaricoRequest,
  CaricoResponse,
  PieceResponse,
  Reason,
  Refusal,
  Send,
  UploadPlan,
} from "@/features/photos/contract";

export type ItemStatus =
  "queued" | "preparing" | "sending" | "waiting" | "done" | "already" | "refused" | "failed";

export type UploadItem = {
  key: number;
  /** "Foto 1", "Video 2": file names of phones mean nothing to people. */
  label: string;
  name: string;
  kind: FileKind | null;
  bytes: number;
  sent: number;
  status: ItemStatus;
  /** Why it was refused or did not arrive, or why it is waiting. */
  note: string | null;
  /** An object URL of the small preview. */
  thumb: string | null;
};

export type Previews = {
  s: Blob | null;
  m: Blob | null;
  width: number | null;
  height: number | null;
  durationMs: number | null;
};

export type PutResult = { status: number; text: string };

export type EngineDeps = {
  token: string;
  /** Null = no answer (no network, a timeout, not our server). */
  api: <Op extends CaricoRequest["op"]>(
    request: Extract<CaricoRequest, { op: Op }>,
  ) => Promise<CaricoResponse<Op> | null>;
  /** Status 0 = the network (or the browser) did not let it through. */
  put: (
    url: string,
    options: {
      headers: Record<string, string>;
      body: Blob;
      signal: AbortSignal;
      onProgress: (loaded: number) => void;
    },
  ) => Promise<PutResult>;
  previews: (file: File, kind: FileKind) => Promise<Previews | null>;
  fingerprint: (file: File) => Promise<string>;
  isOnline: () => boolean;
  /** Ends after `ms`, or earlier when the signal aborts. */
  sleep: (ms: number, signal: AbortSignal) => Promise<void>;
  thumbUrl: (blob: Blob) => string | null;
  /** The files not arrived yet, kept for a reload (name and size only). */
  pending: { add: (file: PendingFile) => void; remove: (file: PendingFile) => void };
  /** The page itself changed (stopped, blocked, name lost...): ask the server again. */
  onPageChanged: () => void;
};

export type PendingFile = { name: string; bytes: number };

/**
 * The limits of the page, and the files of this phone that the server already has, arrived or half sent: the
 * page's figures count them, and picking one of them again is for the server to answer (AC5, BR4).
 */
export type EngineLimits = PhotoLimits & {
  own?: readonly { bytes: number; fingerprint: string }[];
};

const PARALLEL_FILES = 2;
/** While pieces fly: well under the 15 minutes a reservation lasts with nothing arrived. */
export const ALIVE_MS = 5 * 60_000;
/** Errors in a row, with the network there, before a file is shown as not arrived (with "Riprova"). */
const MAX_ERRORS = 12;
const MAX_RESTARTS = 2;
const MAX_INCOMPLETE = 3;
/** Refusals of a service or of our server before the file stops, with "Riprova" (REV-4). */
const MAX_REFUSALS = 6;
/** After this many of them on `next`, the server is asked for another way or service. */
const REFUSALS_BEFORE_MOVING = 3;

const REASON_TEXT: Partial<Record<Reason, string>> = {
  blocked: "Da questo telefono non si può caricare",
  not_open: "Non si può ancora caricare",
  stopped: "Gli sposi hanno fermato i caricamenti: riprova più tardi",
  closed: "La raccolta è chiusa",
  unavailable: "Per ora non si può caricare. Resta sul telefono: riprova più tardi",
  link: "Questo indirizzo non funziona più: inquadra di nuovo il codice",
  size: "Non è arrivata intera: tocca Riprova",
  no_name: "Scrivi di nuovo il tuo nome, poi sceglila ancora",
  notice_needed: "Scrivi di nuovo il tuo nome, poi sceglila ancora",
};
/** Reasons about the page, not about this file. */
const PAGE_REASONS = new Set<Reason>([
  "blocked",
  "not_open",
  "stopped",
  "closed",
  "link",
  "no_name",
  "notice_needed",
]);
/** Reasons about this file that no retry changes. */
const FILE_REASONS = new Set<Reason>([
  "too_big",
  "no_space",
  "not_media",
  "videos_off",
  "too_many",
]);
/** The file may go another time: the row offers "Riprova". */
const RETRYABLE = new Set<Reason>(["unavailable", "stopped", "size"]);

const NOT_NOW = REASON_TEXT.unavailable!;
/** Refusals without the figure (at `next` and `finish`): said without one, never as "0". */
const NO_ROOM = "Non c'è più posto per questo file: riprova più tardi";
const TOO_BIG = "È troppo grande per la raccolta";
const NOT_ARRIVED = "Non è arrivata. Controlla la connessione e tocca Riprova";
const UNREADABLE = "Non riesco a leggere questo file: sceglilo di nuovo";

type Job = {
  item: UploadItem;
  file: File;
  /** The id on the server, once there is one. */
  id: string | null;
  cancelled: boolean;
  running: boolean;
  /** The page's numbers already count this file. */
  counted: boolean;
  fingerprint: string | null;
  abort: AbortController;
  previews: Previews | null | undefined;
};

class Cancelled extends Error {}
/** The end of a file that did not arrive. */
class Ended extends Error {
  constructor(
    readonly status: "refused" | "failed",
    readonly note: string,
  ) {
    super(note);
  }
}

type Outcome = "sent" | "http" | "network" | { reason: Reason };

export function createUploadEngine(deps: EngineDeps, initial: EngineLimits) {
  let limits = initial;
  let jobs: Job[] = [];
  let snapshot: readonly UploadItem[] = [];
  let nextKey = 1;
  let wake = new AbortController();
  let previewQueue: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();

  function emit() {
    snapshot = jobs.map((job) => ({ ...job.item }));
    listeners.forEach((listener) => listener());
  }

  function update(job: Job, change: Partial<UploadItem>) {
    Object.assign(job.item, change);
    emit();
  }

  const pendingOf = (job: Job): PendingFile => ({ name: job.file.name, bytes: job.file.size });

  const stopIfCancelled = (job: Job) => {
    if (job.cancelled) throw new Cancelled();
  };

  /** One of the files the server already has: by fingerprint, before that only by size. */
  const onServer = (file: File, fingerprint: string | null) =>
    (limits.own ?? []).some((own) =>
      fingerprint ? own.fingerprint === fingerprint : own.bytes === file.size,
    );

  /** The room a new file may still take: the page's figure less what it does not count yet. */
  const spaceLeft = () =>
    limits.spaceLeft -
    jobs.reduce(
      (sum, job) =>
        sum +
        (job.counted || job.item.status === "refused" || onServer(job.file, job.fingerprint)
          ? 0
          : job.item.bytes),
      0,
    );

  /** Waits (1 to 60 seconds, or until something wakes us), and as long as there is no network. */
  async function pause(job: Job, errors: number) {
    const offline = !deps.isOnline();
    update(job, {
      status: "waiting",
      note: offline ? "Aspetto la connessione" : "Riprovo tra poco",
    });
    do {
      await deps.sleep(Math.min(60_000, 1000 * 2 ** Math.min(errors, 6)), wake.signal);
      stopIfCancelled(job);
    } while (!deps.isOnline());
    update(job, { status: "sending", note: null });
  }

  /** One question to our server, asked again for as long as it takes. */
  async function ask<Op extends CaricoRequest["op"]>(
    job: Job,
    request: Extract<CaricoRequest, { op: Op }>,
  ): Promise<CaricoResponse<Op>> {
    let question = request;
    for (let errors = 0, refusals = 0; ; errors++) {
      stopIfCancelled(job);
      const answer = deps.isOnline() ? await deps.api<Op>(question) : null;
      if (answer && (answer.ok || (answer.reason !== "retry" && answer.reason !== "busy"))) {
        return answer;
      }
      // No answer and "busy" pass by waiting; a "no, try later" repeated does not have to.
      if (answer && !answer.ok && answer.reason === "retry") {
        if (++refusals >= MAX_REFUSALS) throw new Ended("failed", NOT_NOW);
        if (question.op === "next" && refusals >= REFUSALS_BEFORE_MOVING) {
          question = { ...question, refused: true };
        }
      }
      await pause(job, errors);
    }
  }

  function refuse(job: Job, refusal: Refusal): never {
    const { reason } = refusal;
    if (PAGE_REASONS.has(reason)) deps.onPageChanged();
    if (reason === "no_space" && refusal.spaceLeft === undefined) {
      deps.onPageChanged();
      throw new Ended("failed", NO_ROOM);
    }
    if (reason === "too_big" && refusal.maxBytes === undefined) {
      throw new Ended("refused", TOO_BIG);
    }
    const file = { kind: job.item.kind, bytes: job.item.bytes };
    const text =
      reason === "too_big"
        ? refusalText({ reason, maxBytes: refusal.maxBytes! }, file)
        : reason === "no_space"
          ? refusalText({ reason, spaceLeft: refusal.spaceLeft! }, file)
          : reason === "not_media" || reason === "videos_off" || reason === "too_many"
            ? refusalText({ reason }, file)
            : (REASON_TEXT[reason] ?? NOT_ARRIVED);
    const final = FILE_REASONS.has(reason) || (reason in REASON_TEXT && !RETRYABLE.has(reason));
    throw new Ended(final ? "refused" : "failed", text);
  }

  async function makePreviews(job: Job) {
    if (job.previews !== undefined) return;
    // One at a time: a phone has little memory for big pictures.
    const made = previewQueue.then(() =>
      job.cancelled ? null : deps.previews(job.file, job.item.kind!).catch(() => null),
    );
    previewQueue = made;
    job.previews = await made;
    if (job.previews?.s) update(job, { thumb: deps.thumbUrl(job.previews.s) });
  }

  /** A preview that does not go is not an error (BR15). */
  async function sendPreviews(job: Job, plan: UploadPlan) {
    const previews = job.previews;
    if (!previews) return;
    const query = new URLSearchParams();
    if (previews.width) query.set("w", String(previews.width));
    if (previews.height) query.set("h", String(previews.height));
    if (previews.durationMs) query.set("d", String(previews.durationMs));
    for (const size of ["s", "m"] as const) {
      const body = previews[size];
      if (!body || plan.stored[size]) continue;
      stopIfCancelled(job);
      await deps.put(`${plan.previewUrls[size]}?${query}`, {
        headers: { "Content-Type": "image/jpeg" },
        body,
        signal: job.abort.signal,
        onProgress: () => undefined,
      });
    }
  }

  /** The pieces of a plan, `parallel` at a time; the first one that fails stops the others. */
  async function sendPieces(job: Job, plan: UploadPlan, progressed: () => void): Promise<Outcome> {
    const round = new AbortController();
    const onAbort = () => round.abort();
    job.abort.signal.addEventListener("abort", onAbort);
    const loaded = new Map<number, number>();
    let went = 0;
    const show = () => {
      const flying = [...loaded.values()].reduce((a, b) => a + b, 0);
      update(job, {
        status: "sending",
        note: null,
        sent: Math.min(job.item.bytes, plan.received + went + flying),
      });
    };
    const queue: Send[] = [...plan.sends];
    let failure: Outcome = "sent";

    async function one() {
      for (let send = queue.shift(); send && failure === "sent"; send = queue.shift()) {
        const at = send.from;
        const relay = send.url.startsWith("/");
        const result = await deps.put(send.url, {
          headers: send.headers,
          body: job.file.slice(send.from, send.to),
          signal: round.signal,
          onProgress: (bytes) => {
            loaded.set(at, bytes);
            show();
          },
        });
        loaded.delete(at);
        if (failure !== "sent") return;
        let outcome: Outcome = "sent";
        if (relay) {
          const answer = parsePiece(result.text);
          if (answer?.ok !== true) {
            outcome = !answer
              ? "network"
              : answer.reason === "retry"
                ? "http"
                : { reason: answer.reason };
          }
        } else if (result.status === 0) {
          outcome = "network";
        } else if (!((result.status >= 200 && result.status < 300) || result.status === 308)) {
          outcome = "http";
        }
        if (outcome !== "sent") {
          failure = outcome;
          round.abort();
          return;
        }
        went += send.to - send.from;
        progressed();
        show();
      }
    }

    show();
    // A piece straight to the service can take long, and our server sees nothing of it: say we are here.
    const alive = setInterval(() => {
      if (job.id) void deps.api<"alive">({ op: "alive", token: deps.token, id: job.id });
    }, ALIVE_MS);
    try {
      await Promise.all(
        Array.from({ length: Math.max(1, Math.min(plan.parallel, plan.sends.length)) }, one),
      );
    } finally {
      clearInterval(alive);
    }
    job.abort.signal.removeEventListener("abort", onAbort);
    stopIfCancelled(job);
    return failure;
  }

  /** From `start` to "Caricata". Ends by returning, or by throwing `Ended` or `Cancelled`. */
  async function transfer(job: Job, fingerprint: string): Promise<"done" | "already"> {
    const { token } = deps;
    for (let restarts = 0; restarts <= MAX_RESTARTS; restarts++) {
      const started = await ask<"start">(job, {
        op: "start",
        token,
        file: {
          kind: job.item.kind!,
          mime: guessType(job.file.name, job.file.type)!.mime,
          bytes: job.file.size,
          fingerprint,
        },
      });
      if (!started.ok) refuse(job, started);
      // Cancelled while the server was opening it: take it away again. A "duplicate" is the file that
      // had already arrived: the cross on this row never touches it.
      if (job.cancelled) {
        if (started.action !== "duplicate") {
          void deps.api<"cancel">({ op: "cancel", token, id: started.id });
        }
        throw new Cancelled();
      }
      job.id = started.id;
      if (started.action === "duplicate") return "already";
      const id = started.id;
      update(job, { status: "preparing" });
      await makePreviews(job);
      stopIfCancelled(job);

      let plan = started.plan;
      let errors = 0;
      let refusals = 0;
      let incomplete = 0;
      let silent = 0;
      let again = false;
      while (!again) {
        await sendPreviews(job, plan);
        const outcome = await sendPieces(job, plan, () => {
          errors = 0;
          refusals = 0;
          silent = 0;
        });
        let refused = false;
        if (outcome === "sent") {
          const finished = await ask<"finish">(job, { op: "finish", token, id });
          if (finished.ok) return "done";
          if (finished.reason === "gone") {
            again = true;
            continue;
          }
          if (finished.reason !== "incomplete") refuse(job, finished);
          if (++incomplete > MAX_INCOMPLETE) throw new Ended("failed", NOT_ARRIVED);
        } else if (outcome === "http" || outcome === "network") {
          if (outcome === "http" && ++refusals >= MAX_REFUSALS) {
            throw new Ended("failed", NOT_NOW);
          }
          if (++errors > MAX_ERRORS) throw new Ended("failed", NOT_ARRIVED);
          // Refused outright, or twice nothing while our server answers: the server may change way.
          if (outcome === "network" && deps.isOnline()) silent++;
          refused = outcome === "http" || silent >= 2;
          await pause(job, errors - 1);
        } else if (outcome.reason === "gone") {
          again = true;
          continue;
        } else if (outcome.reason !== "incomplete") {
          refuse(job, { ok: false, reason: outcome.reason });
        } else if (++errors > MAX_ERRORS) {
          throw new Ended("failed", NOT_ARRIVED);
        }
        const next = await ask<"next">(job, { op: "next", token, id, refused });
        if (!next.ok) {
          if (next.reason !== "gone") refuse(job, next);
          again = true;
          continue;
        }
        plan = next.plan;
        if (refused) silent = 0;
      }
      job.id = null;
    }
    throw new Ended("failed", NOT_ARRIVED);
  }

  async function run(job: Job) {
    job.running = true;
    job.abort = new AbortController();
    update(job, { status: "preparing", note: null });
    try {
      let fingerprint: string;
      try {
        fingerprint = await deps.fingerprint(job.file);
      } catch {
        throw new Ended("failed", UNREADABLE);
      }
      stopIfCancelled(job);
      job.fingerprint = fingerprint;
      // The same file picked again while it goes (iPhones give it another date): one row is enough.
      const twin = jobs.find(
        (other) => other !== job && other.fingerprint === fingerprint && isActive(other.item),
      );
      if (twin) {
        jobs = jobs.filter((other) => other !== job);
        if (twin.file.name !== job.file.name) deps.pending.remove(pendingOf(job));
        throw new Cancelled();
      }
      const result = await transfer(job, fingerprint);
      deps.pending.remove(pendingOf(job));
      update(job, { status: result, note: null, sent: job.item.bytes });
    } catch (error) {
      if (!(error instanceof Cancelled)) {
        const ended = error instanceof Ended ? error : new Ended("failed", NOT_ARRIVED);
        if (ended.status === "refused") deps.pending.remove(pendingOf(job));
        update(job, { status: ended.status, note: ended.note });
      }
    } finally {
      job.running = false;
      pump();
    }
  }

  function pump() {
    let free = PARALLEL_FILES - jobs.filter((job) => job.running).length;
    for (const job of jobs) {
      if (free <= 0) break;
      if (job.item.status === "queued" && !job.running) {
        free--;
        void run(job);
      }
    }
    emit();
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    items: () => snapshot,

    add(files: readonly File[]) {
      for (const file of files) {
        const type = guessType(file.name, file.type);
        const kind = type?.kind ?? null;
        const same = jobs.find(
          (j) =>
            j.file.name === file.name &&
            j.file.size === file.size &&
            j.file.lastModified === file.lastModified,
        );
        // Chosen again while still here: one row is enough; a failed one starts again.
        if (same && !["done", "already", "refused"].includes(same.item.status)) {
          if (same.item.status === "failed") this.retry(same.item.key);
          continue;
        }
        if (same?.item.status === "refused") jobs = jobs.filter((j) => j !== same);
        // Maybe one the server has: its size and the room were judged then, so the server answers.
        const refused =
          kind && onServer(file, null)
            ? null
            : checkFile({ kind, bytes: file.size }, { ...limits, spaceLeft: spaceLeft() });
        const key = nextKey++;
        const job: Job = {
          file,
          item: {
            key,
            label: `${kind === "video" ? "Video" : kind === "photo" ? "Foto" : "File"} ${key}`,
            name: file.name,
            kind,
            bytes: file.size,
            sent: 0,
            status: refused ? "refused" : "queued",
            note: refused ? refusalText(refused, { kind, bytes: file.size }) : null,
            thumb: null,
          },
          id: null,
          cancelled: false,
          running: false,
          counted: false,
          fingerprint: null,
          abort: new AbortController(),
          previews: undefined,
        };
        jobs.push(job);
        // A file chosen again is no longer "not finished", whatever happens to it now.
        deps.pending.remove(pendingOf(job));
        if (!refused) deps.pending.add(pendingOf(job));
      }
      pump();
    },

    retry(key: number) {
      const job = jobs.find((j) => j.item.key === key);
      if (!job || job.running || job.item.status !== "failed") return;
      job.counted = false;
      update(job, { status: "queued", note: null });
      pump();
    },

    /** The cross on a row: the file goes, also from the server. */
    remove(key: number) {
      const job = jobs.find((j) => j.item.key === key);
      if (!job) return;
      const unfinished = !["done", "already"].includes(job.item.status);
      job.cancelled = true;
      job.abort.abort();
      wake.abort();
      wake = new AbortController();
      jobs = jobs.filter((j) => j !== job);
      deps.pending.remove(pendingOf(job));
      if (job.id && unfinished) {
        void deps.api<"cancel">({ op: "cancel", token: deps.token, id: job.id });
      }
      pump();
    },

    /** The network is back, or the page is visible again: try now. */
    wake() {
      wake.abort();
      wake = new AbortController();
    },

    /** The network went: stop what is flying, it will be asked again. */
    offline() {
      for (const job of jobs) {
        if (!job.running) continue;
        job.abort.abort();
        job.abort = new AbortController();
      }
    },

    /** New figures from the server. With nothing in flight they count every file that ended. */
    setLimits(next: EngineLimits) {
      limits = next;
      if (jobs.every((job) => !job.running && job.item.status !== "queued")) {
        for (const job of jobs) job.counted = true;
      }
      emit();
    },

    /** What is left for a new file, counting what is on its way. */
    spaceLeft: () => Math.max(0, spaceLeft()),

    /** A file deleted from "Le tue foto": its row goes too. */
    forget(id: string) {
      jobs = jobs.filter((job) => job.id !== id || job.running);
      emit();
    },
  };
}

export type UploadEngine = ReturnType<typeof createUploadEngine>;

/** Still something to send: the page must stay open. */
export const isActive = (item: UploadItem) =>
  ["queued", "preparing", "sending", "waiting"].includes(item.status);

function parsePiece(text: string): PieceResponse | null {
  try {
    const answer = JSON.parse(text) as PieceResponse;
    return typeof answer?.ok === "boolean" ? answer : null;
  } catch {
    return null;
  }
}
