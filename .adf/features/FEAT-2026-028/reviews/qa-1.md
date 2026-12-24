# FEAT-2026-028 — QA review 1 (T4)

Local only, fake data. Code at `32d5215` plus the QA test commits.

## AC coverage
`std` = `e2e/save-the-date.spec.ts` (mobile 360 and desktop 1280).

| AC | Test | Result |
|---|---|---|
| AC1 | std "from the step to the chat", "without a date" (no guests) | pass |
| AC2 | std "from the step to the chat"; look at the six cards | pass |
| AC3 | std "touches nothing of the invitations" | pass |
| AC4 | std "the texts stay…", "a placeholder that does not exist here…" | pass |
| AC5 | std "reduced motion…"; look at first and last frame of real videos | pass (no-WebGL case: unit only) |
| AC6 | std "from the step…", "Scarica il video", "cancelled or failed share…", "cannot make the video" | pass |
| AC7 | std "from the step to the chat" | pass, see QA-1 |
| AC8 | std "touches nothing of the invitations" (all columns of the four invitation tables, counts, guest page; positive control: a real invitation changes the fingerprint) | pass |
| AC9 | std "from the step…", "the date changes after a send" | pass, see QA-2 |
| AC10 | std "the date changes after a send"; BR4 "the date changes with the sheet open" | pass (town change: unit only) |
| AC11 | std "from the step to the chat" | pass |
| AC12 | std "with no save the date sent…"; `inviti*`, `rsvp*` unchanged | pass |
| AC13 | std "Non lo mandiamo…" | pass |
| Users | std "a member who can only read…" | pass |
| Quality | std "reduced motion…", "Non lo mandiamo…": 320 px, targets 44 px, axe | pass |
| Old schema | `inviti.old-schema-3.spec.ts`, one check added | **not run** (needs a db reset); CI |

The tests assert what only the feature produces (test ids, texts, rows in `sent_save_the_dates`, the file given to the phone); the two "nothing happens" proofs (AC8, AC12) carry a positive control. No mutation build.

## Findings
| ID | Severity | What | Reproduction |
|---|---|---|---|
| QA-1 | Minor | "A chi mandarlo" lists people in random order (the guests come ordered by id): not alphabetical, groups can be scattered on a long list. | Two or more guests in one version, open the sheet, "Vedi i nomi": e.g. Luca before Anna. |
| QA-2 | Minor | "Com'era": the card box is cut under the names; date and town show only by scrolling inside it (the message under it does say them). | Send, then "Com'era", style Ceralacca, 360 or 1280 px. |

## Flaky test
`share.test.ts`, timer count: jsdom starts its own 16 ms frame timer after a DOM change unless one from real time is still pending; on a loaded machine it was left in the fake clock. Not in `share.ts`. Reproduced in a full run and with a forced 60 ms pause; fixed by letting 50 ms of fake time run before counting (ours are 4 s and more).

## Not a defect
Video button "never enabled" in bundled Chromium: without the stand-ins the video is made on a software GPU (50% after 60 s); the sheet shows the progress, "Annulla" and the slow notice. With a GPU it is ready in about 2 s.

## Not checked
Real phone and real chat apps (BR7), WebKit, `e2e-old-schema*`, the whole e2e suite.

## Run results
| Run | Result |
|---|---|
| `save-the-date.spec.ts`, mobile and desktop, four times over | 112 passed |
| `inviti*` + `rsvp*`, mobile and time | 151 passed |
| `inviti*` + `rsvp*`, desktop | 52 passed, 15 skipped |
| Unit suite, after the `share.test.ts` fix | 4905 passed, 4 skipped |

No app defect blocks the release.

## Closing
QA-1 fixed: people listed group by group, then by last and first name (`saveTheDatePeople`), unit and e2e test on the order. QA-2 fixed: the box is as tall as the card (`SentList.tsx`), e2e check that nothing scrolls inside it. `save-the-date.spec.ts` 28/28 after the fixes.
