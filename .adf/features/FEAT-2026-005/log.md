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
