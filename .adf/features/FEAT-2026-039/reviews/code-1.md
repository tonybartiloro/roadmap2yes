# FEAT-2026-039: code review, rounds 1-2

Verdict: approved
Scope reviewed: round 1 `origin/main..e74fac9b`; round 2 `e74fac9b..1925bb41`.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | should | `src/lib/email/templates/layout.ts:59,91-92` | Outlook for Windows ignores `max-width` and percentage widths on pictures. The card (`width="100%"`) takes the whole window and the roses stay at `width="560"`, on the left (their `<td>` has no `align`). Logo, title, button and footer are now centred, so the top looks broken. The full-width card is older; the centred content makes it visible. Not seen on a real Outlook. | AC8: nothing is out of place on the computer. | Put `align="center"` on the roses `<td>`. Better, also wrap the card in `<!--[if mso]><table role="presentation" width="560" align="center"><tr><td><![endif]-->` with its closing comment. The golden HTML then changes once more. | Fixed: `align="center"` on the roses and an `mso` table of 560 px around the card, with a test; golden HTML regenerated (43 files, words, subjects and texts equal). | ✅ (real Outlook not seen) |
| REV-2 | should | `src/lib/email/templates/guest-invite.ts:122-126`; `guest-invite.test.ts` | No test sees the new closing band: remove it, or change its colours, and everything stays green. The plan's test table lists no test that renders this letter for AC7. (Escaping of the couple's names there is covered by the existing hostile-name test.) | AC7: ends with a band with names and date in the invitation's colours. | One test with a non-default palette: after the instructions there is `bgcolor="${content.colors.bg}"` containing couple, date and the footer line, with `accent` and `ink`. | Fixed: test on wedding (Fioritura 2) and party (Champagne 1). | ✅ |
| REV-3 | nit | `templates.test.ts:117-127` | The footer link colour is checked for the reminder only; the digest has two links. | A link without the style is dark blue on the dark band. | On a digest, assert every `<a>` of the footer has the `paper` style. | Fixed: reminder (1 link) and digest (2 links). | ✅ |
| REV-4 | nit | `src/features/email-texts/preview.ts:17,136`; `preview.test.ts:66,111` | Comments and test names still say the theme changes only the logo. | They are now false. | "roses, logo and colours". | Fixed. | ✅ |
| REV-5 | nit | `docs/technical/email-e-job.md:73-74`; `docs/technical/architettura.md:251` | "Ambienti" and "Privacy" still speak of one PNG from `gen:icons`; there is also a JPEG from `gen:roses`, a second remote request at opening. In "Rose", "Lo stesso script" comes before the script is named. | Docs match the code. | Name both pictures and both scripts; move the new sentence after the script. | Fixed. | ✅ |
| REV-6 | nit (look) | `src/features/invites/scene/champagne.ts:45,241` | The brightest point of the room went from `#5a3012` to `#84400f`; the gold words `#f4cb86` over that stop go from about 7.4:1 to 5.0:1, before tone mapping and bloom. No test measures text on the 3D scene. | AC4. | Look at the last frame of "Cachi e ambra" on a phone, with the longest names. No change if it reads well. | Centre of the room darkened to `#743809`; `check:flashes champagne` still within the limit. | ✅ (about 5.9:1 by the same estimate; flashes not re-run by me) |

## What was checked
- Golden files (own script): 43 files, only `html` differs (57 fields). Subjects, texts, `to`, unsubscribe headers, keys and links are identical; the only new visible words are the tagline.
- Escaping and safety: picture URLs use only an approved theme id (retired and unknown names translated, no prototype keys) and are escaped; colours come from the theme catalogue and `STYLES`, never from input; names, date and footer in the new band are escaped. No new remote content in the guest letter. The proxy matcher excludes `.jpg`, so mail programs load the roses without a session.
- Sample emails in Chromium: no horizontal overflow at 320 px; with pictures off every word is readable.
- Contrast of the frame and of the card palettes: covered by tests (the band uses `ink`/`accent` on `bg`, tested in `state.test.ts`).
- Targeted unit tests (templates, themes, styles, tones, photo card, golden): 290 passed. No test weakened; the changed champagne hash follows the palette change.
- Diff text and pictures: no private data.
- Not run or not verified: e2e, build, full suite; real Gmail and Outlook, forced dark mode; the 3D scenes and the save the date on screen.

## Round 2
- Nothing new found. The `mso` comments are balanced around the card and add no visible text.
- Golden files against `origin/main` again: only `html` differs; subjects, texts, headers and links identical.
- Targeted unit tests (email templates, golden, preview, styles, invite card): 186 passed.

## AC coverage
AC1 ✅ (themes tests) · AC2 ✅ (`styles.test.ts`, `InviteCard.test.tsx`) · AC3 ✅ (`card.test.ts`; screen not checked) · AC4 ✅ (tests; see REV-6; flashes: log only) · AC5 ✅ (`templates.test.ts`, golden, `brand.spec.ts`) · AC6 ✅ · AC7 ✅ (`guest-invite.test.ts`) · AC8 ✅ (`templates.test.ts`; real Outlook not seen)

## Questions for the developer
None.
