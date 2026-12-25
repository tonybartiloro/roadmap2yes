# FEAT-2026-036 — code review, round 1

Verdict: changes requested (one should-fix, on tests; no defect found in behaviour or security)
Scope reviewed: `origin/main..HEAD` (T1-T5), code and security. Tests not run.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | should | `tests/integration/auto-done.test.ts:171-229`, `supabase/tests/auto_done_tasks.test.sql:146-216` | No test has a divided group (`rsvp_mode = 'custom'`, link on `split_id`): the third `union all` of `invited` and the split branch of `rsvp_targets` never run. Parity has no "Da rimandare" and no failed email either. | `plan.md:66` promises exactly these cases against "a task closes too early". By reading, the SQL is right; nothing keeps it so. | Parity: a custom group with two invitations, only one sent (`toSend` 1, task open), then both (closed). Add a sent invitation whose date then changes (still closed) and a failed email (open). | Fixed in e746ba07: parity case with a divided group (`split_id`), "Da rimandare", failed then sent email. | ✅ |
| REV-2 | nit | `src/features/invites/save-the-date/StepProposal.tsx:31`, `src/features/timeline/actions.ts:190-193` | "Annulla" after "Segna la tappa come fatta" sends `done: false` without `undo`, so it writes `keep_open = true`. | AC3: "Annulla" is not a reopening and puts everything back. No visible effect today (`save-the-date` never closes by itself). | `done: value, ...(value ? {} : { undo: true })`. | Fixed in e746ba07: `undo: true`. | ✅ |
| REV-3 | nit | `src/features/timeline/actions.ts:192-193` | A reopening made by the previous version (between migration and deploy, or after a rollback) writes no `keep_open`, and the backfill has already run: the new code may close that task again. | AC3 "never closes again"; very narrow window. | No code change: one line in the release plan (after a rollback, run `private.record_reopened_tasks()` again before rolling forward, knowing it also keeps the "Annulla" ones open). | Fixed in e746ba07: line in the release plan. | ✅ |

## Checked, no finding
- **Migration:** additive; no `update` of existing rows; constant default (no rewrite); `lock_timeout` 5 s; backfill inserts only, on a small log; private table and private functions unreachable by any API role.
- **Security:** `auto_done_tasks` is definer with fixed `search_path`; a user gets only their own wedding with `tasks/read`; the argument counts only without a user; anon has no execute; every fact is filtered by wedding; ids only; the job logs the code only.
- **13 facts:** each matches its row in the brief. "Sent" matches `sentOnLink` and copies (marks are oldest first); expiry ignored (BR4).
- **Reopening, fallbacks:** column covers both partners; Percorso and Home "Annulla" pass `undo`; function missing gives an empty set; column missing retries without it; any other read error is the page's error, and the job sends as before.
- **Markup and texts:** reason is one sentence in the title column; `NoticeRow`/`Alert` keep the icon beside the text; texts match the design.
- Migration prefix: no newer migration on the local `origin/main`.

## AC coverage
AC1 ✅ (pgTAP, `auto-done.test.ts`) · AC2 ✅ (`PercorsoScreen.test.tsx`) · AC3 ✅ (pgTAP, integration, screen) · AC4 ✅ · AC5 ✅ (pgTAP backfill, `auto-seen.test.ts`, Home) · AC6 ✅ (integration, `model.test.ts`) · AC7 ✅ (`cron.job.test.ts`) · AC8 ✅ (pgTAP) · AC9 partial: fallbacks ✅; widths, themes and axe wait for T6. Docs wait for T7.

## Questions for the developer
1. A person added to a family whose invitation already left counts as invited, so the two list tasks stay closed (brief row 23, BR4), although BR3 reads as if a new guest reopens them. Is that what you want?
2. One agreed item with a supplier closes the category task when nothing is "Previsto": a cake alone closes "Scegliere il catering" (Q5). Confirm in the morning.
