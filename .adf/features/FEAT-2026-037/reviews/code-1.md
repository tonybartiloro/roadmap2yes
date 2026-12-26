# FEAT-2026-037 — code review (code and security), round 1

Verdict: changes requested
Scope reviewed: `origin/main..27c6f641` (T1–T6). T7 (e2e, visual) and T8 (docs) not in range. Tests not run; REV-1 checked on the compiled output in `.next`.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | blocking | `src/app/(app)/invitati/programma/loading.tsx:2,11`; `src/features/programme/ProgrammeScreen.tsx:36` | `loading.tsx` is a server component and imports the string `PROGRAMME_COLUMNS` from a `"use client"` module. On the server it gets a client reference (a function), not the string: the compiled chunk puts the source of a `throw` function into `className`. | The two-column skeleton of design.md never appears: on a computer the three blocks stack, and junk text reaches the HTML. Only components may cross that boundary. | Move the constant to a module without `"use client"` (e.g. `src/features/programme/columns.ts`) and import it from both files. A test can assert the skeleton's class contains `lg:grid`, but only a built page shows the fault. | Fixed in `3403db0a`: `columns.ts`; no other case in the feature; `client-boundary.test.ts` (failed before the fix) checks what server modules import from client ones. | ✅ |
| REV-2 | should | `docs/functional/programma-della-giornata.md:39` | The Guida says the group link shows the others' part when both kinds said yes. In fact one yes of somebody invited to everything is enough: the party-only person on that link reads the ceremony even after answering no, or nothing (`supabase/tests/programme.test.sql:157-158`), and then without "Per …". | The couple decides from this sentence whether to give a separate link; it understates who reads. | Say: "Basta il sì di chi è invitato a tutto: chiunque apra quel link legge i suoi momenti, anche chi è invitato solo al party, qualunque cosa abbia risposto. Per evitarlo, dategli un link suo." | Fixed in `3403db0a`: the Guida says it, with "Per …" now shown on such links. | ✅ |
| REV-3 | nit | `src/features/rsvp/public/RsvpForm.tsx:160-164` | Mixed link: the only full-invite yes becomes no, the party-only yes stays, and the re-read fails: the page keeps drawing the old union (ceremony included). A single link is fine (`someoneComes`). | BR3 "takes it away at once". No new data reaches the browser. | When the new read is missing, keep the old programme only if the yes answers cover the same kinds as before; else hide it. Or accept and record it. | Fixed in `3403db0a`: not read and different people saying yes = no drawing until the next opening; test added. | ✅ |

## Checked, no finding
- Party-only: filter in SQL, closed key set, `for` only with both kinds; HTML, RSC payload, action answer and no-JavaScript POST carry only the filtered list; fixed log line; React escaping, no links built from texts.
- Only after a yes, only with a working link (`rsvp_resolve`); `rsvp_programme` is secret-key only and called after `rsvp_page` / `rsvp_submit` answered.
- Guests' page: none, off or unreadable = same markup as today; the read follows the committed answers, bounded to 3 s, never throws.
- Migration additive; RLS, column grants, revokes, `search_path`, limit under advisory lock (restore included), character classes, cross-wedding filters, no text in `audit_log`, tables outside Novità.
- Two partners: versioned writes, conflict dialog, deleted-by-the-other; after midnight same rule in SQL and TS.

## AC coverage
AC1 ✅ (ProgrammeScreen, integration, PercorsoScreen, invitati page tests) · AC2 ✅ (shared cases, pgTAP) · AC3 ✅ (pgTAP, ProgrammeScreen) · AC4 ✅ (ProgrammeScreen) · AC5 ✅ (pgTAP, ProgrammeScreen) · AC6 ✅ (pgTAP, page.test, acceptance) · AC7 ✅ (pgTAP, acceptance) · AC8 ✅ (public-rpc, public-actions, page.test) · AC9 ⏳ T7 (e2e and visual checks; loading state see REV-1)

## Questions for the developer
1. Mixed group link, only the full-invite person said yes: the party-only person reads the ceremony with no "Per …", as if it were theirs too. BR1/BR2 as written. Keep, or name "Per …" whenever the link has both kinds? The confirmation "Chi viene solo al party vede solo i suoi momenti" is also not true on such a link.

Answer (coordinator, `3403db0a`): `for` whenever the link covers both kinds; confirmation text, BR2, design, plan P4 and tests updated.

## Release note
`main` ends at `20261227100000`: keep the order 036 → 037, or rename the file left behind (plan, Critical points).
