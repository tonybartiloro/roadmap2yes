# FEAT-2026-005 — code review, round 2 (step S2)

Verdict: approved (0 blocking; all 7 findings closed)
Scope reviewed: `0d4f1f9` (T3), `feea7ec` (T4), `eb5d5c7` (T5) against AC1-AC3, AC8, AC12, AC13, D3, D9, D11, D12, BR10, design §1-§2, plan T3-T5. No security round for this step (token URLs stay in client memory as in `LinkSheet`; no new server entry point). e2e not reviewed.
Closure checked on `e4c6cee` and `1da8d00`, plus design.md §1 and §2.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-20 | should | `src/features/guests/GuestsScreen.tsx:94,790-800` | `queueOrder(...)` ran on every render while the queue is open (full sort), new array identity each time; `firstNamesOf` scanned `live` per call. | BR11 and the plan's O(n) index. | `useMemo` the order; one Map for the names. | Fixed: `queue` useMemo (order + Map) only while open. | ✅ verified (`GuestsScreen.tsx:201-211`; `sheet` is declared above it) |
| REV-21 | should | `src/features/guests/components.test.tsx` | The queue order had no test. | The one piece that decides who comes first. | Screen test of the sequence. | Fixed: screen test. | ✅ verified: "Amici" (separate) before "Famiglia Rossi", loose person last, expects Anna, Paolo, Famiglia Rossi, Sara |
| REV-22 | should | `src/features/rsvp/DietSummary.tsx:33` | Closed disclosure kept all names and notes in the DOM. | AC8/BR2, BR11. | Render children only when open. | Fixed; test now expects no `diet-summary` while closed. | ✅ |
| REV-23 | nit | `src/features/rsvp/QueueSheet.tsx:401-408` | "Hai mandato tutti i link" shown even with dropped recipients. | The wording must be true. | "Fatto" plus a line with the count. | Fixed with three tests (one dropped, several, with "Ne resta 1 che hai saltato"); copy in design §2 Passo 3. | ✅ |
| REV-24 | nit | `src/features/guests/GuestsScreen.tsx` | `queueExpired` duplicated `createAll.disabled`. | Needless O(n) per render. | Use `createAll?.disabled`. | Fixed. | ✅ |
| REV-25 | nit | `src/features/rsvp/QueueSheet.tsx:161-163` | One `eslint-disable` with the reason above it; judged acceptable. | Disabled rules say why. | Keep. | No action needed. | ✅ |
| REV-26 | nit | design.md §1 | Presenze card after the whole `Summary`: accepted. | Design and code order differed. | Update design §1. | Coordinator aligned design §1 (line 8) and §2 (lines 74, 76). | ✅ (line 39 still says the Riepilogo alimentare sits "accanto a Per lato": harmless leftover) |

## AC coverage
AC1 ✅ · AC2 ✅ · AC3 ✅ · AC8 ✅ (closed means not rendered) · AC12 ✅ · AC13 ✅ (behaviour, order of the list, end states) · D3, D11, D12 ✅ · D9 is PR2.
