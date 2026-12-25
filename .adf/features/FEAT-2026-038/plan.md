# FEAT-2026-038 — Suggerimenti per i tavoli: implementation plan

| Brief | Design | Size | Status |
|---|---|---|---|
| brief.md | design.md | M | draft |

## Critical points
| Area | What changes | Cost / risk | Reversible? |
|---|---|---|---|
| New services and infrastructure | none; the proposal is computed in the browser from data the page already has | € 0 | — |
| New dependencies | none | — | — |
| Data model and migrations | Two new functions (accept, undo). No table, column, trigger or existing function changed; no row touched by the migration | Starts by itself at the merge, with the new version | Code goes back at any time; the functions stay, unused |
| Security and personal data | No data leaves the app. The functions run with the user's own permissions; only opaque ids travel | A read-only member is refused by the database too | — |
| Impact on the rest of the system | Accepting is the same write as "Assegna a tavolo": people's version goes up, so a form open on one of them shows the usual conflict dialog | — | yes |
| Irreversible operations | none. "Annulla" lasts 10 seconds; later, people are removed from the table by hand | Who was at a *deleted* table: after "Annulla" they are without a table, and restoring that table no longer brings them back (as with "Assegna a tavolo" today) | partly |

## Current state
- **Seats.** The trigger `guests_a_seat` gives the lowest free seat on any change of `table_id`; over the capacity it gives none and does **not** refuse (`supabase/migrations/20261208200000_sposi_testimoni.sql:136-215`). Locks: people in id order, then tables in id order (`guests_set_seat`, same file `:1025`).
- **Many people.** `guests_bulk` seats at **one** table per call and also moves who already sits elsewhere (`20261210100000_party_only.sql:70-180`). `guests_restore_seats` covers many tables but checks nothing: it overwrites a table given meanwhile and frees seats (`20261208100000_sala_posti.sql:364-451`). Both undo functions put back whoever moved in the meantime.
- **Rules already in the domain.** `seatable`, `liveTableOf`, `occupancy` (`src/domain/guests/{party,seating}.ts`).
- **Answers.** Per-person `presence` in `rsvpModel.guests` (`src/features/guests/rsvp-model.ts:43-75`); `null` when the read failed.
- **Screens.** `TablesPane` holds Elenco and Sala; "Crea tavolo" is in `TablesTab.tsx` and in the toolbar of `RoomView.tsx`.

## Solution
Pure domain function → preview with local ticks → one RPC → "Annulla" with a second RPC.

### Domain: `src/domain/guests/proposal.ts`
```ts
proposeSeats(input: { guests; groups; tables; presenceOf: (id: string) => "yes" | "no" | "pending" }): SeatProposal
type SeatProposal = {
  tables: { tableId: string; people: string[] }[];          // only tables that receive someone; group by group
  divided: { groupId: string; tableIds: string[] }[];
  apart: { groupId: string; tableIds: string[] }[];         // mates already seated elsewhere
  leftOut: { ids: string[]; groupId: string | null; reason: "no_room" | "too_big" | "no_adult" | "witness" }[];
  unused: { full: string[]; noCapacity: string[] };
}
proposalItems(p: SeatProposal, off: ReadonlySet<string>): { id: string; table_id: string }[]
seatsMissing(p: SeatProposal): number                       // people left out for no_room / too_big
```
1. **Units.** The people to seat of each live group; each person without a group alone.
2. **Order.** Groups with mates already seated, then the others by size (descending), then single people; ties by normalized name, then id. Plain comparison, no `localeCompare`, no clock, no random.
3. **Table for a unit**, among those with room for all of it: with its mates → same side and not the opposite → empty → any other; then the fewest seats left over, then name and id. A single person takes an empty table last. A unit with children and no adult accepts only a table where an adult of the group sits.
4. **Larger than the largest usable capacity:** the fewest tables that hold it, starting from the most free. Members clustered by last name (children join a cluster with an adult), largest cluster first to the table with the smallest part so far; if it does not fit, clusters are broken into adult + children, then one more table is tried. A division with a part of one person is taken only if no other exists. All or nothing.
5. **Two runs**, with and without the side preference; kept the one with fewer people left out, then the first.

### Migration `20261230100000_seat_proposal.sql` (additive)
Both `security invoker`, `search_path = pg_catalog, pg_temp`, `revoke all … from public, anon, authenticated, service_role`, then `grant execute … to authenticated` (class `user`). Errors `P0001` unless stated; `invalid_items` for a wrong shape, a repeated id, 0 or more than 1000 items.

| Function | Behaviour |
|---|---|
| `guests_accept_seats(p_items jsonb) → {seated: [{id, table_id, seat}]}` with `[{id, table_id}]` in seating order | Locks people (id order), then tables (id order), as `guests_set_seat`. A visible person that cannot be locked → `42501`. Then **every** condition, or `seats_changed` and nothing written: each person live, same wedding as the table, not spouse, not party only, without a live table, not answered `no`; each table live, not `spouses`, with a capacity, people already there + new ≤ capacity. Updates `table_id` one by one in the given order: the existing trigger gives the seat |
| `guests_undo_accept_seats(p_items jsonb) → {removed, kept}` with the `id, table_id` returned above | Same locks and permission. `table_id = null` only for live people **still at that table** (any seat); the others are counted in `kept` |

**Why conditions and not `version`:** the version also goes up for a phone number and does not for a seat (ADR-0005); the conditions are exactly what must still be true. No ADR: it applies ADR-0005 and ADR-0006.

### App
- `proposal-data.ts` (user's client, `retryDeadlock`, `notReady`, fixed texts) and `proposal-actions.ts` (zod, session, `revalidatePath("/invitati")`): `acceptSeats(items)`, `undoAcceptSeats(items)`. `seats_changed` added to `MESSAGES` in `data.ts`.
- `ProposalSheet` works on a **copy** of guests, groups, tables and answers taken at opening: a refresh behind it never changes what the couple is reading. After `seats_changed`: `router.refresh()` in a transition, new copy, new proposal. One state for the choices: `off: Set<guestId>`; the table's box is derived.
- After an unknown network failure the data are refreshed when the sheet closes, so an acceptance that did arrive is seen; pressing again gives `seats_changed`, never a double write.
- `TablesPane` owns the open state and the button, passed as a slot to `TablesTab` and `RoomView`. `GuestsScreen` gets **one line**: `presence={rsvpModel?.guests ?? null}`. `invitati/page.tsx` is not touched.
- **New code, old schema:** `PGRST202` → "non è ancora pronta", nothing written. **Old code, new schema:** ignores the functions.

## Alternatives considered
| Option | Pros | Cons | Why not |
|---|---|---|---|
| One `guests_bulk` per table, `guests_bulk_undo` for "Annulla" | no migration | half done if one call fails; moves who the partner has just seated; goes over the capacity; the undo unseats who was moved meanwhile | breaks AC3, AC7, AC8 |
| `guests_restore_seats` used to accept | no migration, atomic | no condition checked | breaks AC3, AC7 |
| Proposal computed in SQL or in a server action | always fresh data | harder to test, or a second read; the preview must be held in the browser anyway | the checks in the RPC give the same safety |
| Exact optimisation (all combinations, solver) | fewer people left out in rare cases | slow or a dependency; hard to explain | two greedy runs are enough: the couple corrects by hand |

## Impacts
Contracts: two new RPCs, none changed. Performance: the function runs only at opening; one write per person inside one transaction (150 people as "Assegna a tavolo" today). Configuration: none. Logs: codes only.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Someone's seat is changed by an acceptance | low | high | condition "without a live table" checked under lock; pgTAP and parallel HTTP test; the update touches only the given ids |
| The proposal looks odd (a family beside strangers) | medium | low | side preference, preview, ticks, "Annulla" |
| Children away from their parents in a divided group | low | medium | invariant in the property tests; last name clusters |
| Conflicts with tonight's branches (036, 037 before; 035 after) in `core_schema`, `qa_catalog_matrix`, `matrix.ts`, `database.types.ts`, `modello-dati.md`, `GuestsScreen.tsx` | high | low | one-line additions; after 037 is merged, take `main` in and regenerate the types |
| `db push` refuses a migration older than the last one applied | low | medium | prefix greater than 036 and 037; 035 merges after with a greater one |

## Steps
| Step | Tasks | What the developer can see or check at the end |
|---|---|---|
| S1 | T1, T2, T3 | locally: ask, untick, accept, undo, with invented data |
| S2 | T4, T5 | complete checks and Guida |

## Tasks
| # | Task | Owner | Files (owned) | Depends on | AC |
|---|---|---|---|---|---|
| T1 | Domain function with example and property-style tests | developer B | `src/domain/guests/{proposal,proposal.test,index}.ts` | — | AC2–AC4, AC9, BR1–BR9 |
| T2 | Migration, pgTAP and oracles, types, data and actions, integration and parallel tests | developer A | the migration; `supabase/tests/{seat_proposal,core_schema,qa_catalog_matrix,qa_cross_wedding}.test.sql`; `tests/acceptance/{support/matrix,seats.concurrency.test}.ts`; `src/lib/supabase/database.types.ts`; `src/features/guests/{proposal-data,proposal-actions,data}.ts`; `tests/integration/guests.proposal.test.ts` | — | AC3, AC6–AC8 |
| T3 | Button, preview, every state of design.md, toast with "Annulla", component tests | developer C | `src/features/guests/{ProposalSheet,ProposalTable,TablesPane,TablesTab,RoomView,GuestsScreen}.tsx`, `src/features/guests/{use-seat-proposal,screen-types}.ts`, `src/features/guests/proposal.test.tsx` | signatures above; closes after T1 and T2 | AC1, AC5–AC8, BR11 |
| T4 | e2e, visual and axe checks | qa-engineer | `e2e/invitati.proposta.{mobile,desktop}.spec.ts`, `e2e/degraded.spec.ts`, `e2e/support/stub-supabase.ts` | T1–T3 | all |
| T5 | Documentation | technical-writer | `docs/**` | T1–T3 | — |

T1, T2 and T3 start together (disjoint files, signatures fixed here); T4 and T5 together. Security review on T2, code review once at the end of S1.

## Test plan
| Level | What | Cases (incl. edge cases) | AC covered | Owner |
|---|---|---|---|---|
| Unit, examples | `proposeSeats` | mates seated with and without room; family of 4 with 3 + 3 free seats; 12 people and tables of 8; 9 people → 5 + 4, not 8 + 1; children whose parent said no; child without a group; witness with the switch on and off; full, over, no capacity, spouses' and deleted tables; pointer to a deleted table; single people by side | AC2–AC4, BR1–BR9 | developer B |
| Unit, properties | 500 generated weddings, own seeded generator (no dependency) | everyone to seat is proposed or left out, once; capacity never exceeded; nobody excluded by AC2 or already seated; a group that fits is at one table; no child without an adult; **shuffled input → same output**; a unit left out for `no_room` fits at no table; 300 people and 40 tables under 100 ms | AC2–AC4, AC9 | developer B |
| pgTAP | `seat_proposal.test.sql` and oracles | each condition of `seats_changed`, one at a time, with **no row changed**; order of the seats with a hole; the others at the table keep their seat; anon, read only, other wedding; wrong shapes; undo: all back, one moved stays, one deleted skipped | AC3, AC6–AC8 | developer A |
| Integration / parallel | data functions; two partners | accept twice → second refused; accept against "Cambia posto", a capacity lowered, an answer `no`: capacity and uniqueness hold, no `40P01` to the user; `PGRST202` | AC3, AC7, AC8 | developer A |
| Component | sheet and button | every state; ticks and count; table box; a refresh behind changes nothing; `seats_changed` keeps who was off; read only without button; answers missing | AC1, AC5–AC8, BR11 | developer C |
| E2E phone | 1 test | Elenco → propose → untick one → accept → toast → "Annulla"; 320 px nothing sideways, footer visible | AC1, AC5, AC6, AC8 | qa-engineer |
| E2E computer | 2 tests | (1) from Sala, partner seats someone while the preview is open → nothing saved, new proposal; (2) alignment at 1024/1440/1680, light and dark, few and many, axe | AC1, AC5, AC7 | qa-engineer |
| E2E old schema | 1 test in `degraded.spec.ts` | function missing: sentence, nothing written | AC7 | qa-engineer |

Existing tests of `room`, `tables`, `shell-tables` and the Sala e2e must pass unchanged, except for the new button in a toolbar. Complete e2e once, on a fresh `db:reset`.

## Documentation plan
| Type | Destination | What changes |
|---|---|---|
| Functional (Guida) | `docs/functional/sala-e-posti.md` | new section "Proporre i posti": who is counted, what is never touched, why someone is left out, "Annulla" |
| Functional (Guida) | `docs/functional/invitati.md` | one line with a link in "Tavoli" |
| Technical | `docs/technical/modello-dati.md` | the two functions, `seats_changed`, `invalid_items`, writes matrix |
| ADR | — | not needed: applies ADR-0005 and ADR-0006 |

## Release plan
- Path: PR (`e2e-full` label) → CI → squash merge, after 036 and 037 and before 035. **Merge deploys production: yes.**
- Migration `20261230100000_seat_proposal.sql` through `migrate.yml`, in parallel with the deploy. Feature flag: none.
- Post-deploy, **read only on real data**: `migrate` green; Invitati, Elenco and Sala open; the preview opens and is closed **without accepting**; no errors in the logs. The first acceptance is the couple's.
- Rollback: Vercel Instant Rollback, code only; schema corrected with a new migration.

## Decisions
| # | Decision | By | Date |
|---|---|---|---|
| P1 | A migration is needed: no existing function is at once atomic over many tables and careful of seats given meanwhile | architect | 2026-12-25 |
| P2 | Conditions checked under lock instead of versions | architect | 2026-12-25 |
| P3 | All or nothing on accept; "Annulla" skips who was moved meanwhile | architect | 2026-12-25 |

## Change log
| Date | Change | Why | Approved by |
|---|---|---|---|
| 2026-12-25 | "Largest table" (step 4) includes full ones | AC4, D3: a group is not split because a table is full | coordinator |
| 2026-12-25 | Accept also rechecks the children and witness rules; unticking the last adult unticks the child | REV-3, REV-4 | coordinator |

## Outcome
