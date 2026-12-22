# FEAT-2026-020 — QA, step S4, task T12

Commits: `17f2b45` (acceptance, unit), `bb622c7` (e2e). Built app from HEAD `0c84954` (`npm run build`), local stack, `E2E_PORT=3312`. 12-theme axe is not here (nightly matrix).

## Results
| Suite | Tests | Result |
|---|---|---|
| `tests/acceptance/email-texts.test.ts` (new) | 6 | pass, 3 runs |
| `tests/unit/email-preview-parity.test.ts` (new, also `TZ=America/Los_Angeles`) | 13 | pass |
| `e2e/testi-email.mobile.spec.ts` (new, mobile) | 6 | pass; `--repeat-each=3`: 18/18, 0 flaky |
| `e2e/a11y.spec.ts` Testi delle email block (mobile, light + dark) | 2 | pass |
| `e2e/email-off.spec.ts` (+1) | 6 | pass |
| `e2e/cross-browser.spec.ts` WebKit preview (+1) | 1 | pass (Playwright WebKit, not Safari) |
| `e2e/altro.spec.ts` + `e2e/guida.spec.ts` (mobile) | 31 | pass |
| `e2e/partner.spec.ts` recovery (AC57, D52, with log check) | 1 | pass |
| tsc, eslint on touched files | | clean |

## AC coverage
AC1 ✅ main path (list "Modificato da te|Tito il <data>", 3 "Predefinito", intro line), `altro.spec` · AC2 ✅ email-off "Testi delle email with the emails off" · AC3 ✅ main path (form starts from the text in use; other partner sees it) · AC4 ✅ main path (preview of the unsaved draft, pinned clock, no link/script, sandbox, writes nothing), parity unit through the 4 real callers, WebKit · AC5/AC6 ✅ errors test (unknown placeholder, web address, 101 chars not cut, nothing written, message under the field) + shared rule cases (T5) · AC7 ✅ preview shows `<b>` as text; parity case with HTML · AC8 ✅ emptied field test · AC9 ✅ restore + Undo (main path), 10 s expiry is a component test (QA-13) · AC10 ✅ conflict never overwrites, draft open and focused after "Annulla", restore/Undo · AC11 ✅ parity "a saved field breaks the rules" for 4 emails (and T8) · AC12 ✅ `partner.spec` recovery (T7) · AC13 ✅ 20 parallel `recovery_take` = 5, 25 from one network = 20 · AC14 (T2/T6/T8) · AC15 ✅ no sideways scroll 320/360 (page, preview frame, dialog), keyboard to Salva and Ripristina, `aria-invalid`/described errors, axe light + dark (list, form, errors, preview, conflict, draft, security email), expired session keeps the draft.
B6 ✅ edit never in Novità (Home and job audit; the audit rows exist without the text).

## Proof of the locks (CR-7)
Scratch schema copies of `recovery_take` built from `pg_get_functiondef`, differing only in the two lock lines: with locks 5/20, without 20/25 (>5, >20). Schema dropped; migration untouched.

## Not covered automatically
- Real screen reader (V16): manual.
- `multi_line` from the browser: the single-line input strips breaks (rule is in the shared case table).
- Old schema panel in the browser (V14), permission-denied panel in the browser (V15): the stub partners never reach the page; component tests and pgTAP cover them.
- The date "Modificato … il" is the database `now()`, checked by shape.
- Safari/iOS real device.

## Findings
None against the product. Test-side notes:
- QA-1 (info): axe hangs on a page with the sandboxed preview frame (no script is allowed in it, by design). The spec leaves the frame out and checks the email as its own document (its `srcdoc`), so the email's contrast is covered.
- QA-2 (info): `networkidle` never settles on the preview tab (the email's logo is requested from the configured site address, B11): the spec does not wait for it there.

## QA-3 (high, fixed in `1907ff5`): text typed before hydration was lost
Found by a CI flake of the WebKit preview test (CI run of PR 30): the preview showed the default subject instead of the filled draft. Reproduced locally by holding back the JS chunks, typing in "Oggetto", then releasing them: the field kept showing the text, but the form's state held the defaults, so the preview rendered the default, a tab change wiped the field and Salva wrote nothing ("nulla da salvare"). A person on a slow phone (or a browser restoring a field after Back/reload) would lose what they typed, silently. Fix: `EmailTextForm` adopts the DOM values at mount.
Regression: `testi-email.mobile.spec.ts` "text typed before the page is ready is kept" (held scripts; counter, "Modifiche non salvate", preview, tab change and Salva). Red with the adoption disabled (temporary, restored, `git diff` empty), green with it. The WebKit test now also waits for hydration before clicking the tab.
Results after the fix: `testi-email.mobile.spec.ts` 7 tests x5 = 35/35; WebKit preview x5 = 5/5; a11y block 2/2.
