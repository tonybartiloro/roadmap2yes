# FEAT-2026-032: QA, round 1 (T8)

Verdict: **changes requested** (2 defects to fix, 1 minor pre-existing). Dev server on 3342 (source `d494f347` at the end; the first runs started a few commits earlier), local database, invented data. No build, no full suite (coordinator).

## Defects

| ID | Severity | Steps | Expected / found | Test |
|---|---|---|---|---|
| QA-1 | major | `/regali` at 390 px with gifts to thank, tap "Mostrali" | The filter chip "Da ringraziare (n)" can be tapped. Found: the focused column title (`TAB_TITLE`, `gifts/list-card.ts`, fix of REV-24: absolute, z-10) lies on top of it; `elementFromPoint` at the chip's centre is the `h2` "Ricevuti". The filter cannot be removed with a tap. | `regali.mobile.spec.ts:61` fails |
| QA-2 | serious (axe, WCAG 2.5.3) | `/percorso`, month group toggle | Accessible name contains the visible words in order. Found: name "Chiudi {Mese}, n compiti", visible "{Mese} (n) Chiudi" (`timeline/TaskGroup.tsx` aria-label; wording of design §12). axe `label-content-name-mismatch`. | `a11y.spec.ts:110` fails (desktop) |
| QA-3 | minor, pre-existing (same button classes before) | `/budget/costi`, a cost whose name is one 54-letter word | No sideways scroll. Found: 108 px at 320, 39 px at 390, 4 px at 1024 (`OtherCostRow` name button does not break the word). Ordinary long names and amounts are fine. | none (noted in `nuova-grafica-3`) |

Note on A1: wider than the app shell (1456 px, as in the two earlier releases) the content is centred, so at 1920 it does not start at x 236. The test asserts x 236 at 1440 and the shell's edges at 1920.

## Reported by developer A (dev server)
- `inviti.public.mobile:144` hydration warning on `h1 tabindex`, and the duplicate key in `inviti.scene.desktop` Champagne (also seen in `save-the-date.spec.ts:162`, key "200"): **not from this feature**: `features/invites/scene` and `features/invites/public` are unchanged since `b7c4a6df`; the change in `rsvp/public` is classes only.

## Results (failed tests re-run after the test updates)
- Phone, changed pages: 145 of 157 passed first; after updates all pass except `regali.mobile:61` (QA-1) and `layout` "phone held sideways" (30 s timeout, see below).
- Computer, changed pages: 113 of 137 first; after updates all pass except the same `layout` test.
- Computer, save-the-date, nuova-grafica, nuova-grafica-2, a11y, invitati, budget, home, partner, brand, onboarding: 122 of 126; open: `a11y:110` (QA-2), `invitati.desktop:165` (500 guests under 1 s: dev server), `save-the-date:162` (duplicate key above); `save-the-date` AC13 fixed and green.
- `nuova-grafica-3.spec.ts`: 9/9 (mobile project).
- `layout` "phone held sideways": the click on "Altro" at 780x360 hangs on the dev server, probably under the Next dev tools button (bottom left, not verified). Check on the build.
- eslint (0 errors, 4 older warnings in other specs), prettier, tsc: clean.

## Not run
Phone project after the updates for save-the-date, nuova-grafica*, a11y, invitati, budget, home, partner, brand, onboarding, early-typing alone; `rsvp.*`, `inviti.*`, cross-browser, time, degraded, email-off, email-app, old-schema. Hand-made checks (double taps, Back, offline on every page, partner at the same moment, keyboard order, visual review light/dark) not done beyond what the specs cover.

## AC coverage
| AC | State | Tests |
|---|---|---|
| 1 | ✅ existing specs | percorso, scelte, regali.*, altro, guida*, location-costs, other-costs |
| 2, 5 | ✅ | nuova-grafica-3 "Percorso column" |
| 3 | partial: one h1 ✅, console ✅; CLS and double ids not measured | nuova-grafica-3 |
| 4 | ✅ | percorso "30/31/90/91", "In ritardo" |
| 6 | ✅ | nuova-grafica-3 "switch keeps the column" |
| 7 | ✅ note and cost sheet with onLine true; other writes by unit tests | nuova-grafica-3 REV-1 |
| 8 | ❌ QA-1 | regali.desktop, regali.mobile |
| 9 | ✅ | nuova-grafica-3 A9 |
| 10 | not checked in the browser (old styles inventory) | - |
| 11 | ✅ at 1440 and 1920 (1024, 1280, 1680 not measured) | nuova-grafica-3 A1-A8, A10, A7b (not: tab widths, "Vedi in Soldi" edge) |
| 12 | ❌ QA-2; sideways ✅ except QA-3 | nuova-grafica-3, a11y |
