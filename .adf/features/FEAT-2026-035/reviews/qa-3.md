# FEAT-2026-035 — qa review, round 3 (release 3, task H7)

Verdict: approved (round 4, `PhotosScreen.tsx` change: QA3-1 and QA3-4 closed; QA3-2 a note; no functional finding)
Scope reviewed: release 3 on `feature/FEAT-2026-035-uscita-3` (b8e25eaa), production build, stand-in for Drive, Backblaze and Cloudflare. Chromium only.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| QA3-1 | should | `couple/Cards.tsx:173-188`; `foto.aspetto` "release 2: gallery…", `to decide 1440` | At 1440 px with a file open beside the grid (state and QR cards side by side), "Cartoncino da stampare" wraps to two lines, icon off to the left, 68 px against 44 px for its neighbours. The one-line rules stop at 1150 px. Reproduce: gallery on, one report, `/invitati/foto?tipo=da-decidere` at 1440 x 900. | The buttons of one card do not match; the test is red, so CI will be. | Apply the compact rules whenever the QR card is narrow (container query). | d1ea3792: compact rules follow the column (`@container`, under 15rem). QA round 2: fixed at 1024 and 1440, **not** between 1241 and about 1390 px with a file open (column 145-192 px): compact words still wrap, at 1366 "Cartoncino da stampare" is 58 px (`qr-file-aperto-1366.png`), under about 1360 "Salva come immagine" too. Proposal: below about 13rem put the buttons under the code (`flex-wrap` on the row, `basis-[13rem]` on the column). `foto.aspetto` now checks 1366 and is red. Round 3, c1520cca: under 13rem the buttons go below the code. Checked: fixed. | ✅ |
| QA3-2 | note | same screenshot | In the same view "Scarica tutto" and "Seleziona" drop under the filters, on a row of their own (design: same row). Only with the "Da decidere" filter shown. | Alignment. | accept, or icons only there | Author: four filters and two commands do not fit. QA: true with the words; with icons only they would (about 730 of 780 px at 1440), the `46rem` rule does not count the "Da decidere" chip. Small, only while something waits to be decided: accepted. | ✅ accepted |
| QA3-3 | note | `playwright.config.ts` `--host-resolver-rules` | The safety net does not block `*.r2.cloudflarestorage.com`. Calls are routed by the specs and by `photo-divert.cjs` (which did not divert R2 until this task). Not a test file: not changed. | A test that forgets the route would call Cloudflare. | add the pattern | d1ea3792: pattern added to the host rules. Checked. | ✅ |
| QA3-4 | note | `qr-file-aperto-1366.png`, `qr-da-decidere-1300.png` | With a file open, between about 1241 and 1415 px, the taller QR card stretches the state card beside it: about 255-290 px of blank above "Ferma i caricamenti". Around 1300 px "Ferma" and the options button, and the two links of the QR card, also take two rows each. | Looks sparse on a common laptop; nothing cut or overlapping, the two cards end level. | accept | Changed by the author instead: the two cards side by side only from a column of 47.5rem. Round 4: fixed, better than before. | ✅ |

## AC coverage
| AC / rule | Test (`foto` project) | |
|---|---|---|
| AC13 Cloudflare: connect, check read by the browser, second in order, gets the file when Drive is full, no key in any page | `foto.scarica` "connect with the check…" | ✅ |
| R6-CORS (no `GET`), R1-REGIONE (no `.eu`), no call to another host | "a CORS text without GET…" | ✅ |
| AC14 folder: number, size, hidden included, trial never, stop, reload, resume only the missing, byte for byte, reached by the link | "into a folder…" | ✅ |
| AC14 Drive refused and a file gone: list, CSV, "Riprova questi 3"; Google key not in page or browser storage | "Drive refused…" | ✅ |
| AC14 zip: opened with `unzip`, compared, failed file, part repeated, tick kept | "without the folder…" (one part) | ✅ partial |
| AC14 phone: explanation, address, single files | "on the phone…" | ✅ |
| AC15 A4 PDF in both formats, names in the invitations' order, as on the guests' page | "two formats as PDF…" | ✅ |
| Policy wider only on the known paths (AC13, AC14) | `tests/acceptance/headers.test.ts` (media expectation brought to the plan's policy, `scarica` added) | ✅ |
| axe, 320-1440, dark: guide, check, Options, card, download (empty, folder, zip, missing, phone) | `foto.aspetto` "release 3…" | ✅ |
| BR17 (Home suggestion), BR18 (download proposed before deleting) | unit tests only (`home/data.test.ts`) | — |

Test-side fixes: `foto.spec` and `foto.galleria` picked "Scarica" also inside "Scarica tutto"; `photos.ts` now cuts an answer without CORS headers instead of letting `fulfill` add them.

## Runs
- `foto` project once, 1 worker, no retries: 25 of 28. Failures: QA3-1; the ambiguous locator (fixed); a port clash caused by the ports I chose (3421/3422, used by the old-schema test). Rerun of the three: locator and schema tests pass; QA3-1 stays. With its single check at 1440 skipped for one run, the rest of that test passes.
- `headers.test.ts`: 60 passed, 1 skipped, 1 timeout at 30 s while the `foto` project ran; alone it passed (about 30 s: close to its limit). `foto-edge-config` passed. eslint on `e2e`: no errors.

## Not covered
- Real Cloudflare, Drive (CORS on `alt=media`) and Backblaze.
- Safari and Firefox: zip memory, two or more parts in a browser (500 MB each; cut and retry per part are unit-tested).
- The native folder window, disk full, permission taken back (engine unit tests only).
- The printed card on paper and its QR read by a phone.

## Round 2 (head 7e0e7b28)
- Full `foto` run of the coordinator, log read: 28 passed. No test measured 1241-1390 px, so it stayed green with QA3-1 open there.
- QR card measured every 3 px from 1151 to 1500, plus 1024 and 1025-1150, with four buttons ("Condividi" included): no file, file open, "Da decidere". Without a file all buttons are 44 px, one line, nothing cut. With a file the same except 1241 to about 1390 px; nothing is cut there either. Screenshots `qr-{senza-file,file-aperto,da-decidere}-{1024,1280,1366,1440}.png` in r35/shots.
- `headers.test.ts` "two sessions alternated": 28.2 s alone against the 30 s default (45 pages in a row). Timeout raised to 120 s on that test only; not split, the alternation is the point of it. Passes.
- `foto.aspetto` release 2 rerun with the 1366 width: fails only as QA3-1 says.

## Round 3 (c1520cca, build of the same code)
- Swept 1024-1500 px every 3 px, no file, file open, "Da decidere", four buttons: same height (44 px), same edges, one line, icon beside the words, nothing cut, no sideways scroll; buttons below the code at about 1241-1415 px with a file open, code centred, buttons the full width of the card.
- Phone and tablet (320, 390, 768): no card on the page, the "Il QR" sheet checked: same.
- Screenshots `qr-*.png` in r35/shots. `foto.aspetto` 5 of 5 is the coordinator's run, not repeated.

## Round 4 (`PhotosScreen.tsx`, 47.5rem, not yet committed when checked; the build holds it)
- Swept 1024-1500 px every 3 px, plus 320, 390, 768: no file, file open, "Da decidere". Buttons 44 px, one line, same edges, beside the code at every width; cards level (side by side) or same width (stacked); no sideways scroll; sheet at 320/390/768 as before. Screenshots `qr2-*.png` in r35/shots.
- One change of layout only, with a file open: stacked up to about 1418 px, side by side from about 1421. Without a file, side by side at every width.
- State card blank above "Ferma": 28 px stacked (was up to 287), 135 px side by side with a file, 149 px without (as before this fix, the price of level cards).
- Cost, accepted: with a file open under 1421 px the grid starts about 230 px lower than side by side (at 1366 x 900 the first tiles are cut by the fold).
- `foto.aspetto` run once: 5 of 5.
