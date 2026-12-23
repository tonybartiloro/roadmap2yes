# Security review 1 — FEAT-2026-026 release 1 (E1, E3, E4, E5)

Range e095a3c..HEAD. Round 1: **changes requested**, 0 blocking, 5 should, 4 notes. Round 2 at the end. Read-only: no database reset, no test run.

## What holds (round 1, checked)
- `secret_box`: no table grant for any role, `authenticated` column list omits it, audit drops `secret_box/address/sender_name/reply_to`, `data.ts` selects named columns, the state returned by `run.ts` holds fixed texts, `ServicePanel` clears secret and code after each answer, no draft persistence, no `console.*` in `email-service/` or `lib/email/`.
- Box: random 12-byte nonce, GCM tag 16, key = HKDF-SHA256(`RSVP_LINK_SECRET` >= 32 chars, own label), AAD = label + wedding + service (a box moved to another wedding or service does not open), errors are fixed codes.
- No SSRF (Gmail host and Resend URL are constants); `EMAIL_TRANSPORT=smtp` refused on Vercel production and never uses the stored secret.
- Headers: DB `email_service_clean` and `run.ts` refuse CR/LF, C0/C1, bidi, line separators; `formatFrom` strips quotes, backslash, `<>`.
- SQL: `set search_path = pg_catalog, pg_temp`, qualified calls, EXECUTE revoked then granted explicitly. Login page states are global (no enumeration by address).

## Findings (round 1)

### SEC-1 (should) — guard rails only in the server action (E1, E3)
`email_service_save/activate/clear` trusted `p_secret`, `p_tested` from any partner JWT (`rls-api.test.ts:298`): a stolen session could write an unreadable box, stamp a test and switch it on (all email stops, recovery included), or change address/reply-to with no test.

### SEC-2 (should) — secret opened before permission check (E3)
A family or planner member could make the server open the box and send a test through the couple's service.

### SEC-3 (should) — code gate is as strong as R26 (E3, docs)
Within 24 h of a stolen login, `PUT /user` sets a new code without the current one; with it the attacker installs their own Resend key, asks recovery for partner B and reads the link in their Resend log.

### SEC-4 (should) — sender and reply addresses change with no code (E3, E1)
With the saved Resend key, a test with a new `address`/`reply_to` passed and was saved: guest replies go to the attacker.

### SEC-5 (should) — test-send limit per instance and uncounted (E3)
In-memory `Map` per cold instance: quota burn on Resend (100/day) or Gmail.

### SEC-6 (note) — every page decrypts the secret (E4, E5)
### SEC-7 (note) — importers of `service-store` / `secret-box` not pinned (E1)
### SEC-8 (note) — `-webkit-text-security` text field; limit in characters vs bytes (E3)
### SEC-9 (note) — `sicurezza.md` out of date (E5)

## Round 2 (commits fb4d521, bb092cd, 5acabd8, 2e61373, 9bb4d84)

| Id | Outcome |
|---|---|
| SEC-1 | **Closed.** `email_service_save(p_actor, ...)` is EXECUTE for `service_role` only (migration revoke/grant block); `authenticated` keeps `activate` and `clear`, which write no box, no address and no test stamp. `tested_at` is now set only by the server after a real send. `saveFields` (sender name, reply-to without test) still hits `test_needed` in the database. |
| SEC-2 | **Closed.** `runServiceAction` starts with `weddingId` + `has_permission(write)` (`run.ts:342-343`) before any read or open of the box; user id comes from `auth.getUser()`, not from the form. |
| SEC-3 | **Mitigated, residual to document.** Notice to both partners (what and who, no values) after every credentials change, switch on/off and removal, sent through the service that was on before the change; Novità event written in the same transaction. The takeover is no longer silent, but the R26 window is not closed and an attacker who is quick can still read one recovery link. Needs residual R28 in `sicurezza.md` (SEC-9). The optional "refuse a new secret after a recent code change" was not done: accepted. |
| SEC-4 | **Closed.** `addressesChanged` (stored address or reply-to differs) requires the access code before the stored secret is opened or used (`run.ts:263-268`); the database refuses the change without `tested`. Sender name alone still changes with no code (cosmetic, note only). |
| SEC-5 | **Closed.** `email_service_test_take(p_actor)`: 5 in 10 min and 20 in 24 h per wedding, advisory lock per wedding, DB clock, service_role only, fails closed on error. Residual: 20 tests/day also lock the couple out of testing for a day if burnt by a stolen session; acceptable. |
| SEC-6 | **Closed for pages.** Layout, `/accesso`, `/auth/conferma` use `loadEmailState` and `p_with_secret = false` (the box is not even returned). Remaining opens: the Servizio email page, `serviceAction` (`before`, even for a user who is then refused: no send, no leak) and send paths. Optional: the Servizio email page could use the state too. |
| SEC-7 | **Closed.** `email-service-scope.test.ts` pins the four RPCs and the importers of both modules. |
| SEC-8 | **Partly.** Byte limit fixed (`secretFits`). The field is still `type="text"` + `-webkit-text-security` (`ServicePanel.tsx:183`); question on Firefox/Safari still open (note). |
| SEC-9 | Open, being written by the coordinator: six -> seven scopes, secrets table, ADR-0010 p_actor note, rotation of `RSVP_LINK_SECRET`, R28. |

### New in the fixes
- **`p_actor` and `request.jwt.claim.sub`.** Sound: only `service_role` can call it; the actor's wedding and `email_service/write` permission are re-checked inside; the setting is transaction-local and restored on both success paths, and every other path raises (rollback). It depends on Supabase `auth.uid()` reading `request.jwt.claim.sub` first (true today, covered by the pgTAP oracles); a future Supabase change that reads only `request.jwt.claims` would make `save` fail closed (42501), not open. Note for the ADR text.
- **Flag `r2y.email_service_retest`.** Now also used by `email_service_report` (set, update, reset, same function, transaction-local). No path leaves it on; PostgREST cannot call `set_config`. Effect is only "version does not move".
- **Notice through the previous service.** Recipients come from `wedding_partners.email` (not writable by `authenticated`; only `label, first_name, last_name` are), text escapes names, no address or secret. If the service was off before, the notice goes through the one just switched on: the Novità event is then the only independent signal (acceptable, nothing legitimate was running).
- **Message differences.** A user without permission gets the same `forbidden` whether non-member, family or planner; code, test limit and provider errors are shown only to a partner after the permission check. No per-address difference anywhere on public pages.
- **REV-3 (refused credentials -> off).** `stateFromRow` returns `off` with `access_refused`/`secret_unreadable`; only `ReportingSender` writes the failure (the test sender does not), keyed by id + version, so a stale sender after a credentials change cannot mark the new row; a re-test clears it. Attack cannot induce a 401/535 without changing credentials, which now needs the code. Residual question (not blocking): `secret_unreadable` is written when decryption fails, so a deployment with a different `RSVP_LINK_SECRET` pointed at the same database (a preview using the production database) would switch production email off. Confirm previews never share the production database.
- **REV-4 (recovery reads the service once).** `recoveryGate` reads before the body is parsed, so cost and timing do not depend on the address; its sender goes to `sendRecovery` in `after()`; no second read. Same answer for every address.

## Verdict round 2
**Approved from the security side**, with: SEC-9 documentation to land with the release (R28, scope seven, secrets table, `p_actor` note, rotation of `RSVP_LINK_SECRET`), and the two non-blocking questions above (text field masking in Firefox/Safari; preview deployments never share the production database).
