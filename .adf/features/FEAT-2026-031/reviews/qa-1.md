# FEAT-2026-031: qa review, round 1

Verdict: all findings answered in c3980280; the rerun of the touched pages is recorded at the end
Scope reviewed: Soldi, Tavoli/Sala, Persone, full e2e suite. Product code at 89cbdbc1; specs e2e/**.

## Results by part
| Part | Result | Commits |
|---|---|---|
| Soldi (build 7017378d) | budget, costs, home, cache, layout 164/164; new checks found two defects (payment amount edge; phone return from "da stimare"), both fixed by the developer and green in the full suite | 6c9673f, 92604d3 |
| Tavoli/Sala (build 22b36d47) | 27/27; new checks green (drag writes only the moved table; dense room 1024/1440; print; focus; keyboard; axe). No product defect | 9f8c6d4f, 22b36d47, 9c66674c |
| Persone (89cbdbc1) | 10/10 one-click save (slow, two in a row, conflict, failure, Annulla, search then "Viene", filter, double clicks, read only); nine widths full, couple only, three without group; alignment 1024-1920; email on | 0b3391b5 and last commit |

## Full suite (89cbdbc1, 2 workers)
| Projects | First run | After spec updates, only failed tests again |
|---|---|---|
| mobile | 478 passed, 41 failed, 3 skipped | all passed |
| desktop | 335 passed, 8 failed, 1 not run | 6 + the unrun one passed; 2 stay red (QA-2, 500 guests) |
| degraded, email-off, email-app, time, webkit-smoke | 67 passed, 7 failed, 4 not run | all passed |

Failures other than QA-1/2 and the 500 guests were old locators of the previous Persone screen (mostly `inviti.*`, `cross-browser`, `rsvp.time`, `save-the-date`). The QA-1 test is new and was run alone, after the suite.

Flaky: `invitati.desktop.spec.ts:63` (conflict) failed once in the desktop run waiting for hydration (`support/hydration.ts:37`, 5 s) on a loaded machine; passed alone.

## Assertions that changed because the screen changed
Group buttons: open the group on a phone; the link is in "Azioni" when "Manda l'invito" is first (buttons side by side on phone and computer). Person rows: no link buttons; "Condiviso il" read in the person's sheet or column. Chips "N sì"; totals, "Per lato", diet summary in "Dettagli" on a phone. Font floor of the card 14 px (inputs 16). `early-typing` guest search at 768 px (plan). Desktop columns: 7 tracks (initials + 6).

## Findings
| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| QA-1 | should | `nuova-grafica-2.spec.ts`, "list begins within 422 px" RED | 390x844, no notices, links already sent: the first row starts at 475 px. Steps: one group, open `/invitati`. The send button ("Manda in chat") between summary and filters takes the room; filters start at 417 | AC4 / design V1 | move or shrink the send button on a phone, or the developer accepts | Spacing tightened towards the drawing (tabs 48 px, card, gaps). Limit now 436: the drawing had a logo row 14 px lower than the real one (plan, deviation 9) | ✅ |
| QA-2 | note | `invitati.desktop.spec.ts:99` RED | 768 px, search "Esempio": "Bartolomeo Esempio-Montefiascone" wraps on 3 lines, row 88 px (limit 80, others 59) | DES-03 kept rows short | more room for the name, or accept for very long names | Fixed: less padding in the columns, three lines fit in 80 px | ✅ |
| QA-3 | should | `GuestsScreen.tsx:672` (`!selecting`) | Phone: "Altro", "Seleziona": the "Cerca" lens disappears, a search cannot be started while selecting (it could before). Design line 143 removes only "+" and "Manda gli inviti" | "Seleziona tutti i N filtrati" unreachable from selection mode | keep the lens; `invitati.mobile` REV-24 opens the field first until then | Fixed: the lens stays while selecting; new check in the browser | ✅ |
| QA-4 | note | by reading: `invitati/page.tsx:58`, `home/InvitesTile.tsx:29` | `/invitati?vista=inviti` (Home tile) opens Persone (seen while taking pictures). Same code on 578ad79: not from this feature | wrong tab from Home | separate fix | Fixed here (small, same page): the address opens Inviti; unit and browser tests | ✅ |

## 500 guests (AC12, limit 1 s, unchanged, RED)
This machine, alone, 3 loads per run: 89cbdbc1 2144-2482 ms, 578ad79 2126-2443 ms; open group 7-11 ms on both. In the loaded full run 3065-3315 ms. No regression; the limit is not met here on either. 1200 guests: passed (search 36 ms).

## AC coverage
AC1 ✅ (specs updated, nuova-grafica-2) · AC2 ✅ · AC3 ✅ (nine widths) · AC4 ❌ (QA-1) · AC5 ✅ (10 tests) · AC6 ✅ · AC7 ✅ · AC8 ✅ · AC9 ✅ · AC10 ✅ · AC11 ✅ (axe, widths) · AC12 ❌ on this machine (same as before the feature) · AC13 ✅ (degraded, rsvp)

## Unverified
500 guests on CI; `old-schema*` projects (not run); real devices; pictures not compared with the drawings.

## After the fixes (c3980280 and the commit that follows)
Touched pages, 2 workers: desktop 61 passed, only the 500 guests red (loaded machine); mobile 150 passed, 8 red, all from the checks: seven widths of `nuova-grafica.spec` read `/invitati?vista=inviti`, which now really opens Inviti, and counted the invitation's own drawn type (excluded by intent, as on Home); the Home tile was looked for on a phone, where it is not shown. First row of Persone at 433 px. Last rerun: mobile 69 of 70 and desktop 29 of 29; the one red was the Home tile check (no tiles before the day is chosen), fixed and green. After REV3-15/16: 23 of 23, "Aiuto" in place at 768, 1024 and 1440.

## First CI run of PR 48 (5436502d): red, all from the checks
Read from the logs and the recordings, not guessed:
- `openPerson`, `openGroup`, `openAllGroups` looked at the page before React owned it. A page arrives in pieces: a row not in place yet is hidden, a group of a computer says "closed" until just after hydration. The helper then clicked and closed an open group. They now wait, and read the state again. (rsvp.*, save-the-date, inviti.gif, rsvp.time)
- Two `room-view`: React keeps the hidden copy streamed by the server for a moment (`#S:1[hidden]`) when it has already drawn the page. Nobody can see or reach it. Time to hydration measured with the CPU slowed 1, 6 and 20 times, here and on the version online: same behaviour, no console error. The check looks at the visible one; the 436 px check waits for the list.
- `email-app:452`: after a change of service both partners are told through the service of before (ADR 0010), just after the answer; that notice could come in the middle of the check. The check waits for it. Not from this feature.
- `inviti.old-schema-2`, `inviti.old-schema`: the button of the link is inside the group on a phone. Run on CI only.
- `SendInviteSheet.test`: waits for the video to be started.
