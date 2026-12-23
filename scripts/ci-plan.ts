/**
 * Decides which CI jobs run (first job of `.github/workflows/ci.yml`). Node runs this file as it is: no
 * dependency, no `npm ci`, and only type syntax that Node can strip.
 *
 * Why: a merge used to run on main the same tests the pull request had just passed on the same files.
 *
 *   - `heavy` (database, browser on phone): skipped when only documents changed, or on main when the pushed
 *     files are EXACTLY the ones (same git tree) that passed on the merged pull request.
 *   - `full` (the other browser projects): asked by the `e2e-full` label on a pull request; on main unless
 *     they passed on those same files; every night.
 *   - `checks`: skipped on main only, with the same rule. The secret scan never depends on this file.
 *
 * It fails open: an error or a doubt runs everything.
 */
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export type Plan = { checks: boolean; heavy: boolean; full: boolean; why: string };
export type CheckRun = {
  name: string;
  conclusion: string | null;
  started_at: string | null;
  app: { slug: string } | null;
};

export const FULL_LABEL = "e2e-full";
/** Must equal the matrices of the `e2e-full` and `e2e-mobile` jobs (a test compares them). */
export const FULL_SHARDS = 2;
export const MOBILE_SHARDS = 2;
export const EVERYTHING: Omit<Plan, "why"> = { checks: true, heavy: true, full: true };

/** `docs/functional` is NOT here: those pages are the Guide inside the app. */
const DOCUMENTS = [/^\.adf\//, /^docs\/(technical|adr)\//, /^[^/]+\.md$/];
export const onlyDocuments = (files: readonly string[]): boolean =>
  files.length > 0 && files.every((file) => DOCUMENTS.some((pattern) => pattern.test(file)));

/** The last answer of the jobs whose name starts with `prefix` was a success, for at least `count` names. */
export function passed(runs: readonly CheckRun[], prefix: string, count = 1): boolean {
  const last = new Map<string, CheckRun>();
  for (const run of runs) {
    // Skipped = decided elsewhere (e.g. the run started by the label): it says nothing about the code.
    if (run.app?.slug !== "github-actions" || !run.name.startsWith(prefix)) continue;
    if (run.conclusion === "skipped") continue;
    const before = last.get(run.name);
    if (!before || (run.started_at ?? "") > (before.started_at ?? "")) last.set(run.name, run);
  }
  return last.size >= count && [...last.values()].every((run) => run.conclusion === "success");
}

export function planPullRequest(input: {
  action: string;
  label: string | null;
  labels: readonly string[];
  files: readonly string[];
}): Plan {
  if (input.action === "labeled") {
    return { checks: false, heavy: false, full: input.label === FULL_LABEL, why: "label added" };
  }
  const full = input.labels.includes(FULL_LABEL);
  if (onlyDocuments(input.files)) {
    return { checks: true, heavy: false, full, why: "only documents changed" };
  }
  return { checks: true, heavy: true, full, why: "pull request" };
}

export function planMain(input: {
  files: readonly string[];
  /** The merged pull request has the same files as the pushed commit. */
  sameFiles: boolean;
  /** Check runs of the last commit of that pull request. */
  runs: readonly CheckRun[];
}): Plan {
  const { files, sameFiles, runs } = input;
  const documents = onlyDocuments(files);
  const checks = !(sameFiles && passed(runs, "checks ("));
  const heavy = !documents && !(sameFiles && passed(runs, "db (") && passed(runs, "e2e-mobile (", MOBILE_SHARDS));
  const full = !documents && !(sameFiles && passed(runs, "e2e-full (", FULL_SHARDS));
  const why = documents
    ? "only documents changed"
    : sameFiles
      ? "same files as the merged pull request"
      : "not the files of a tested pull request";
  return { checks, heavy, full, why };
}

// ---------------------------------------------------------------------------------------------- GitHub

type Json = Record<string, never> & { [key: string]: never };

async function github<T>(path: string): Promise<T> {
  const response = await fetch(
    `https://api.github.com/repos/${process.env["GITHUB_REPOSITORY"]}/${path}`,
    {
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${process.env["GH_TOKEN"]}`,
      },
      signal: AbortSignal.timeout(20_000),
    },
  );
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  return (await response.json()) as T;
}

const PAGE = 100;
async function pages<T>(path: string, pick: (body: never) => T[]): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; page <= 30; page += 1) {
    const join = path.includes("?") ? "&" : "?";
    const items = pick(await github<never>(`${path}${join}per_page=${PAGE}&page=${page}`));
    all.push(...items);
    if (items.length < PAGE) return all;
  }
  throw new Error("too many pages"); // a cut list could look like "only documents"
}

type File = { filename: string; previous_filename?: string };
const names = (files: File[]) =>
  files.flatMap((f) => (f.previous_filename ? [f.filename, f.previous_filename] : [f.filename]));

type Event = {
  action?: string;
  label?: { name: string };
  pull_request?: { number: number; labels: { name: string }[] };
  before?: string;
  after?: string;
};
type Pull = { merged_at: string | null; merge_commit_sha: string | null; head: { sha: string } };

async function decide(kind: string, event: Event): Promise<Plan> {
  if (kind === "schedule") return { checks: false, heavy: false, full: true, why: "nightly" };
  if (kind === "pull_request" && event.pull_request) {
    const { number, labels } = event.pull_request;
    return planPullRequest({
      action: event.action ?? "",
      label: event.label?.name ?? null,
      labels: labels.map((label) => label.name),
      files: names(await pages<File>(`pulls/${number}/files`, (body) => body)),
    });
  }
  if (kind === "push" && event.before && event.after) {
    const sha = event.after;
    const tree = async (commit: string) =>
      (await github<{ tree: { sha: string } }>(`git/commits/${commit}`)).tree.sha;
    const compared = await github<{ files?: File[] }>(`compare/${event.before}...${sha}`);
    // GitHub lists at most 300 files here: a longer list is not trusted.
    const files = compared.files && compared.files.length < 300 ? names(compared.files) : [];
    const pull = (await github<Pull[]>(`commits/${sha}/pulls`)).find(
      (candidate) => candidate.merged_at && candidate.merge_commit_sha === sha,
    );
    if (!pull) return planMain({ files, sameFiles: false, runs: [] });
    const head = pull.head.sha;
    const sameFiles = (await tree(sha)) === (await tree(head));
    const runs = await pages<CheckRun>(
      `commits/${head}/check-runs?filter=all`,
      (body: Json) => body["check_runs"] as unknown as CheckRun[],
    );
    return planMain({ files, sameFiles, runs });
  }
  return { ...EVERYTHING, why: "unknown event" };
}

async function main(): Promise<void> {
  let plan: Plan;
  try {
    const event = JSON.parse(readFileSync(process.env["GITHUB_EVENT_PATH"]!, "utf8")) as Event;
    plan = await decide(process.env["GITHUB_EVENT_NAME"] ?? "", event);
  } catch (error) {
    plan = {
      ...EVERYTHING,
      why: `could not decide (${error instanceof Error ? error.message : "error"})`,
    };
  }
  const { checks, heavy, full, why } = plan;
  console.log(JSON.stringify(plan));
  const { GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary } = process.env;
  if (output) appendFileSync(output, `checks=${checks}\nheavy=${heavy}\nfull=${full}\n`);
  if (summary) {
    const mark = (on: boolean) => (on ? "runs" : "skipped");
    appendFileSync(
      summary,
      `### CI plan: ${why}\n- checks: ${mark(checks)}\n- db, e2e-mobile: ${mark(heavy)}\n- e2e-full: ${mark(full)}\n`,
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main();
