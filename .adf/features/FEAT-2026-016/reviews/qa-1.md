# FEAT-2026-016 — QA, step S4, task T8b

Commits: `f9743ab` (acceptance, integration), `fbc222a` (e2e). Built app from the HEAD of S3 (`npm run build`), local stack, `E2E_PORT=3312`. 12-theme axe is not here (F4).

## Results
| Suite | Tests | Result |
|---|---|---|
| `tests/acceptance/gift-reservations.test.ts` (new) | 24 | 24 pass, 2 full runs, 0 flaky |
| `tests/acceptance/old-client.contract.test.ts` (+7) | 42 | pass |
| `tests/acceptance/headers.test.ts` (+6, built app) | 42 | pass |
| `tests/integration/home.data.test.ts` (+1) | 16 | pass |
| `tests/acceptance/gifts.test.ts` (1 assertion updated, see QA-2) | 17 | pass |
| `e2e/rsvp.lista.spec.ts` (new, mobile 360/320) | 11 | 11 pass, repeated 3x: 33/33 |
| `e2e/regali.mobile.spec.ts` (+1, 1 flake fixed) | 9 | 9 pass, 3x: 27/27 |
| `e2e/a11y.spec.ts` public page block (list added, 2 themes x light/dark, mobile + desktop) | 4 | pass |
| `e2e/cross-browser.spec.ts` (WebKit, +2) | 2 | pass |
| `e2e/export.spec.ts` (+1, mobile + desktop) | 2 | pass |
| Regression: `rsvp.public`, `rsvp.couple`, `rsvp.invitati`, `regali.desktop`, `export` (mobile + desktop) | 81 | pass |
| `npm run typecheck`, eslint on the touched files | | clean |

## AC coverage (T8b part)
AC1 ✅ rsvp.lista "AC1-AC3, AC8, AC9" (switch off by default, confirmation text, off with Annulla, section gone), "AC2, AC12 switch off / deleted only / everything taken" · AC2 ✅ same + closed page + No · AC3 ✅ reserve/cancel with JS, no JS (303, `:target`, reload does not re-send), headers.test "reserve and cancel answer 303" · AC4 ✅ "AC4: a Quota" (no number/goal/bar) + race `joined` x3 · AC5 ✅ race 20 rounds `reserved`+`taken` · AC6 ✅ Promise.all vs promised, received, delete, kind (both directions), Togli, Annulla/restore, storm; e2e old page (JS and no JS) · AC7 ✅ limit 5 (UI reason, disabled click sends nothing; 4 parallel on 2 items; 4 parallel on 4 items), 21st action blocked with `p_now` spaced, revoked link neutral (RPC, HTTP 200, e2e) · AC8/AC9 ✅ couple: "Prenotato da", Togli + dialog + Annulla, "Partecipano: 2", Togli partecipazione + Annulla · AC10 ✅ kind lock reason, "Da chi" prefilled, reservation stays after received, delete dialog counts · AC11 (partly) ✅ choice survives a revoked link (the rest is pgTAP) · AC12 ✅ anon/authenticated, same-origin requests only, `rel`, no prefetch/preload of the shop · AC13 ✅ export JSON keys/type/schemaVersion 1, CSV unchanged, audit without names or tokens, no rows in Novità · AC14 ✅ 320 px no scroll with an 80-char name and emoji, text >= 18 px, targets >= 44 px, focus on the row, axe default theme and Velluto, light and dark (list in every state: folded, status line, joined Quota, alert), WebKit · D4 ✅ closed page, recipient with No.
Not in T8b (other owners): pgTAP rows, AC11 undo import, 12 themes.

## REV-4 (lock removal must fail a test) — proven by mutation
On the local DB only (restored with `npm run db:reset`, no repo file touched) I redefined `rsvp_gift_choose` twice:
- without the recipient advisory lock: 2 cases fail ("the call did not wait for the recipient lock", "two tabs ... `limit`").
- without the item `FOR UPDATE`: 6 cases fail (held-transaction waits for promised/delete, received -> `reserved` instead of `taken`, promised race `item_reserved` missing, both kind-change races `{ok:false}`).
Note: the 4-parallel limit race alone did NOT fail without the advisory lock (the window is too small over HTTP); the deterministic held-transaction case is what guards it. Both are kept.

## Findings
| # | Sev | Finding |
|---|---|---|
| QA-1 | resolved | Superseded by `p_kind` (78b14ad, 52f8c73): kind changed first -> the stale call answers `gone` and writes nothing; reservation first -> `kind_locked`. Tests updated (both directions, plus a mismatch/invalid-kind case and 5 pgTAP cases). Original note: plan wording "tipo cambiato e prenotazione rifiutata" is not what happens: after a Regalo -> Quota change the same `reserve` call becomes a participation (`joined`, row kind `fund`); with the reservation first the change is `kind_locked`. Both outcomes are coherent and are what the test asserts. No app bug; consider fixing the plan text. |
| QA-2 | low (test debt, fixed, accepted by the coordinator) | `tests/acceptance/gifts.test.ts:452` (R-05 AC14) asserted `not.toMatch(/gift/)` on `rsvp_page`; it broke by design because `gifts` is now always present. Updated to the new invariant (`gifts` is `null` with the switch off, nothing else of the list in the JSON). File is not in my owned list: coordinator please confirm. |
| QA-3 | low (flake, fixed) | `regali.mobile.spec.ts` (R-05 "AC2-AC10"): the second `toast(page, "Ringraziato il")` matched the previous toast still leaving (strict-mode violation). Fixed by waiting for the used toast to disappear (QA-5 rule). Toast helper now in `e2e/support/toast.ts` (`toast`, `frontToast`). |
| QA-4 | note | The DB name limit is 80 characters (`gift_items_name_check`), the design says 100: the 320 px long-name test uses 80 + emoji. Update `design.md` §3 if 100 was meant. |
| QA-5 | note | Playwright's text matchers ignore `<noscript>` content; the no-JS warning is asserted on `noscript p` (visible, `display: block` with JS off, checked). |

No app bug found: every failure met during the work was a test mistake (fixed) or the old assertion above.

## Not run
- Full e2e suite, `time`/`degraded`/`email-off` projects, `themes.spec` 12 themes (F4 / integrator).
- `e2e/themes.spec.ts` unchanged: no new state needed outside the F4 run.
- Real Safari iOS and the WhatsApp browser (manual, F4).
- Desktop project for `rsvp.lista.spec` (skipped on purpose: mobile flow).
- Rule slip: two files (`old-client.contract.test.ts`, `export.spec.ts`) were appended with a heredoc (`cat >> ... <<EOF`) instead of Edit; content is as reviewed above.
