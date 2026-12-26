# FEAT-2026-035 — qa review, round 3 (release 3, task H7)

Verdict: changes requested (QA3-1, a layout fault the release 2 test now catches; no blocking or functional finding)
Scope reviewed: release 3 on `feature/FEAT-2026-035-uscita-3` (b8e25eaa), production build, stand-in for Drive, Backblaze and Cloudflare. Chromium only.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| QA3-1 | should | `couple/Cards.tsx:173-188`; `foto.aspetto` "release 2: gallery…", `to decide 1440` | At 1440 px with a file open beside the grid (state and QR cards side by side), "Cartoncino da stampare" wraps to two lines, icon off to the left, 68 px against 44 px for its neighbours. The one-line rules stop at 1150 px. Reproduce: gallery on, one report, `/invitati/foto?tipo=da-decidere` at 1440 x 900. | The buttons of one card do not match; the test is red, so CI will be. | Apply the compact rules whenever the QR card is narrow (container query). | | ❌ |
| QA3-2 | note | same screenshot | In the same view "Scarica tutto" and "Seleziona" drop under the filters, on a row of their own (design: same row). Only with the "Da decidere" filter shown. | Alignment. | accept, or icons only there | | ❌ |
| QA3-3 | note | `playwright.config.ts` `--host-resolver-rules` | The safety net does not block `*.r2.cloudflarestorage.com`. Calls are routed by the specs and by `photo-divert.cjs` (which did not divert R2 until this task). Not a test file: not changed. | A test that forgets the route would call Cloudflare. | add the pattern | | ❌ |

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
