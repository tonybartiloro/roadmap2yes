# FEAT-2026-009 — QA 1 (F3, integrated result)

HEAD at the run: 476ae46 (`.next` rebuilt on it before the e2e run). Local stack reset with `db:reset`.

## Results per level
| Level | Command | Result |
|---|---|---|
| pgTAP | `db:reset` + `db:test` | PASS (32 files, 2880 tests) |
| Unit | `vitest --project unit` | PASS (132 files, 2141 tests) |
| Lint / emails | `npm run lint` | PASS (0 errors, 3 old warnings, none in gifts files) |
| Types | `npm run typecheck` | PASS |
| Build | `npm run build` | PASS (`/regali` present) |
| Acceptance, gifts | `tests/acceptance/gifts.test.ts` | PASS 17/17 (also with the 3 gifts integration files + `export.data`: 69/69) |
| Integration, whole project | `vitest --project integration` | 9 failed of 1184, none in gifts (see below) |
| E2E full (`E2E_PORT=3300 E2E_ALL_SERVERS=1`, all projects) | `playwright test` | PASS 514, 2 skipped, 0 failed |
| Flake check | `AC10: focus place 2 of 3` `--repeat-each=10` | 10/10 PASS |

The e2e-full run was done on the final HEAD (after 476ae46), so no further rerun of `regali.mobile` / `regali.desktop` was needed.

### Integration failures outside this feature (not product bugs of R-05)
- `acceptance/jobs.test.ts` (4), `unsubscribe.test.ts` (2), `email-off.test.ts` (1): Mailpit is not running (`127.0.0.1:54426` ECONNREFUSED; the job route answers 500). Environment, they need `mail:start`.
- `acceptance/rsvp.deadline.test.ts` ("today is the last open day", BR6) and `integration/home.data.test.ts` ("30-day reminder"): date-dependent assertions on the test machine's calendar day (2026-12-08). Not touched by the gifts diff; to be checked on CI, where they run on a fixed day.

## QA-17 (guard before RLS leaks item state)
Closed. The guard now checks gifts write first: an outsider inserting a received gift on my wedding gets exactly `42501`, own `wedding_id` + my item id gets `23503`, and no row is created. `gifts.test.ts` asserts exactly `42501`.

## Coverage matrix (grep of the AC/BR prefixes)
| AC/BR | Where |
|---|---|
| AC1 | unit (nav) + e2e `invitati.nav` (7 items 320/360/375, Inter and Work Sans), `guida.nav` (12 themes) |
| AC2 | component + e2e `regali.mobile` (empty states), `regali.desktop` (two columns, 4 tiles) |
| AC3, BR1, BR8 | unit + pgTAP + e2e (form errors, 200 limit with force click) + acceptance (199th race) |
| AC4, AC5 | unit + component + e2e flow (promised, Quota 40%, states) |
| AC6, AC7 | component + integration + e2e flow, `regali.time` (default and future date) |
| AC8, BR2 | unit + component + e2e (thanks, Annulla, Cambia data) + `regali.time` (midnight, DST, 29 Feb) |
| AC9 | unit + integration (>1000 rows) + e2e (summary, filter, focus on title) |
| AC10, BR4 | component + e2e (confirm, off list, Annulla, focus) + acceptance (delete race) |
| AC11, BR3 | integration + acceptance (10 rounds x 3 races) + e2e desktop (conflict on item and received, deleted item, already received) |
| AC12, BR5 | pgTAP + acceptance (RLS, family/planner, other wedding, anon) + e2e (family, old schema) |
| AC13 | unit + integration + e2e `export` (5 files, keys, CSV, formulas) + `degraded` (empty arrays) |
| AC14 | pgTAP audit + acceptance (audit sentinel, R-04 page) + e2e (no request to the link host, rel/target) |
| BR6, BR7 | `tests/integration/gifts.data.test.ts` |
| BR9 | reviewed: fake names only in seeds and tests |
| NFR a11y / themes | e2e `a11y` (page, forms, confirm, tabs), `themes` (12 themes x light/dark on the page with data; dialogs in 2 themes; empty states in 1) |

## Accepted gaps (no e2e, covered elsewhere)
- 6-item bar: only via the old-schema proxy (`degraded`, gifts mode), because no partner role lacks `guests` but has `gifts`; the hiding logic is in the `navVisibility` unit test.
- 1.000-received limit and "Mostra altri": component tests (`received.test.tsx`) and the 1.000-row paging integration test.
- Read-only partner: pgTAP (`qa_gifts_security`, a `role_permissions` test row) and component tests (no commands, note shown).
- Conflict on delete and on the thanked/promised toggles: component tests; e2e covers item and received edit conflicts.
- The 8 s Annulla expiry: component test with a fake timer (QA-16).

## Findings
None open. Earlier: QA-17 closed; the AC10 focus flake (Sonner restoring focus) fixed in 7dafdf5/05d8068/476ae46 and confirmed 10/10 plus the full run.
