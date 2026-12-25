# FEAT-2026-037 — Programma della giornata per gli invitati: implementation plan

| Brief | Design | Size | Status |
|---|---|---|---|
| brief.md (proposed 2026-12-25) | design.md | M, one release | draft |

## Critical points
| Area | What changes | Cost / risk | Reversible? |
|---|---|---|---|
| New services and infrastructure | none | € 0 | — |
| New dependencies | none | — | — |
| Data model and migrations | Two new tables: the moments of the day, and the switch that shows them. No existing table, function or row is touched | The migration starts by itself at the merge, together with the new version | The app goes back to the previous version at any time; the tables stay, unused |
| Security and personal data | One new public read, reachable only by the server and only with a working personal link where somebody said yes. It returns the moments of those people and nothing else | A mistake would show the ceremony to who comes only to the party: the filter is in the database and has its own tests | — |
| Impact on the rest of the system | The guests' page gets a section after the answers. With nothing written, or the switch off, it is the page of today | The page is in use by real guests: if the programme cannot be read, the page works without it | yes, with the previous version, or with the switch |
| Irreversible operations | none. A guest who has read the programme has read it: turning it off hides it from the next opening | — | — |

**Migration order (coordinator).** `supabase db push` in `migrate.yml` has no `--include-all`: a file with a prefix older than the last one applied stops the job. Planned tonight: FEAT-2026-036 `20261228100000`, this one `20261229100000`, FEAT-2026-035 `20261231…`. **Merge in this order: 036, 037, 035.** In any other order, the file left behind is renamed to a later prefix before its merge.

## Current state
- **Guest page:** `rsvp/[token]/page.tsx` → `rsvpLoadPage` → `GuestPageView`, shared with the test page (`src/features/rsvp/public/GuestPageView.tsx`). Open answers: `RsvpForm` draws summary, "Modifica" and then the slot `after`, today the gift list (`RsvpForm.tsx:181-208`). Closed: `RsvpClosed.tsx:65-74`, same slot. After a submit the browser holds the new state and the page is **not** read again (`RsvpForm.tsx:140`): something that appears after the yes must come with the answer.
- **Public RPCs:** `rsvp_page` was last rewritten in `20261223200000_invite_settings.sql:588`; every extra block so far redefined it in full. `private.rsvp_resolve` says whether a link works, whatever the answers' deadline (`20261203200000_rsvp_public.sql:115`); `private.rsvp_cover` says who it covers. `public-rpc.ts` rebuilds every key by hand.
- **Party only:** `guests.party_only`, with the public flag only for the people of the link (ADR-0006, `20261210100000_party_only.sql:553`).
- **Switch for guests:** `gift_settings`, `gifts_set_visible`, `VisibilitySwitch.tsx`. **Preview with the guests' own component:** `/regali/anteprima`.
- **Times of the invitation:** `invite_settings.ceremony_time`, `party_time`. No timetable exists; the step `programma-giornata` (`src/content/milestones/it.ts:413`) has no link.

## Solution
A table of moments in the area `guests`, written directly by the couple under RLS; a separate public RPC that filters by link; one component that draws the timeline for guests and preview.

### Migration `20261229100000_programme.sql` (additive)
**`public.programme_moments`**

| Column | Type and limit |
|---|---|
| `id`, `wedding_id` | uuid pk; uuid not null → `weddings(id)`; index `(wedding_id) where deleted_at is null` |
| `starts_at` | `time not null`, below 24:00, no seconds (same check as `ceremony_time`) |
| `title` | text not null, trimmed length 1..80, one line |
| `audience` | text not null default `'wedding'`, in `all`, `wedding`, `party` |
| `place` | text, null or trimmed 1..120, one line |
| `note` | text, null or trimmed 1..300, line breaks allowed |
| `deleted_at`, `version`, `created_*`, `updated_*` | as `other_costs` |

- Control and direction characters refused in the three texts (class used by `private.invite_text_clean`).
- Triggers: `set_audit_cols`, `bump_version`, `guard_row`; `programme_moments_guard` (insert, and update of `deleted_at`; DEFINER, only raises): `guests/write` else `42501`, advisory lock per wedding, then `too_many_moments` at 40 live ones; `audit_row('title','place','note')` (BR11).
- RLS and grants, area `guests`: `select` with read; `insert` and `update` with write; no delete. `authenticated`: insert `(wedding_id, starts_at, title, audience, place, note)`, update of the last five and `deleted_at`.

**`public.programme_settings`** — `wedding_id` pk, `visible boolean not null default false`, audit columns. Copy of `gift_settings`, with the opposite default: no row = hidden. Select only.

**Functions** (`search_path = pg_catalog, pg_temp`; `revoke … from public, anon, authenticated, service_role`, then the grant)

| Function | For | Behaviour |
|---|---|---|
| `programme_set_visible(p_visible boolean) returns jsonb` | `authenticated` | `guests/write`; like `gifts_set_visible` |
| `private.rsvp_programme_json(p_link, p_wedding, p_now) returns jsonb` | nobody | below |
| `rsvp_programme(p_token_hash bytea, p_now timestamptz default null) returns jsonb` | `service_role` | `rsvp_resolve`; dead link → `{ok:false}`; else `{ok:true, programme}` |

`programme` is `null` when hidden, when nobody covered by the link has a yes, or when no moment is left; otherwise `{moments:[{starts, title, place, note, for}]}` and **nothing else**: no id, no count, no other key.
- `everything` = a covered person with yes and not `party_only`; `party` = one with yes and `party_only`. A moment passes if `all`, or `wedding` with `everything`, or `party` with `party`.
- `for` is `null`, except when the link covers both kinds (whatever they answered) and the moment is not for all: then `'wedding'` or `'party'` (BR2). A link of only one kind never carries it (AC7).
- Order: `(starts_at < '06:00'), starts_at, created_at, id`. `starts` is `HH:MM`.

No table grant to `service_role`. No hit on the attempts' limits: the server calls it only after `rsvp_page` or `rsvp_submit` answered for the same link, and those count.

### Guests' page
- `src/features/rsvp/public/programme.ts` (pure, no server import): `PublicProgramme`, `PublicMoment`, `pickProgramme(raw)` that rebuilds key by key (anything odd → `null`), `namesFor(moment, people)` for "Per Marta e Luca".
- `public-rpc.ts`: `rsvpLoadProgramme({token, people, now}): Promise<PublicProgramme | null | undefined>`. Nobody with a yes → `null`, no call. Error, missing function or a 3-second timeout → `undefined`, one fixed log line without data.
- `page.tsx`: after `rsvpLoadPage`, passes `programme ?? null` to `GuestPageView`.
- `submitRsvp`: on `ok` the same call with the saved people; `saved` gains optional `programme`. **`undefined` = not read**: the page keeps what it had. `null` takes it away (yes changed to no).
- `RsvpForm` draws `<ProgrammeSection>` between "Modifica" and `after`, from the last answer or the page; without JavaScript the POST renders the page again and gets it from the server. In the closed view `GuestPageView` puts it before the gift list inside `after`. A programme is drawn only if somebody shown has a yes.
- **Shared with FEAT-2026-035:** the order is programme, photos, gift list. The programme has its own prop and `after` stays as it is; photos go into `after`, before the gifts. `GuestPageView` changes by one prop and two lines.

### Couple's side
`src/features/programme/`:
- `data.ts` (user's client): `loadProgramme(db)` → `off` (codes of a missing table), `error`, or `{moments, visible, canWrite, partyGuests, day, place, times}`; `addMoment`, `updateMoment`, `deleteMoment`, `restoreMoment` with `versionedUpdate` and soft delete, as `other-costs/data.ts`; `setVisible`. `loadProgrammeEntry(db)` → `{count, visible}` or `null`, for the box in Inviti.
- `src/domain/programme/`: `orderMoments`, `isAfterMidnight`, `momentsFor(moments, "everything" | "party")` (same rule as the SQL), limits. A shared list of cases checks both.
- Page `/invitati/programma`: `ProgrammeScreen` with `ProgrammeSwitch`, `MomentList`, `MomentSheet`, `PreviewCard`. Both views are mounted once and hidden by CSS below 1024 px, so ADR-0016's rule on double content holds.
- No `guests/read` → redirect to `/invitati`, which explains.

### Compatibility
New code on the old schema: `PGRST202` for guests (page of today), `PGRST205` for the couple (box hidden, page says "non ancora disponibile"). Old code on the new schema: it knows neither table. Rollback: code only.

## Alternatives considered
| Option | Pros | Cons | Why not |
|---|---|---|---|
| A `programme` key in `rsvp_page` and `rsvp_submit` | no extra call | rewrites two functions in use by real guests; two branches doing it in parallel would silently drop each other's key | the riskiest place to touch, for a block the page can live without |
| All moments to the browser, filtered there | one place for the rule | the party guest finds the ceremony in the page source | breaks AC7 |
| The programme as one free text | almost no work | no order, no filter for the party | breaks AC2, AC3, AC7 |
| `revalidatePath` after the submit | no new field in the state | reloads the whole page under the animated invitation and the focus on "Grazie!" | more risk for the same result |
| Order by hand (drag, arrows) | moments without a time | another column, another conflict, hard on a phone | the time is the order (D4) |

## Impacts
Contracts: three new functions, none changed; `RsvpFormState.saved` gains an optional field. Performance: one short call more for who said yes; Inviti reads one more light query, isolated and in parallel. Configuration: none. Logs: fixed codes, never a text, token or name.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| A party guest sees the ceremony | low | high | filter in SQL; default "Solo matrimonio"; pgTAP on each combination; acceptance test searches the raw HTML and the action's answer; security review |
| The answers break because of the programme | low | high | separate call after the save, bounded, any failure is "no programme"; test with the function missing and slow |
| "Solo party" understood as "the party" | medium | medium | words under each choice, preview for both guests, "Party" suggested as "Tutti" |
| Conflicts with FEAT-2026-035 and 036 in shared files | medium | low | few lines in each, listed under Tasks; whoever merges second updates its branch and runs the guest page tests again |
| Migration out of order | medium | medium | note under Critical points |

## Steps
| Step | Tasks | What can be seen at the end |
|---|---|---|
| S1 guests | T1, T2, T3 | with moments put in the local database: the programme after a yes, for both kinds of guest |
| S2 couple, checks and texts | T4–T8 | the whole flow, from Inviti to the guest's page |

## Tasks
`pub/` = `src/features/rsvp/public/`, `prog/` = `src/features/programme/`. Each component comes with its test.

| # | Task | Owner | Files (owned) | Depends on | AC |
|---|---|---|---|---|---|
| T1 | Migration, pgTAP, oracles, generated types | developer A | `supabase/migrations/20261229100000_programme.sql`; `supabase/tests/{programme,core_schema,qa_catalog_matrix,qa_cross_wedding}.test.sql`; `tests/acceptance/{support/matrix,rls-api.test}.ts`; `tests/unit/service-role-grants.test.ts`; `src/lib/supabase/database.types.ts` | — | AC2, AC3, AC5–AC7, BR1–BR3, BR7, BR10, BR11 |
| T2 | Domain rules with the shared cases; public types and `pickProgramme`; `ProgrammeSection` | developer B | `src/domain/programme/*`, `pub/{programme.ts,ProgrammeSection.tsx}` | — | AC2, AC7, AC9, BR2, BR4 |
| T3 | Guests' page: loading, submit, drawing in open, closed and no-JavaScript views; line in the thanks box | developer B | `src/features/rsvp/{public-rpc,public-actions}.ts`, `pub/{state.ts,GuestPageView.tsx,RsvpForm.tsx,RsvpSummary.tsx}`, `src/app/(public)/rsvp/[token]/page.tsx`, their tests; `tests/acceptance/rsvp.programme.test.ts` | T1, T2 | AC6–AC8, BR1–BR3 |
| T4 | Couple's data: reads, writes, schemas, actions, error texts, conflict labels. `types.ts` first, so that T5 can start | developer A | `prog/{types,data,schemas,actions,field-labels}.ts`, `tests/integration/programme.test.ts` | T1, T2 | AC1, AC5, BR7, BR9 |
| T5 | Page with every state of design.md; help entry with the first version of its Guida page (a test wants both) | developer C | `src/app/(app)/invitati/programma/{page,loading,error}.tsx`, `prog/*.tsx` except `ProgrammeEntry.tsx`, `src/components/HelpLink.tsx`, `docs/functional/{programma-della-giornata,README}.md` | T2, T4 types | AC1–AC5, AC9, BR5, BR6, BR8 |
| T6 | Ways in: box in Inviti, button in the Percorso step | developer A | `prog/ProgrammeEntry.tsx`, `src/app/(app)/invitati/page.tsx`, `src/features/guests/GuestsScreen.tsx`, `src/features/invites/couple/InvitesTab.tsx`, `src/features/timeline/{links.ts,TaskDetail.tsx}` | T4 | AC1 |
| T7 | e2e, visual checks, old schema | qa-engineer | `e2e/programma.{mobile,desktop}.spec.ts`, `e2e/{degraded,a11y}.spec.ts`, `e2e/support/stub-supabase.ts` | T3, T5, T6 | all |
| T8 | Documentation | technical-writer | `docs/**` | T5 | — |

**Parallel:** T1 with T2; then T3 with T4 and, once the types are there, T5; T6 after T4, beside T5. T7 and T8 together at the end. Up to three developers.
**Files also touched tonight by others:** `GuestPageView.tsx`, `page.tsx` of the guest, `GuestsScreen.tsx`, `invitati/page.tsx` (FEAT-2026-035); `TaskDetail.tsx`, `links.ts` (FEAT-2026-036); the oracles of T1 (both). Add lines at the end of a list or beside the save the date; no reordering, no reformatting.
**Reviews:** security on T1 and T3 at the end of S1; code at the end of S2.

## Test plan
| Level | What | Cases | AC covered | Owner |
|---|---|---|---|---|
| pgTAP | `programme.test.sql`, oracles | RLS and functions as anon, other wedding, read, write; column limits, control characters; 40 also on restore; no text in `audit_log`. `rsvp_programme`: exact keys; no row or off → null; nobody, only no, yes sent by the guest, yes written by the couple; everything, party only, mixed with each combination of answers (`for` whenever the link covers both kinds); order with 05:59, 06:00 and equal times; closed answers still give it; revoked, expired and unknown link → `{ok:false}` | AC2, AC3, AC5–AC7, BR1–BR3, BR7, BR10, BR11 | developer A |
| Unit | domain, `pickProgramme`, `namesFor` | shared cases equal to the SQL; unknown keys dropped, odd data → null; one, two and three names | AC2, AC7, BR2 | developer B |
| Component | guests | appears after the save without a reload; yes changed to no takes it away; `undefined` keeps it; closed view; test page without it; no date; "Per …" only when given; long texts; same HTML as before without a programme | AC6–AC9 | developer B |
| Component | couple | required fields, "Solo matrimonio" at the start, after-midnight line, suggestions with the invitation's times, switch disabled when empty, confirmation, read only, both previews, gold notice, limit, conflict | AC1–AC5, BR5, BR6, BR8, BR9 | developers A, C |
| Integration | `programme.test.ts` | add, change, delete, undo; two partners on one moment; partner with read only | AC1, BR9 | developer A |
| Acceptance (HTTP) | `rsvp.programme.test.ts` | the raw page and the raw submit answer: before the yes no title of any moment; for the party guest no title, place or note of the "Solo matrimonio" ones and no trace of the audience; switch off; the existing golden files of `rsvp_page` do **not** change | AC6–AC8 | developer B |
| E2E phone | 1 test | from Inviti: write three moments, preview for both guests, turn on; a guest answers yes and sees it, a party guest sees only theirs; no JavaScript; nothing sideways at 320 px | AC1, AC3–AC7, AC9 | qa-engineer |
| E2E computer | 1 test | couple's page and guest's page, 1 and 40 moments with long texts, 1024/1440/1680 px, light and dark, axe; measured: hour, dot and title on one line, columns aligned | AC4, AC9 | qa-engineer |
| E2E old schema | 1 case in `degraded.spec.ts`, option `programme` in the stub | a guest answers and sees the page of today; no box in Inviti | AC8 | qa-engineer |

While developing run single files; the complete e2e once, on a fresh `db:reset`, in the final QA run.

## Documentation plan
| Type | Destination | What changes |
|---|---|---|
| Functional (Guida) | `docs/functional/programma-della-giornata.md` (new), `README.md` | writing, who sees what, showing and hiding, group links with both kinds, after midnight |
| Functional | `conferme-di-presenza.md`, `inviti.md`, `percorso.md`, `panoramica.md` | the section on the guest's page; the box; the button; the line "non ci sono ancora" |
| Technical | `modello-dati.md`, `sicurezza.md`, `ambienti-e-rilascio.md` | tables, functions, public read, checklist |
| ADR | `docs/adr/0003-…md` | no new ADR: a dated note. A new block of the guest page has its own RPC, instead of rewriting `rsvp_page`; the filter by audience is in SQL |

## Release plan
- Path: PR (`e2e-full` label) → CI → squash merge. **Merge deploys production: yes.**
- Migration: one, started by `migrate.yml` at the merge, in parallel with the deploy; check its prefix against `main` just before (Critical points).
- Feature flag: none; the couple's switch starts off, so guests see nothing new at the release.
- Rollback: Vercel Instant Rollback, code only; never SQL in production.
- After the merge, read only: `migrate` green; Inviti opens and the box says "Scrivi il programma"; a page of `/rsvp/prova/…` is as before; no errors in the logs. **No moment is written and the switch is not touched in the couple's data.**

## Decisions
| # | Decision | By | Date |
|---|---|---|---|
| P1 | Own public RPC, `rsvp_page` and `rsvp_submit` untouched | architect | 2026-12-25 |
| P2 | Answers to D1–D8 of the brief chosen for the developer, listed for the morning | architect, to be confirmed by the coordinator | 2026-12-25 |
| P3 | Permission area `guests`, as invitations and links; no new area | architect | 2026-12-25 |
| P4 | `for` whenever the link covers both kinds, not only when both said yes (review 1, question 1) | coordinator | 2026-12-25 |

## Change log
| Date | Change | Why | Approved by |
|---|---|---|---|

## Outcome
