# FEAT-2026-036 — Compiti che si completano da soli: implementation plan

| Brief | Design | Size | Status |
|---|---|---|---|
| brief.md | design.md | M, one release | approved by the coordinator for the night, 2026-12-25 |

## Critical points
| Area | What changes | Cost / risk | Reversible? |
|---|---|---|---|
| New services and infrastructure | none | € 0 | — |
| New dependencies | none | — | — |
| Data model and migrations | One new column on the tasks, "keep open", off for everybody, and one function that only reads. The migration turns it on **only** for generated, open tasks that you had last reopened by hand. No status, date, title or note changes | Needed: "never closes again" must be remembered, and nothing stores it today. Rows marked by the migration get a new version: a page left open on one of them shows the conflict dialog once | Previous version at any time: the tasks closed by the app are simply open again. Column and function stay, unused |
| Security and personal data | The function answers with task ids. Who may read Percorso but not Invitati, Soldi or Regali learns only that a fact is true, never names or amounts | Accepted: today there are only partners with every permission | — |
| Impact on the rest of the system | Percorso, Home, date page and the two emails treat those tasks as done | On the first day "Attività" may jump and some late tasks disappear: a notice says which and why | yes |
| Irreversible operations | none | — | — |
| Release path | One pull request; the merge goes to production and starts the migration | `migrate.yml` runs `db push` without `--include-all`: a migration older than the last one in production stops it. R-22 and R-24 are being built too: whoever merges second checks its prefix | — |

## Current state
- **Done is only written by hand.** `tasks.status` is `todo`/`done` (`supabase/migrations/20261201200000_decisions_timeline.sql:158-198`); `task_rules` stamps `completed_at/by` (`:460-502`); the app writes it in `setTaskStatusAction` (`src/features/timeline/actions.ts:167`). Nothing tells a task never touched from one reopened, except `audit_log`.
- **Keys.** `template_key` is unique per wedding, deleted ones included (`20261201200000…:197`). Catalogue: 53 milestones in `src/content/milestones/it.ts`.
- **`sync_timeline`** moves the dates of `todo` tasks in the database (`:320-363`): a task closed only when read keeps a right deadline for the day it comes back.
- **Readers of the status:** Percorso `queries.ts:69,146` with `rowToTask` (`model.ts:92`), Home `data.ts:350-370`, date page `decisions/data.ts:123,205` (count of dates that would move), daily job `supabase-job-db.ts:235-246`. Everything after them (groups, index, suggestions, preview, next steps, progress) is pure and looks at `status`.
- **Facts already in the database:** invitation sent on a link = `sentOnLink` or a copy that left (`src/features/invites/data.ts:114-126`), people of a link = `private.rsvp_targets` (`20261223100000_rsvp_splits.sql:171`), who can sit = `seatable` (`src/domain/guests/party.ts:10`), list on = no `gift_settings` row or `visible` (`20261219100000_gift_reservations.sql:200`).
- **News** has only written changes (`src/domain/news/build.ts:105-114`): nothing to change.

## Solution
**Worked out when read, by one database function; one column remembers the reopening.** The function gives the ids of the open tasks whose fact is true. Each reader turns those tasks into `done` at the door, so all the pure code behind stays as it is.

### Migration `20261228100000_auto_done_tasks.sql` (additive)
- `tasks.keep_open boolean not null default false`; `grant update (keep_open)` to `authenticated`. Existing triggers stay: it is versioned and audited like any other field.
- **Backfill:** `keep_open = true` for template tasks with `status = 'todo'` whose latest change of status in `audit_log` (`table_name = 'tasks'`, `row_id`) is `done` → `todo`.
- `private.task_facts(p_wedding uuid) returns setof text`, stable: the keys whose fact is true, one `exists` per row of the table in the brief. Definitions that need care:
  - *list* = `guests` with `deleted_at is null and spouse is null`; every "everybody" fact also needs at least one person.
  - *invited* = a target of `private.rsvp_targets` on a link with `revoked_at is null` and either `shared_at` with `invite_marks[1] <= shared_at + 60 s`, or a `sent_invites` copy with `channel <> 'email' or status = 'sent'`. **Not** `rsvp_cover`: it is empty once the links expire (BR4).
  - *supplier agreed* = category by `default_key`, live; live items only; one `agreed` with `supplier_id`, none `planned`.
- `public.auto_done_tasks(p_wedding_id uuid default null) returns setof uuid`, stable, `security definer`, `search_path` fixed: ids of tasks with `source = 'template'`, `status = 'todo'`, not deleted, not `keep_open`, key in `task_facts`. With a signed-in user the wedding is `private.current_wedding_id()`, the parameter is ignored, and `tasks/read` is required (`forbidden`, 42501); without one (`service_role`) the parameter is used. Execute: `authenticated` and `service_role`, nobody else; `task_facts`: nobody.

### Code
- `src/domain/timeline/auto-done.ts`, pure: `AUTO_DONE: Record<key, { reason; link: { href; label } | null }>` (texts of design.md) and `autoDoneReason(templateKey)`. An id whose key the code does not know is ignored: it stays open.
- `TaskView` gains `autoDone: boolean`; `rowToTask(row, autoIds?)` returns `status: "done", autoDone: true, completedAt: null` for those ids. `TimelineTask` does not change.
- `src/features/timeline/auto-done-read.ts`: `loadAutoDone(db, weddingId?): Promise<ReadonlySet<string>>`. Function missing (`PGRST202`, `42883`) → empty set; any other error is thrown and follows the page's error, so late tasks never reappear because of a failed read. Called in parallel with the tasks.
- `setTaskStatusAction({ id, expectedVersion, done, undo? })`: `done: false` also writes `keep_open: true`, unless `undo`. Column missing (`PGRST204`, `42703`) → once more without it. "Annulla" after "Fatto" passes `undo: true` in Percorso and Home.
- Optimistic reducer: a status change sets `autoDone: false`. `taskToFields` gives `todo` for a task closed by the app, so the conflict dialog shows no false difference.
- `useAutoSeen(scope, ids)`: ids already read, in `localStorage`, same shape as `local-flag.ts`; the server draws nothing. Ids no longer closed by the app are forgotten.
- **Job:** ids read once per wedding, those tasks are left out of `data.tasks`. On error: log the code, send as today.
- Advice of `scegli-data-e-location` reworded; the two old texts go through `renamed-advice.ts` (stored text is never rewritten).

## Alternatives considered
| Option | Pros | Cons | Why not |
|---|---|---|---|
| Database triggers that write `done` when the fact happens | Date of completion, no extra read | Triggers on about ten tables of five areas; changes real rows on release day; reopening when the fact goes back needs to know who closed it | Writes on the couple's data |
| Facts worked out in TypeScript from the pages' own readers | No SQL, reuses `inviteCounts` and the like | Percorso, Home and job would each load guests, links, answers, gifts and Soldi; `service_role` would need new grants on guests; a partner without those permissions would see another state | Slower, and two truths |
| Daily job that closes them | Simple | Up to a day late; Vercel Hobby runs it once a day; writes rows | Same |
| No column: the reopening stays on the device | No migration | Lost on another phone, the partner sees it closed | AC3 fails |
| At release, ask before closing ("Sono già fatti: li chiudo?") | Nothing moves without a yes | A second state to build for one day, and tasks still late until answered | The notice plus "Riapri" gives the same control |

## Impacts
- **Performance:** one call per page, at most 12 `exists` on one wedding. Target under 50 ms with 300 guests, measured in T1; existing indexes should be enough.
- **Contracts:** old code ignores the new column; the new code on the old schema works as today, so the order of migration and deploy does not matter.
- **Later:** when R-22 is live, `programma-giornata` can be added with one `exists` and one text.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| A task closes too early and its reminder is lost | low | high | Only certain facts; doubtful tasks left out; one item still "Previsto" keeps it open; reason, notice and "Riapri" |
| SQL and the Inviti page disagree on "sent" | medium | medium | Integration test: same data, `toSend = 0` in `inviteCounts` if and only if the task closes, also with splits, trash, "Da rimandare", failed email |
| Existing tests expect those tasks open | medium | low | Full unit, integration and e2e run in T6; seeds are not changed to hide it |
| A list still being written closes and reopens its tasks | medium | low | It is the truth at that moment (BR3); marking by hand settles it |

## Steps
| Step | Tasks | What can be seen or checked at the end |
|---|---|---|
| S1 | T1, T2, T3 | Facts proved by tests in the database; Percorso, Home and emails already count them |
| S2 | T4, T5, T6, T7 | Reason, reopening, notices; whole feature on phone and computer; Guida |

## Tasks
Paths under `src/features/` unless complete. T1 and T2 run in parallel; then T3, T4 and T5 in parallel (disjoint files, signatures above); then T6 and T7 in parallel.

| # | Task | Owner | Files (owned) | Depends on | AC |
|---|---|---|---|---|---|
| T1 | Migration, pgTAP, oracles, generated types, timing with 300 guests | developer A | `supabase/migrations/20261228100000_auto_done_tasks.sql`; `supabase/tests/{auto_done_tasks,core_schema,qa_catalog_matrix}.test.sql`; `tests/acceptance/support/matrix.ts`; `src/lib/supabase/database.types.ts` | — | AC1, AC3, AC4, AC5, AC8 |
| T2 | Domain texts, `autoDone` on `TaskView`, `rowToTask`, `useAutoSeen`, advice | developer B | `src/domain/timeline/{auto-done,auto-done.test,index}.ts`; `timeline/{model,model.test,test-fixtures,auto-seen,auto-seen.test}.ts`; `src/content/milestones/{it,renamed-advice}.ts` | — | AC2, AC5 |
| T3 | Reads and writes: `loadAutoDone`, Percorso, Home and date page loaders, action with `undo`, job | developer A | `timeline/{auto-done-read,queries,actions}.ts`; `home/data.ts`; `decisions/data.ts`; `jobs/supabase-job-db.ts`; `tests/integration/{auto-done,cron.job,home.data,timeline.percorso}.test.ts` | T1, T2 | AC1, AC3, AC4, AC6, AC7, AC9 |
| T4 | Percorso: reason in row and detail, closed by the app first in Fatti, notice with "Vedi quali", reducer, undo, conflict fields | developer B | `timeline/{TaskRow,TaskDetail,Notices,PercorsoScreen}.tsx`; `timeline/{view,copy,links,field-labels,use-task-writes}.ts`; their tests | T2 | AC2, AC3, AC5, AC6, AC9 |
| T5 | Home: notice row before the news (not on the day or after), "Annulla" with `undo`, ids of the closed tasks in `StepsData` from `buildSteps` | developer C | `home/{HomeScreen,TodoCard}.tsx`; `home/{model,types}.ts`; their tests | T2 | AC3, AC5, AC6 |
| T6 | e2e, visual and axe checks, whole existing suite | qa-engineer | `e2e/percorso.auto.spec.ts`, `e2e/support/seed.ts` | T3–T5 | all |
| T7 | Documentation and ADR | technical-writer | `docs/**` | T3–T5 | AC2, AC3 |

## Test plan
| Level | What | Cases | AC | Owner |
|---|---|---|---|---|
| pgTAP | `task_facts`, `auto_done_tasks`, backfill, grants | Each of the 12 keys: true, one piece missing, false again. Empty list; spouses, trash, party only, said no; link revoked, expired, split; email failed; deposit unpaid or on another location; item cancelled, planned, without supplier; gifts off or none; budget 0. `keep_open`, done by hand, deleted. Read-only member, other wedding, anon, service role. Backfill: reopened, never touched, marked again | AC1, AC3, AC4, AC5, AC8 | developer A |
| Unit | Texts, view, reducer, notices | Every key of the SQL list has a text and is in the catalogue; reopening; notice for 0, 1, many, read, new one after; no notice before hydration; counts and suggestions | AC2, AC5, AC6 | developer B, C |
| Integration | Loaders, action, job | Parity with `inviteCounts`; same state in Percorso, Home and date page; reopen, reload, fact off and on; undo; conflict; missing function or column; failing function: page error, email sent; no reminder and no Monday line, back after reopening | AC1, AC3, AC4, AC6, AC7, AC9 | developer A |
| E2E | One path on phone and one on computer | Choose date and location → notice → "Vedi quali" → reason → "Riapri" → reload and partner: still open; Home row and count; read-only partner; 320, 360, 1024, 1280, 1680 px, one theme, light and dark, axe | AC1–AC3, AC5, AC8, AC9 | qa-engineer |

## Documentation plan
| Type | Destination | What changes |
|---|---|---|
| Functional (it is the Guida) | `docs/functional/percorso.md` | New section "Compiti che si chiudono da soli" with the 12 tasks, why, Riapri; "Invitati" no longer says that nothing completes by itself; "Save the date" unchanged |
| Functional | `home-e-novita.md`, `promemoria-email.md`, `panoramica.md` if it speaks of marking tasks | The notice row; tasks closed by the app are not reminded |
| Technical | `docs/technical/{modello-dati,email-e-job}.md` | Column, function, behaviour of the job on error |
| ADR | next free number at the merge | Needed: first state of a task that is derived and not stored, and one function that reads across areas |

## Release plan
- Path: PR → checks → merge = production; the migration starts with it. The preview has no migration: there the app works as today, the trial is local with invented data.
- Before the merge: the prefix is newer than the last migration in production.
- Feature flag: none. Rollback: previous version from Vercel; schema stays. To stop only this part: a migration that makes `auto_done_tasks` return nothing.
- After a rollback, before rolling forward, run `private.record_reopened_tasks()` again: a reopening made by the previous version writes no `keep_open` (it also keeps open the tasks brought back with "Annulla").
- After the deploy: Percorso and Home open; number of tasks closed by the app read, without names, and reported to the developer; next morning the heartbeat of the job without errors.

## Decisions
| # | Decision | By | Date |
|---|---|---|---|
| 1 | Q1–Q9 of the brief as proposed, under the night's instruction (log.md) | coordinator | 2026-12-25 |
| 2 | **The migration updates no existing row of `tasks`** (the developer's data are real). The tasks last reopened by hand before the release go into a new table `private.tasks_reopened_before (task_id primary key references tasks on delete cascade)`, filled with inserts only; `auto_done_tasks` leaves them out like `keep_open`. This replaces the "Backfill" of the Solution, and the version/conflict note in Critical points and AC5 falls | coordinator | 2026-12-25 |
| 3 | `scegli-catering` is not a recognised task (12 in all): the wedding cake is in the same Soldi category, so a cake agreed alone would close it and lose its reminder | coordinator | 2026-12-25 |

## Change log
| Date | Change | Why | Approved by |
|---|---|---|---|

## Outcome
