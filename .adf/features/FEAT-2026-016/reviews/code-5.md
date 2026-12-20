# FEAT-2026-016 — code review, round 5

Verdict: approved (no blocking; 2 should and 3 nit, none stops the PR)
Scope reviewed: commit ea24fd3 (list visible by default: migration edited in place, app, export, tests, docs, ADR-0008)

Checked: every place that decides visibility reads "no row = visible" (migration default `true`, `rsvp_page` line 200, `rsvp_gift_choose` line 336, `loadReservations` `!== false`, export data and build). No other migration, seed or source reads the switch. "Off" is still proved at DB level (pgTAP: `rsvp_page` gifts null with no item name in the page, `rsvp_gift_choose` `list_off`, nothing written, no list in the answer), at API level (`gifts.test.ts`: explicit off, the JSON has no sentinel and no "gift/regal") and at e2e level (`family({visible:false})`). "No row = visible" is proved by pgTAP (column default `true`, `rsvp_page` returns an object), by `gifts.data.test.ts`, `export.data.test.ts`, `export.test.ts` and `gifts.test.ts`. No test was weakened: the off assertions only gained an explicit off. The private fields stay outside the block (key-set test untouched). Fake names only.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-50 | should | `supabase/migrations/20261219100000_gift_reservations.sql:29` | The comment above `create table gift_settings` still says "no row = off", while default and RPCs now say on. | In the one file that decides a privacy default, a contradicting comment invites a wrong future fix. | Change to "no row = on". | | ❌ |
| REV-51 | should | `20261219100000_gift_reservations.sql` (whole file) | The in-place edit is right only if this migration was never applied to a remote DB (staging/prod). I found no sign in the plan either way. | If it ran anywhere, that DB keeps default `false` and the old `coalesce(..., false)`: the code says "on", the DB says "off" and no test sees it. | Confirm it is unapplied (`supabase migration list` on each remote) before merge. If applied, add a new migration instead. | | ❌ |
| REV-52 | nit | `src/domain/export/build.ts:255` | Comment says `[]` / `false` on the old schema, but the fallback is now `?? true`. The old schema gives `false` only in `data.ts`. | Two defaults for "no data" (`build.ts` true, `data.ts` false on a missing table) with a stale comment. | Reword: the fallback `true` is only for input without the key; the gatherer sets `false` on the old schema. The `false` choice itself is right (no tables, no list) and tested (`export.data.test.ts:899`). | | ❌ |
| REV-53 | nit | `src/features/gifts/types.ts:66`; `src/features/gifts/screen.test.tsx:222` | Comment "false when not ready or never set" is stale: never set now means true. The test title "AC1: off by default" is stale too (it passes `visible=false` explicitly). | Misleading for the next reader. | Fix the comment (`NOT_READY` stays false, correctly) and rename the test (for example "AC1: the off state shows its text; no switch on the old schema"). | | ❌ |
| REV-54 | nit | `docs/adr/0008-...md:21` | Point 1 still states "riga assente = spento ... al buio", followed by a pointer to the note at the bottom. It reads as current truth until the pointer. | A reader of the decision list may stop at the old sentence. | Rewrite the point as the current rule and keep the history in the note. | | ❌ |

## AC coverage
AC1 ✅ (pgTAP default and off cases, `gifts.data.test.ts`, e2e `rsvp.lista.spec.ts`) · AC12 ✅ (off: no data, key set unchanged) · AC13 ✅ (export true by default, false when off or on the old schema) · D4 ✅ (docs and ADR note aligned).

## Questions for the developer
1. Was `20261219100000_gift_reservations.sql` applied to any remote DB (REV-51)?
2. Product note, no change asked: with the switch on from the start, a new item shows to guests as soon as it is saved. The docs say so ("Una lista vuota non mostra nulla"); you decided this knowingly.

## Risposte del coordinatore — 2026-12-20
- REV-50, REV-52, REV-53, REV-54: commenti, titolo del test e riga dell'ADR allineati (commit successivo).
- REV-51: controllato in sola lettura su produzione (`supabase_migrations.schema_migrations`): ultima migrazione applicata 20261212100000 `operators`; `20261219100000_gift_reservations` mai applicata a un database remoto. La modifica in place è sicura. Nessuno staging con database proprio.
