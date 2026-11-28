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
