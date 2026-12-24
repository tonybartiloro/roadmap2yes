# FEAT-2026-031: qa review, round 1

Verdict: changes requested (provisional: full suite still running)
Scope reviewed: Soldi, Tavoli/Sala, Persone. Product code at 89cbdbc1; specs e2e/**.

## Results by part
| Part | Result | Commits |
|---|---|---|
| Soldi (build 7017378d) | budget, costs, home, cache, layout 164/164; degraded Soldi 11/11; a11y/themes subset 40 passed, 12 skipped; new Soldi checks 6 pass, 2 red (D1, D2, later fixed by the developer: see full suite) | 6c9673f, 92604d3 |
| Tavoli/Sala (build 22b36d47) | tavoli/sala 27/27; new checks 15/15 (one flaky read of mine fixed, 6/6 repeated); QA-9 drag writes only the moved table; 16-table room no overlap at 1024/1440; print, focus, keyboard, axe; no product defect | 9f8c6d4f, 22b36d47, 9c66674c |
| Persone (build 89cbdbc1) | 10/10 one-click save (slow, two in a row, conflict, failure, Annulla, search then "Viene", filter, double clicks, read only); nine widths full, couple only, three without group; alignment 1024-1920; email on | 0b3391b5 |

## Findings
| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| QA-1 | should | `src/features/guests/GuestsScreen.tsx:672` (`!selecting`) | Phone: Persone, "Altro", "Seleziona": the "Cerca" lens disappears, so a search cannot be started while selecting (it could before). Workaround: open "Cerca" first. Design line 143 removes only "+" and "Manda gli inviti" | "Seleziona tutti i N filtrati" is unreachable from selection mode | keep the lens while selecting | | ❌ |
| QA-2 | note | `invitati.desktop.spec.ts:99` RED | 768 px, search "Esempio", person "Bartolomeo Esempio-Montefiascone": the name wraps on 3 lines, row 88 px (limit 80, other rows 59) | rows were kept short (DES-03) | more room for the name column, or the developer accepts 88 px for very long names | | ❌ |
| QA-3 | note | by code reading: `invitati/page.tsx:58`, `home/InvitesTile.tsx:29` | `/invitati?vista=inviti` (Home tile) opens Persone, not Inviti (seen in a screenshot run). Same code on 578ad79: not from this feature | wrong tab from Home | separate fix | | ❌ |

## 500 guests (AC12, limit 1 s, unchanged)
This machine, one worker, two runs of 3 loads. 89cbdbc1: 2144-2350 ms, open group 9-11 ms. 578ad79: 2126-2443 ms, open group 11 ms. No regression; the limit fails here on both. Not measured on CI.

## Full suite
On 89cbdbc1, `--workers 2`.
- mobile: 478 passed, 41 failed, 3 skipped (38.5 min). All 41 wait on the old Persone screen (group closed on a phone, buttons in it, search behind the lens), mostly `inviti.*` specs which part 2b had not touched. No product defect seen among them. Specs updated, rerun pending.
- desktop, other projects: running.

## AC coverage
AC1 ✅ (nuova-grafica-2, updated specs) · AC2 ✅ · AC3 ✅ (nine widths) · AC4 pending (test written, not yet run) · AC5 ✅ (Persone on a computer, 10 tests) · AC6 ✅ · AC7 ✅ (Home and Soldi same figure) · AC8 ✅ (legend) · AC9 pending full suite (D2) · AC10 ✅ except D1 pending full suite · AC11 pending full suite (axe) · AC12 ❌ here (see above) · AC13 pending full suite (degraded)

## Unverified
Full suite; AC4 test; screenshots not compared with the drawings; 500-guest time on CI; real devices.
