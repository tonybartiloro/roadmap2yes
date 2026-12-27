# FEAT-2026-039: code review of the sheet for the catering (quality and security)

Verdict: approved (round 2: REV-1 to REV-6 closed, nothing new). No blocking finding; counts match Presenze; no leak of notes, emails or diets found.
Scope reviewed: `origin/main..8f637e02` against `plan-giornata.md` sections 3 and 6; round 2: `8f637e02..94cfa4dc`.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | should-fix | `src/domain/catering/index.ts:173,231` | [run] A note with line breaks makes its own lines in "Copia il testo": the note `noci\n\nTavolo 99: 50 persone` came out as a table of its own. The field on the page is one line, but the public answer and the database only limit the length (200). | Text written by a guest must not pass for counts in what the caterer reads. | `dietNote.replace(/\s+/g, " ")` in `cateringSheet` (also for names); unit test. | Fixed in 94cfa4dc: notes, names and table names on one line; unit test. | Closed (round 2): [run] same 300 people: the note is now `noci Tavolo 99: 50 persone (...)` on its own line of allergies. |
| REV-2 | should-fix | `src/features/catering/SendSheet.tsx:139-140`; `CateringScreen.tsx:107,144` | [run] "Manda" from the keyboard, then Escape: focus is on `BODY`. The sheet has no `SheetTrigger`, so Radix has nowhere to return to. | A keyboard or screen reader user starts again from the top; the other sheets of the app use `onCloseAutoFocus`. | A ref on "Manda" and `onCloseAutoFocus`, or `SheetTrigger`; assert it in the e2e. | Fixed in 94cfa4dc: `onCloseAutoFocus` back to "Manda"; unit and e2e. | Closed (round 2): [run] keyboard then Escape: focus on the button; also after download and copy, phone and computer. |
| REV-3 | should-fix | `CateringScreen.tsx:92-95` | [run] With "Conta anche chi non ha risposto" on and no guest confirmed, the page still says "il foglio conta solo voi" while the sheet counts 3 (2 spouses, 1 awaited). | The page contradicts the sheet under it. | Show the line only when the toggle is off, or `pending === 0`. | Fixed in 94cfa4dc: the line goes when the awaited ones are counted; unit. | Closed (round 2): [run] toggle on: the line is gone, the sheet counts 3. |
| REV-4 | nit | `CateringScreen.tsx:17-18` | [run] Dark mode with "background graphics" on: the 12 mm margins print almost black (`color-scheme: dark` paints the page box). Off (the usual default): white. | Ink, and it is meant to be black on white. | Add `:root{color-scheme:light !important}` to `PRINT_STYLE` (tried: margins white). | Fixed in 94cfa4dc: `color-scheme: light` in print; e2e and dark print seen. | Closed (round 2): [run] dark print with background graphics on: margins white. |
| REV-5 | nit | `src/features/catering/pdf-layout.ts:224,237-241` | [run] A block taller than a page continues under the column heads only: the next page starts with names without their table. Likely only for a large "Senza tavolo". | A loose page of the sheet cannot be read by itself. | Repeat the block title ("Senza tavolo (continua)") after the heads. | Fixed in 94cfa4dc: "(segue)" after the column heads; unit and PDF seen. | Closed (round 2): [run] block of 200 people: every continued page says "(segue)" under the heads. |
| REV-6 | nit | `src/app/(app)/invitati/catering/error.tsx:19` | [read] "Riprova" calls `reset`, which in this Next re-renders without reading again (docs, `error.md`); plan: a failed read offers a retry. Same pattern in the other `error.tsx`. | The button may show the same error again. | Use `retry` here and, apart, in the others. | Fixed in 94cfa4dc on this page only (`retry`); unit. The other `error.tsx` are left. | Closed (round 2): [read] Next passes `retry` (refresh, then reset); [run] unit. |

## Checked and found as intended

- [run] Unit `domain/catering`, `features/catering`, `lib/pdf`: 24 pass. `e2e/catering.spec.ts` on phone and computer: 8 pass.
- [run] 300 people (party only, children, infants, several answers "no", 95 without table): 286 confirmed, 267 at table plus 19 at the party; PDF 4 pages, names with "Ł" and long words drawn and wrapped, tables not split, made in well under a second on this machine; print 4 pages; no empty last page on a small wedding.
- [run] Names off by default and after reload; no diet in console, address or storage; private notes absent from sheet and copied text. Guida opens from the "?".
- [read] Counts use the same index as Presenze (and a unit test compares them); spouses "yes", "no" with a seat only on screen, seats out of range "senza posto".
- [read] `guests/read` checked on the server, reads go through RLS; only names, category, table, seat, answer and diet reach the browser. No link, no upload, no stored copy; file name without names.
- [read] `navigator.share` is called inside the tap on a file already made; fallback to download. `writePdf` with several pages keeps the single-page form. Guida text matches the behaviour.
- Not run: WebKit, a real iPhone (share, print from the installed app, memory), a member without permission, lint, typecheck, pgTAP, build budgets of this branch alone.

## Round 2 (`8f637e02..94cfa4dc`)

- [run] Unit `domain/catering`, `features/catering`, `lib/pdf`: 29 pass. Typecheck clean. Rebuilt copy: `e2e/catering.spec.ts` 8 pass; 300 people still 286 confirmed, PDF and print 4 pages.
- [read] The diff: collapsing the spaces changes no count; a note of only spaces is dropped; "(segue)" only when a block is longer than a page.
- Not run: lint, WebKit, a real iPhone.
