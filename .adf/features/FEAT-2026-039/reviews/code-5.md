# FEAT-2026-039: code review, round 1 of "Papavero e cachi" in every style

Verdict: approved (second round: all findings closed; the new e2e run is the coordinator's to confirm)
Scope reviewed: `git diff HEAD` and `supabase/migrations/20270103100000_invite_palettes.sql`

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | should-fix | `src/features/invites/couple/StylePicker.tsx:229`; `e2e/nuova-grafica.spec.ts:824` | From 1024 to about 1080 px the Inviti tab has two columns and each of the five colours gets 61.6 px. "Crepuscolo" (Luci) is 73 px and leaves its box. Measured in headless Chromium with the app's Figtree; with four columns it had 80 px. | Regression at a common width (iPad landscape, small laptop). The e2e check only reads Ceralacca and skips 1024, so it passes. | Let the column width decide (container query, 5 columns only from about 26rem), or `lg:grid-cols-3` up to about 68rem. Add 1024 with Luci to the e2e check, and fix its "one row" assertion to match. | accepted: container query (`@min-[26rem]`), Luci read at 1024 and 1100 px. Checked: 3 columns at 1024, 5 at 1100, name fits. | ✅ |
| REV-2 | nit | `docs/technical/architettura.md:206,208` | Line 208 still says 24 contrast combinations (29 now). Line 206 reads badly: "con Papavero e cachi in tutti in `styles.ts`". | Docs must match. | "... 29 insiemi di colori in `styles.ts` (...)" and 29 at line 208. | accepted: fixed, checked in the diff; `tsc --noEmit` clean. | ✅ |
| REV-3 | nit | `scripts/invite-sheet.ts:109` | Prints `styles × 5` = 30 frames; 29 are drawn. | Wrong output. | Count the drawn ones, or use `allCombinations()`. | accepted: fixed, checked in the diff; `tsc --noEmit` clean. | ✅ |
| REV-4 | nit | `src/features/invites/couple/TestInviteSheet.tsx:158,239` | Fioritura with 5 in the saved settings would print "Fioritura, undefined". The app never writes that pair (style and colour always travel together), only a hand-made call can. | The other readers fall back through `resolveStyle`. | Take the name from `resolveStyle(event, style, palette).def.name`. | accepted: fixed, checked in the diff; `tsc --noEmit` clean. | ✅ |
| REV-5 | nit | `supabase/migrations/20270103100000_invite_palettes.sql:5` | No `set_config('lock_timeout', '5s', true)` before `alter table`, unlike the earlier invitation migrations. | An `alter table` that waits for its lock holds back the reads behind it. | Add the same `do` block. | accepted: fixed, checked in the diff; `tsc --noEmit` clean. | ✅ |
| REV-6 | note | same file, lines 1-3 | For the release. (a) App rollback after a 5 is saved: the old app cannot read it (Inviti tab does not load, the guest gets the page without animation, the sent list fails). Set those palettes to 1 first. (b) New app on the old schema, for the minutes between deploy and migration: saving 5 is refused; a save the date in colour 5 can leave the phone and fail to be recorded until the migration is in. | Operability. | Say it in the PR; no code change. | accepted: goes in the PR text. | ✅ |

## What was checked

- Every limit on a palette takes 5: type guard, zod (settings, send, save the date, test send), guest parser, sent archive, two RPC functions, four check constraints. No other limit found. Test-send ticket, email, photo pages and card resolve through `resolveStyle`.
- Fioritura with 5 falls back to its first colour; scenes index their tints with the resolved number only.
- Migration: both function bodies equal their latest definitions except the palette check; `create or replace` keeps grants; constraint names are the default ones of those inline checks; wider only. All four constraints have a pgTAP case with 5 (not run here).
- Palettes 1-4 unchanged; the noir overrides exist only on palette 5.
- Contrast: still cards (29) and wedding print ink covered by unit tests, which pass.
- Run here: 87 unit files (`domain/invites`, `features/invites`, `features/rsvp`), 1629 tests pass; `tsc --noEmit` clean. Not run by me: e2e, pgTAP, flashes, build. Coordinator, second round: 7103 of 7103 pgTAP tests pass on an empty local database.
- Colour names at 320 and 480 px fit. The sheets (other look) use auto-fit rows: five is fine.

## Questions for the developer

None.
