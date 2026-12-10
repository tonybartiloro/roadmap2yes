# FEAT-2026-012 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-10
- Request: roadmap R-10. Invitati solo al party: categoria, conteggi, RSVP e prezzo party per location (`.adf/roadmap.md → R-10`).
- Goal: la coppia segna chi viene solo al party; l'app li conta a parte negli invitati, nelle risposte e nei costi della location (prezzo party a persona nel totale stimato).
- Size: L (the roadmap says M). Cross-cutting (Invitati, public RSVP page, RSVP tools, Sala, Location costs); data model change with migrations; touches the public page guests reach without login. The method raises the size for migrations and shared contracts.
- Team: product-owner, architect, designer, developer(s), qa-engineer, reviewer (+ security round), technical-writer, release-manager.
- Housekeeping: FEAT-2026-011 closed (`chore(adf): close FEAT-2026-011`); no roadmap item.

## F1 round 1 — designer objections (DES-1..17)
Severity should/could. Accepted by the product-owner (27 accepted in total, 0 rejected); the decision per item:
- DES-1 neutral label "Invito: solo al party" + "Ti aspettano al party." (no gendered form; screen reader).
- DES-2 fixed line "Ora e luogo te li dicono gli sposi." on the public page; title/intro checked in F2.
- DES-3 field "Viene a": "Tutto" / "Solo al party"; chip; help "Chi viene solo al party non ha posto a tavola."; CSV column stays `invito`.
- DES-4 "Sì 30, di cui 8 solo al party" and "Posti a tavola 22" (text, not colour); same shape in the Invitati summary.
- DES-5 Sala confirmation: max 5 names then "e altri N"; merged with "Assegna… > Viene a" in one step; Undo message "Ho rimesso 3 persone; 1 posto era già occupato."; witnesses follow the same rule.
- DES-6 group command with an all-party group disabled, reason "Sono tutti solo al party."; mixed outcome "Aggiunte 3 persone; 2 solo al party non hanno posto."; line under "Senza tavolo".
- DES-7 bulk "Assegna… > Viene a" sheet, outcome computed before ("12 cambiano, 3 hanno già questo valore, 2 sposi saltati"), toast Undo 8 s.
- DES-8 Nuovo gruppo: top two-segment "Viene a" plus per-row switch `ui/switch.tsx` with visible label; same rule as the side sheet.
- DES-9 estimates: two fieldsets "Tutto" and "Solo al party" (Adulti/Bambini/Neonati), empty party = 0; sources show "92 + 30 solo al party".
- DES-10 location sheet: "Prezzo party a persona" after "Prezzo a persona", distinct accessible names, warning when party > 0 and adults empty.
- DES-11 one total status message ("Incompleta: mancano il prezzo a persona e il prezzo party"); lines state the counted people; child/infant party lines only when > 0.
- DES-12 one informative alert per sheet (not per row) for double counting with a quantity cost.
- DES-13 list row: party label as text on the second line, never colour alone.
- DES-14 empty filter "Nessuno viene solo al party." + "Togli il filtro"; read-only fields stay text.
- DES-15 diet summary "(2 al party)" when > 0.
- DES-16 CSV error "Riga 5: «invito» deve essere «tutto» o «party»." with case/space tolerance.
- DES-17 one Guida line for existing R-09 costs "Ospiti solo al party · 30 × € 40".

## F1 round 1 — architect objections (ARC-1..10)
Accepted by the product-owner (ARC-9 in the coordinator's form):
- ARC-1 no handshake needed: new columns are never rewritten by old code. Guards for deleted options, `costs_location_only`, history trigger (new `party_prices` key, no amounts) and column grants go to part 2. AC15 tests old field lists against the new schema.
- ARC-2 (blocking) the seat rule is a database rule on every path: `check (not party_only or table_id is null)` and `check (not party_only or spouse is null)`; bulk and witnesses skip with `skipped_party`; `guests_set_seat` refuses; `admin_mark_spouse` clears the flag. Migrate runs in parallel with the deploy, so old paths cannot be trusted to know the flag.
- ARC-3 marking and Undo reuse `guests_bulk` (`party_on`/`party_off`) and `guests_bulk_undo` (`party`); same signatures, `create or replace`.
- ARC-4 counts are additive keys (`guestListParty`, `yesParty`); manual estimates get three nullable party columns (null = 0); party = 0 changes no total.
- ARC-5 only `private.rsvp_people_json` changes; `rsvp_cover` still covers party-only people; the chosen location stays shown as today.
- ARC-6 level gate `m3` like `GUEST_COLUMNS`; a probe for option/estimate columns; below m3 the party controls are hidden and an import row `party` is a preview error "non disponibile ora".
- ARC-7 headerless 8-column CSV keeps working; a headerless export with answers fails on row 9 (error, not silent). Accepted.
- ARC-8 `party_only` enters `audit_log` (structural), not decision history or Novità (BR7).
- ARC-9 (should, Q) split into two PRs proposed; accepted in the coordinator's form: part 2 becomes a new roadmap item (see D6).
- ARC-10 party-only witness allowed, never seated.

## Gate A — 2026-12-10
- Developer: "Confermo, ma tutto un'unica feature". D1-D5 confirmed as proposed.
- D6 split rejected: one feature and one PR built in steps (part 1 AC1-AC10, part 2 AC11-AC18); estimates and party price back in scope, BR6 rewritten (0 party = today's estimates). Brief approved, 18 AC.

## Requirements stop — 2026-12-10
- Presented D1-D6 with proposed answers and the part-1 brief (AC1-AC10, BR1-BR9). D6 changes R-10's approved scope, so it was asked as a roadmap change. Waiting for the developer; answered at Gate A.

## F2 round 1 — objections and responses
Check of plan.md (tasks T1-T17) against every screen state of design.md.
- DES-18 (should) files outside T12/T13 (`OptionFormSheet`, `OptionCard`, `CompareOptions`, `DecisionDetail`, `decisions/model.ts`, `types.ts`, `schemas.ts`). Accepted: T12 = model/types/schemas/OptionFormSheet; T13 = CompareOptions, OptionCard, DecisionDetail, components.test.
- DES-19 (should) "Tavolo" field in GuestSheet. Accepted in T4: "Tavolo" and "Cambia posto" hidden while "Solo al party" is chosen; a table picked in the same edit is cleared silently.
- DES-20 (should) conflict rows for guest and location get component cases (T4, T13).
- DES-21 (should) "Segna presenza", RsvpQueue and Sala print checked in F3 (visual line in T15).
- DES-22/DES-23 (could) public card and diet summary test cases added (0 case = unchanged).
- QA-1 (should) golden fixture frozen from `main` before T11: new T18 (qa-engineer); T11 must not edit it.
- QA-2 (should) two independent probes (m3 only; neither), one degraded case each; old-client contract with both migrations applied.
- QA-3 (should) pgTAP cases for insert path, delete/restore, other bulk ops, witnesses in `p_move`, undo on a deleted person.
- QA-4 (should) exact keys on `rsvp_page` and `rsvp_submit`; mixed, all-party and other-group links; anon cannot read `guests.party_only`; all-party page has no lunch/ceremony text.
- QA-5 (should) CSV cases (a)-(e); existing position tests updated, not loosened.
- QA-6 (should) arithmetic bigint end to end (`estimate.ts:38-51`); a test with every line at its maximum.
- QA-7..QA-10 (notes) accepted: one "Nuovo gruppo misto" e2e step; long flow at 320 px plus short desktop pass; 8 s undo with fake timers; ports E2E_PORT=3301, E2E_EMAIL_OFF_PORT=3312, small seed, no concurrent 500-invitati test; axe only on new/changed surfaces in F4; frozen old history parser; parity cases with No, deleted and infant.
- PO-1 (should) people at a deleted table. Accepted: marking party-only always clears `table_id`; confirmation lists only people at live tables; restoring a table does not seat them again; the Annulla of "Cambia posto" maps `party_only_table` to a readable message. Rejected: Undo pointing back to a deleted table (would let `guests_a_seat` hand out a seat there); undo restores the table only if it is live.
- PO-2 (should) Confronta 2, option card and location conflict had no owner: added to T12/T13 with unit cases.
- PO-3 (should) seating entry points: "N solo al party saltati" in the "Assegna a tavolo" outcome; GuestSheet hides Tavolo/Cambia posto (T4).
- PO-4 (could) small AC texts become component cases.
- Architect: 20 accepted, 0 rejected entirely (PO-1 in part); plan.md updated (Change log 2026-12-10), 18 tasks. No question for the developer.

## Architecture stop (Gate B) — 2026-12-10
- F2 round 1 closed: QA 0/6/4, DES 0/4/2, PO 0/3/1. The architect accepted everything except the part of PO-1 that points Undo back to a deleted table (technical decision, same as the existing `assign_table` undo).
- Presented the solution and the critical points.
- **Gate B approved 2026-12-10** ("Sì, approvo"). Covers the routine git work (commits on the branch, push of the branch, PR, CI/review fixes). No pauses between steps requested.

## F3 build
- **Deviation (coordinator, 2026-12-10):** T11 changed `estimate()` to 4 arguments and `People` → `Headcount`. To keep the branch green between steps, the T11 developer also adapted the 5 callers mechanically (empty party prices, party 0; commit 4937e44). Behaviour unchanged; the real party UI and reads stay in T12/T13. T11 started early (after T18) and was reviewed with S4.
- **S1 done — 2026-12-10.** T1, T2, T3, T18, T11 (built early). code-1: 1 blocking, 2 should, 4 notes, all closed. security-1: 2 should, 2 notes, all closed. Decision: "Cambia posto" Annulla stays atomic, with a readable message. verify pass (unit 2476, pgTAP 36 files / 3417). REV-5 (domain helpers need callers) closed in S2.
- **S2 built — 2026-12-10.** T4, T5, T6. code-2: 3 should, 6 notes, all closed. Decision REV-8: the form Annulla appears only on "Segnato solo al party." / "Ora viene a tutto."; plain saves keep "Modifiche salvate."
- **S3 code built — 2026-12-10.** T7, T8, T9. code-3 (security focus): 1 blocking (old CSV header in export tests), 1 should, 2 notes, all closed. No security finding.
- **T15 QA part 1 — 2026-12-10.** acceptance 34/34; e2e party spec 9 passed (320 px + desktop); degraded 2/2; axe 0 findings. Decisions: QA-1 row errors keep no trailing period (as other import errors); QA-3 "non hanno tavolo" line shows with the "Senza tavolo" filter.
- **S2 + S3 done — 2026-12-10.** verify pass (unit 2530). Part 1 (AC1-AC10) complete.
- **S4 done — 2026-12-10.** T18, T11, T10. code-4 approved with 5 notes; security-2 approved with 2 nits. Golden data unchanged since c93e29f; pgTAP 36 files / 3470. Decision REV-2: the party infant row keeps "× gratis = € 0", consistent with the frozen infant row; design.md item 13 aligned. REV-1 and REV-4 checked in S5.
- **S5 done — 2026-12-10.** T12, T13, T14, T16, T17. code-5: 1 should (closed), 4 notes. Decision: the double-counting alert is singular for 1. T16: acceptance 51/51; location-costs e2e 58/58 on mobile and desktop; degraded passes; axe 0. Format check is not a CI gate; Prettier warnings on 2 files left as they are.
- **F3 integration, 2026-12-10.** `adf verify` passes on ec10008: lint, typecheck, unit 2581, build. QA-1 PASS: pgTAP 3470; integration and acceptance 1300; e2e 580/584 (4 stale tests on the new `invito` CSV column fixed in a734ea2, no assertion weakened); 500-guests run alone PASS; flakes 0. design-1 approved: DES-V1 checked after restarting the dev server; DES-V2 withdrawn (test d3daab3); DES-V4 closed by BR4; V3, V5, V6 notes with no action. design.md aligned.
- Round-by-round findings and commit lists: see `reviews/` (code-1..5, security-1..2, qa-1, design-1) and `git log` on the branch.

## F4 — 2026-12-10
- Docs: T17 (a4be416) updated six functional pages; the Guida reads them; the AC17 line is in scelte.md. ADR-0006 accepted. Both migrations carry header comments.
- Follow-ups, out of scope:
  - QA-A (pre-existing): the "Per quante persone?" dialog closes if "Cambia" is clicked before the live total settles.
  - DES-V3 (pre-existing): at 320 px toasts cover the content.
  - Hydration warning on `<details open>` on the public page.
