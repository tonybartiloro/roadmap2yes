# FEAT-2026-005 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-11-28
- Request: `/adf:feature R-07` — roadmap item R-07 "RSVP: strumenti della coppia" (split from R-04 by D1 of FEAT-2026-004; ex AC15-AC21 in `FEAT-2026-004/brief.md → Rimandato a R-07`; decisions D6, D7, D11, D12, D13 of that brief still apply).
- Housekeeping: FEAT-2026-004 closed on this branch (368e395): phase `done`, production deployed 2026-11-28, R-04 `done`. PR #8 (QA-24, `.adf/project.md` only) open, CI green, waiting for the developer's merge.
- Size: L (roadmap says M) — third-party personal data including health data (dietary preferences) in a new CSV column and a catering summary; manual responses written by the couple on the RSVP tables (likely migration); a response deadline that changes the public page and its RPC (read-only mode). Same reason R-03/R-04 were L. The developer may lower it to M at Gate A.
- Team: product-owner, architect, designer, developer(s), qa-engineer, reviewer (+ security round), technical-writer, release-manager.
- Code map: `src/features/guests/` (Summary, FiltersSheet, GuestSheet, SelectionBar, ExportButton, `rsvp-model.ts`), `src/domain/guests/csv-export`, `src/features/rsvp/` (LinkSheet, data, actions, public RPC, public page), migrations `20261203100000_rsvp.sql` and `20261203200000_rsvp_public.sql`.

## F1 round 1 — 2026-11-28
- product-owner: brief draft, 15 AC rebuilt from the R-07 summary; original ex AC15-AC21 recovered by the coordinator from `c80714f` (feature branch history, squash lost it on main) and given to the team.
- architect `reviews/f1-architect.md`: ARC-1..15 (2 blocking: couple writes only through `guests/write` functions, no direct table grant; trigger stamps source/date so Annulla cannot restore "dall'invitato" → option A flag only for restore). L confirmed, one additive migration, no new service or dependency; proposes two PRs.
- designer `reviews/f1-designer.md` + `design.md` draft: DES-64..84 (4 blocking: queue Annulla must outlive WhatsApp round trips; save the response only when changed; conflict dialog on the response's own version; refused late submit must say it was not saved).
- PO response: 34 accepted, DES-76 partly (past dates refused, today = 23:59 per ARC-6), ARC-12 rejected (one "Salva" per DES-65). Questions merged into D1-D14, proposed answers applied. Brief 18.8 KB, 15 AC.

## Gate A — 2026-11-28
- Developer: "Confermo e vai avanti fino al rilascio in produzione senza chiedermi mai nulla per questa feature". D1-D14 confirmed as proposed, size L confirmed. Recorded `adf gate FEAT-2026-005 a roadmap`.
- Standing authorization for this feature only: no stops. Gate B and Gate C (both PRs, D8) are approved in advance; push, PRs, merges to main (= production) and the additive migration may proceed without asking. Still never: circumventing hooks, destructive migrations, real guest data or secrets in the public repo, writing `.adf/project.md`, changing Claude permissions. If something needs the developer's judgment that the brief/plan do not cover (new service, new dependency with cost, destructive change, scope change), the coordinator decides conservatively (smallest change inside the approved scope) and records it here.

## F2 — 2026-11-28
- architect: `plan.md` (S1-S7, T1-T20; PR1 = S1-S3 client only, PR2 = S4-S7 with migration `20261204100000_rsvp_couple.sql`) + ADR-0004.
- Challenge: qa-engineer `reviews/f2-qa.md` QA-25..36 (2 blocking), designer `design.md` final + `reviews/f2-designer.md` DES-85..98 (0 blocking), product-owner `reviews/f2-product-owner.md` PO-1..6 (0 blocking).
- Architect response: all accepted except QA-25 partly (restore keeps comparing with DB `now()`, P11: an e2e clock in the past would refuse a legitimate Annulla) and QA-27 partly (no staging; local stack + compatibility both ways, P12). Technical disagreement decided by the architect with reason; QA's other blocking (QA-26) accepted as T20. PO-3: architect corrected the premise — after a code rollback the DB still enforces the deadline (P13); rollback only for real breakage, reported to the developer at once.
- Coordinator: design §1.5 aligned to PO-2.

## Gate B — 2026-11-28
- Approved in advance by the developer (standing authorization, see Gate A). Recorded `adf gate FEAT-2026-005 b`; ADR-0004 → accepted. Covers commits, push, both PRs, merges to main (= production) per D8.

## F3 S1-S2 — 2026-11-28
- S1: T1 (ca9ec0f), T2 (4531355). Review `code-1.md` 0 blocking / 5 should / 5 nit + security round `security-1.md` approved (1 should). Fixes 8fc0a96, 70e1cbb, 1a49b64 (REV-9 signature change propagated to call sites). SEC-2 and REV-8 rejected with reason, accepted by the reviewer. Closed.
- S2: T4 started early (no dependencies) feea7ec, T3 0d4f1f9, T5 eb5d5c7. Review `code-2.md` 0 blocking / 3 should / 4 nit; fixes e4c6cee, 1da8d00. Deviation accepted (REV-26): Presenze card and Riepilogo alimentare sit below `Summary.tsx` ("Per lato" inside it), design §1 aligned. New queue copy (already-shared skip, singulars, "Fatto" with dropped recipients) added to design §2. Closed.
- Coordinator decision: a Sì with only an "Allergie o altro" note counts as "con preferenze" (AC8 lists it among preferences).
- Vitest full suite 1620 green at e4c6cee. Next: T6 e2e (QA running), T7 docs (running), T8 release checklist, then PR1.

## F3 S3 (PR1 integration) — 2026-11-28
- T6 e2e 4f0c356 (+ bcdd8a3, 7a525cb): found D1 (toggle visible text vs name, axe) and D2 (filters "Mostra N" off-screen) → fixed 905db41; T7 docs 63c62c8, f1c4843; T8 checklist c67f36e.
- Review `code-3.md`: 0 blocking, 5 should, 6 nit; coordinator fixed REV-32/33/37 (58b587d); others 3d5ba71, bcdd8a3, bd05a24, 7a525cb. Closed (0dc707e).
- Design check `design-1.md` in the browser: approved, DES-99 should + 4 notes → fa8d889; re-checked and closed (c1e8f39).
- QA integrated run `qa-1.md` (e848387): unit 1626, integration/acceptance 952, e2e 396/400 → 3 R-04 specs broken by PR1 (duplicate texts) fixed by QA in cf6f637, rerun 20/20; pgTAP `rsvp_public` test 59 fails only on a DB dirtied by e2e runs (row count of `private.rsvp_attempts`), passes on a fresh DB as in CI — follow-up, not a PR1 regression. No flakes.
- Gate C manual items (developer, after release): iPhone home indicator + sticky filter bar, real share sheet / WhatsApp hand-off, VoiceOver/TalkBack.

## F5 Release 1 (PR1) — 2026-11-28
- `adf verify` pass on 608312c (lint, typecheck, test, build). Ready-to-release stop skipped: standing authorization (Gate A entry). Phase F5 for release 1; it returns to F3 for PR2 (D8).
- Gate C recorded with the developer's advance approval ("vai avanti fino al rilascio in produzione senza chiedermi mai nulla"). Covers release 1; release 2 is covered by the same authorization and is logged separately.
- PR #9 opened (release-manager). CI: checks, db, secrets, preview green; `e2e-mobile`/`e2e-full` red on `a11y.spec.ts:259` and `themes.spec.ts:231`: strict-mode `getByTestId('presence-card')` matched 2 nodes — the live card and the hidden streamed copy (`<div hidden id="S:n">`) still in the DOM on slower CI. App renders one card. Fix in specs only: visible/role-scoped locators (aaa2784, 605ec42). Not merged; nothing in production yet.
- Release 1 done: PR #9 squash-merged b382a16 (19:52 UTC), CI all green on 220e32e (e2e-mobile, e2e-full), Vercel production READY (dpl_HYBYYqHUbqWQt59fMwD3Avb5ZstP), credential-free checks ok (pages, security headers, runtime logs clean). Checks 27-33 of "Rilascio R-07 PR1" need a signed-in browser: left to the developer.
- main merged back into the branch; phase F3 for PR2 (S4-S7).

## F3 S4-S5 (PR2) — 2026-11-28
- S4: T9 67278d6, T10 cbd3a7a (one additive migration `20261204100000_rsvp_couple.sql`), T20 QA matrix 93c4d70 (124 pgTAP + 23 HTTP). Code review `code-4.md` 1 should (REV-50) + security round `security-2.md` 1 should (SEC-10, same defect: "Ho capito" bumped the deadline token) + nits → cf971f8 (`deadline_version`, restore validation, bounds `deadline_invalid`, submit in id order, acceptance oracle). db:test 2180 green. Both rounds closed (9bfaf10, d906a58). REV-54 rejected (generated types).
- S5: T12 0081f54 + 68835ea (closed page, late-submit banner first, REV-60 header hint, REV-61 empty-answers probe, SEC-20 minimised props); T11 9433882 + 81cc82b (REV-63 settings read isolated so old-schema window keeps answers in export, REV-65 recursive chunking). Code `code-5.md` closed (b997300), security `security-3.md` approved (21578ac).
- Incident: T11's first commit was denied by the auto-mode classifier. Cause, very likely: the coordinator had told every subagent to sign "Co-Authored-By: Claude Opus 5.5" while that subagent runs on another model (false attribution). Not circumvented: the same agent recommitted once with its own model's trailer and it went through. From now on each agent uses the trailer of its own attribution reminder.

## F3 S6-S7 (PR2) — 2026-11-28
- S6: T13 b9cfc1b, T14 dea9114 + 3267e93 (coordinator: client batches with automatic rollback → all-or-nothing), T16 1fd1415, T15 b85937e + cd07db9. Review `code-6.md` 2 should (REV-70 person write skipped when unchanged 8d851d4; REV-71 network → unknown outcome bb6ccf8) + nits (9677e9f: LinkSheet shows the closed note too — coordinator decision; 66b8b81: "Risposte chiuse il …", "network" code). Closed.
- S7: T17 QA 6b510c6, f8f6006, 7efb608 (found the no-JS late-submit banner defect → fixed 3ff862c with `RsvpClosedGate`); T18 docs ec1af7f + e6144e6; T19 checklist 22ac2cb + c652e79. Review `code-7.md`: docs/checklist shoulds fixed; REV-88 coordinator 8c996b7; REV-89 c6adb1c.
- Design check `design-2.md`: DES-110 (Italian article "l'8/all'8") + 3 notes → 972ba03 (`withArticle`, single "Rispondi" in WhatsApp text); re-checked and closed (cb0ed87).
- QA integrated `qa-2.md` (de990b3): pgTAP 2180, unit 1732 (also UTC/LA), integration+acceptance 1029, e2e 432/433 (1 expected skip), no flakes, no defects.

## F5 Release 2 (PR2) — 2026-11-28
- All reviews closed (code-4..7, security-2/3, design-2), QA `qa-2.md` green. Phase F5 for release 2. Gate C: same standing authorization as release 1 (already recorded with `adf gate c`); the release-manager approves the `migrate` job right after the merge as per checklist 34-41, under that authorization.
- PR #10 first CI: e2e-mobile/e2e-full red on 2 new PR2 specs (bare test ids matching the hidden streamed copy, same as PR #9). QA swept all specs (f7b90aa); the rerun exposed a real app defect (undo toast id reused after remount → no undo on a second "Segna presenza") fixed in 41e9c91 with a regression test. Reviewed (17baf69). Not merged yet; nothing in production; migration not run.
- Release 2 done: PR #10 squash-merged 8558ba9; CI all green (e2e-mobile rerun once for a runner port clash, `db:start` bind error, not a test failure); `migrate.yml` db push production green (no approval gate pending, nothing approved by the team); Vercel production READY (dpl_31qEqDi13rifBZuDSvFnNUbWszif); credential-free checks ok (headers identical to release 1, neutral public 404, logs clean). Checks 35-41 (signed-in, fake guest, deadline set and removed at once) left to the developer. Final closure (phase done, R-07 done) to be written by the next feature's F0.

## Closed — 2026-11-29
- Closed in the F0 of FEAT-2026-006 (R-08): phase `done`, both releases in production (PR #9 b382a16, PR #10 8558ba9), R-07 `done`, `plan.md → Outcome` complete. Final log commits brought over from the feature branch (squash merges).
