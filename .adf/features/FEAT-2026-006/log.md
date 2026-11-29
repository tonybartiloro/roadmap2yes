# FEAT-2026-006 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-11-29
- Request: roadmap item R-08 "Location: costi a persona, extra e totale stimato", added by the developer on 2026-11-29 and put first ("è la prima cosa che mi serve"). Trigger: the developer asked whether the location "Costo indicativo" is per person and whether extras (per person or one-off) can be added; today an option has only `decision_options.cost_cents`, and extras go in the notes.
- Size: M — one capability (costs of a candidate location and their total), additive data model change on the location options, money arithmetic and a comparison view; no third-party personal data, no public page, no new service.
- Team: product-owner, architect, designer (UI), developer(s), reviewer, qa-engineer, technical-writer, release-manager.
- Housekeeping: FEAT-2026-005 closed (phase `done`, R-07 `done`, final log commits brought over from its branch since main has the squash merges); PR #8 (QA-24) recorded in the FEAT-2026-004 log. The roadmap change for R-08 is on this branch (43fbfc1), it reaches main with this feature's PR.
- Standing authorization of FEAT-2026-005 does not apply here: normal stops (roadmap requirements stop, Gate B, ready-to-release, Gate C).
- Code findings (for the team):
  - Location = `decisions.type = 'location'` (seeded key/type, `supabase/migrations/20261201200000_decisions_timeline.sql:392-393`). `decision_options` (M:56-78): title, comune, link, notes, pros/cons, `cost_cents bigint 0..1e11` (M:68), soft delete, `version` + `bump_version`/`guard_row`/audit triggers (M:408-439). Options are written directly to the table (column grants M:797/799, RLS area `decisions`), not via RPC; `private.options_after_write` logs `option_updated {fields}` from a hardcoded field list (M:589-599). Date candidates may link a location (`date_scenarios.location_option_id`, M:94-115).
  - App: `src/features/decisions/model.ts:95-185` (form values, `parseEuroToCents` from `src/lib/money.ts:49`), `schemas.ts:24`, `data.ts:316-460` (`versionedUpdate`, conflict payload), `OptionFormSheet.tsx:487-524` (location fields, "Costo indicativo (facoltativo)"), `OptionCard.tsx:101`, `field-labels.ts:14,42,52`, `CompareOptions.tsx:40-54` + `model.ts:732-812` (compare exactly 2 options, display only, no totals; cap in `DecisionDetail.tsx:203-209`).
  - Guest numbers: onboarding band `weddings.guest_band` (`up_to_50|50_80|80_120|over_120|unknown`, `core.sql:111`, labels `src/features/onboarding/model.ts:191-200`); real list `countGuests` → `{total, adult, child, infant}` (`src/domain/guests/counts.ts:15-31`); RSVP `presenceCounts` → `{yes, yesAdults, yesChildren, yesInfants, seats}` (`src/features/rsvp/summary.ts:78-113`).
  - Budget (`20261201300000_budget_notifications.sql`): versions, categories, items (planned/agreed), payments, all bigint cents ≤1e11, area `budget`; no link to decisions/options today.
  - Export JSON: options with `costCents` (`src/features/export/data.ts:241-243, 360-376`), `EXPORT_SCHEMA_VERSION = 1` (`src/domain/export/build.ts:10`).
  - Docs: `docs/functional/scelte.md:26-34`, `budget.md`, `onboarding.md:13,31`, `docs/technical/modello-dati.md:60,167,187`.

## F1 definition — 2026-11-29
- Product-owner wrote the brief (15 AC, BR1-BR6); challenge by architect (`reviews/f1-architect.md`, ARC-1..13, 2 blocking: compatibility both ways, guest counts without loading guest rows/diet data) and designer (`reviews/f1-designer.md`, DES-1..16; `design.md` draft). PO round: 28 accepted, DES-16 rejected (follow-up). Questions merged into D1-D15, applied as "(proposta)".
- Brief is 17 KB vs 15 KB target for M (round answers + 15 decisions): to be condensed after the requirements stop.
- Note for F2: the architect states `migrate.yml` waits for the production environment approval; in R-07 it ran without a pending approval. The plan must check the workflow and state the release order on facts.

## Requirements stop (Gate A via roadmap) — 2026-11-29
- Developer: per-person "Altri costi" need distinct adult and child prices; no "Costo indicativo" was ever entered (conversion stays defensive, no reminder); the estimate MUST be linked to the Budget (D12 → In, link defined by the team); date/season prices Out (D13); one PR (D15). Other proposals confirmed.
- Standing authorization (this feature only): "ora vai via dritto fino in produzione" → the coordinator proceeds through Gate B, ready-to-release, Gate C, PR, merge to main (= production) and the additive migration without asking. Hooks, permission blocks and the never-commit rules (real guest data, secrets, `.env`) still apply; a destructive migration would still stop.

## F2 plan — 2026-11-29
- Architect wrote `plan.md` (5 steps, T1-T13, critical points: one additive migration `20261205100000_location_costs.sql` — price columns + `cost_items` jsonb on `decision_options`, `location_estimates` table, `location_estimate_counts()` aggregate RPC without guest rows/diet data, `budget_items.location_option_id` with one live item per location, guards; conversion as `private.convert_cost_cents()` behind a transaction flag; no new service or dependency; code rollback via Vercel, schema forward-only).
- Release fact checked by the architect: the `production` environment has no required reviewers; `migrate.yml` runs on merge in parallel with the Vercel deploy (as in R-07 PR #10); docs saying "con approvazione" corrected in T13.
- Challenge: QA (`reviews/f2-qa.md`, QA-1..12, 3 blocking: degraded proxy for the new schema, BigInt oracle/boundaries, BR7 proof), PO (`f2-product-owner.md`, PO-1..5), designer (`f2-designer.md`, DES-17..24; `design.md` final). Architect accepted all but DES-17 (partly) and DES-23 (follow-up).
- Coordinator decisions under the standing authorization: design final before S3; stale-tab `cost_cents` window accepted; "Porta nel Budget" writes the confirmed amount; comment-only fix in `migrate.yml` kept.

## Gate B — 2026-11-29
- Approved by the coordinator under the developer's standing authorization ("ora vai via dritto fino in produzione"); covers routine git work, push, the PR and the merge to main (= production). Repository is public: fake data only.

## F3 S1 — 2026-11-29
- T2 migration `20261205100000_location_costs.sql` + `location_costs.test.sql` (188) + types (47f0e2b, 9a8d421, de1ea09, 2a5d202); T3 pure domain + `formatEuroBig` (ec52672, 121151c, 89db441); T4 QA security matrix 7 roles (1f27dee). Extra: `service_role` EXECUTE on `cost_items_ok` (seed via secret key needs it), `core_schema`/`qa_cross_wedding`/`rls-api` oracles updated.
- Review `reviews/code-1.md`: REV-1 blocking (decisions fixture vs regenerated types, fixed by T7 d1fcc71), REV-2..4 should, REV-5..9 nits; all closed (bb27410); REV-6 pgTAP price cap boundary waived as nit. Designer approved the domain texts, "scritti da voi" → "scritti a mano".
- db:test 30 files / 2550 pass. `adf verify` deferred to the end of S2 (typecheck waits for T7, in progress).

## F3 S2 — 2026-11-29
- T5 location-costs data/actions (0116d01, b133d91, cb5718a), T6 export (468c4d5, 0aedca6), T7 decisions layer (d1fcc71, ed6ae95, 26e1c83, 213a49c). Server enforces `canBring`, confirmed amount, seed only without categories, one link per location, "Aggiorna il previsto" only on a linked `planned` item.
- Review `reviews/code-2.md`: REV-10..13 should, REV-14..17 nits; all closed (a2a9fbe) except REV-10 (dedupe of the Budget versioned update) moved to S4/T10. Reviewer questions answered: `not_planned` on the server; old-schema page saved after the migration = accepted window (P10).
- `adf verify` runs at integration: the working tree carries in-flight S3/S4 work while steps overlap.

## F3 S3 — 2026-11-29
- T8 views (db741fd, 0bf2495, 14e3a9d, b40439e), T9 costs form (afd8e9f, 96c0a0f). T7 follow-ups `estimateWriterName` and three price rows in "Confronta 2" (213a49c).
- Review `reviews/code-3.md`: REV-19..22 should, REV-23..30 nits; all closed (8eac5ae). Coordinator answers: only date/location decisions exist (costs gated on `location`); "Costi a confronto" keeps the user's open state.
- T13 release checklist and outdated "con approvazione" lines fixed (1ae2663; checks 42-51; `migrate.yml` comment only).

## F3 S4 — 2026-11-29
- T10 Budget link UI and Budget integration (a4b4dd2, 17b1656): "Porta nel Budget" dialog, "Vedi nel Budget", `EstimateChangedHint` on card and Budget item with confirmation, states for no-longer-chosen/deleted location, reminder for another linked location; REV-10 dedupe (`updateItemPlanned` exported from `budget/data.ts`); reads moved to `location-costs/reads.ts` (no cycle); `loadBudget` reads linked locations only on the category page.
- Review `reviews/code-4.md`: REV-31..35 should, REV-36/37 nits; all closed (b8b82e5). Accepted notes: deleted-location reminder covered by e2e, focus after "Sì, aggiorna" stays on the toast. design.md §States aligned to "chiedi a {partner}".

## F3 S5, integration, QA and design — 2026-11-29
- T11 QA tests (c0fd33c, 67998ec, ab5e43d): `e2e/location-costs.spec.ts`, acceptance `location-costs.test.ts` (concurrency 10 rounds, old payloads, `rpc/set_config` unreachable), old-schema proxy location mode. T12 docs (6e1faa8, c9b6f93). T13 release docs (1ae2663, 9b44b35).
- Review `reviews/code-5.md`: REV-38..44 should, REV-45..47 nits, REV-48 question; all closed (6b385bd, verified by execution in qa-1).
- QA `reviews/qa-1.md`: round 1 pgTAP 2550, unit 1945, integration+acceptance 1100 (2 pre-existing skips), e2e 481 pass / 1 skip (mobile 230, desktop 216, degraded 12, webkit-smoke 9, time 9, email-off 5); round 2 after design fixes: unit 1952, targeted e2e 138 pass / 1 skip. No app defects.
- Design `reviews/design-1.md`: DES-F1..F3 should (NBSP after "€" in location-costs texts and Budget link amounts, full-width breakdown, 0-people state/group), DES-F4..F9 notes; all closed (3fc0163). `formatEuro` left unchanged app-wide; new `formatEuroNb`.

## F4 documentation — 2026-11-29
- Docs by T12/T13 (functional `scelte.md`, `budget.md`, `esportazione.md` with the export version rule; technical `modello-dati.md`, `sicurezza.md`, `architettura.md`, `sviluppo-locale-e-test.md`, `ambienti-e-rilascio.md` with checks 42-51; ADR-0001 follow-up note). Coordinator aligned `scelte.md` with the design-check fixes. `plan.md → Outcome` filled with follow-ups.
- Ready-to-release stop skipped under the standing authorization (D16); Gate C likewise.

## F5 delivery — 2026-11-29
- Gate C recorded under the standing authorization (D16). PR #11 opened with `e2e-full` (empty commit 17f0528 to rerun after the label cancelled the first run, R-04 precedent).
- CI round 1 red: `db` (integration `decisions.data.test.ts:542` still expected a plain space after "€" — DES-F1 introduced U+00A0; QA round 2 had not rerun integration) and `e2e-mobile` (2 tests: the sheet's live text had lost "per N persone" after DES-F5 — real a11y defect; spec read the calculation from the live region). Fixes: integration test NBSP, app 631086f `liveTotalText` with people and state texts, spec reads `total-view`. Local: integration 1100 pass, location-costs e2e 36/36 mobile+desktop. CI round 2 (4a21f2a) all green: checks, db, e2e-mobile, e2e-full, secrets, Vercel preview.
- Squash-merged by the coordinator (f147919). `migrate.yml` run 46274853777 green: `20261205100000_location_costs.sql` applied. Vercel production dpl_GEK2wVzcZBfyye8XHSxaWhrZVELn READY.
- Post-deploy 42-45 (release checks) by the coordinator: migrate green; `curl -I` on `/`, `/login`, `/scelte/location`, `/budget` → 307 to `/accesso` with CSP, HSTS, `X-Frame-Options: DENY`, `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy` unchanged; `/accesso` 200; no error/warning runtime logs in the last 30 minutes. Checks 46-51 (signed in) are left to the developer.
- Runbook line about the old-schema window corrected (no head count shown, not "Numero non disponibile").
