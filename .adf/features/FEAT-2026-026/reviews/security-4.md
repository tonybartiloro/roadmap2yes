# Security review 4 — FEAT-2026-026 release 4 (T25-T29), rounds 1 and 2

Verdict: **approved** (round 2, 2026-12-23) — 7 findings of 7 closed, no new one. Round 1: changes requested, 3 should, 4 nit.
Range f612677..f52af55. Security only: the general review is separate.
"Proved" = run by me, with fake data, in a throwaway copy of the local schema (dropped afterwards) or against a fake SMTP or HTTP server on this machine. "Read" = from the code only. No real email, no production, no suite run except `invite_emails.test.sql` in the copy (119 of 119).

| ID | Severity | Evidence | Finding | Response (author) | Closed |
|---|---|---|---|---|---|
| SEC4-1 | should | `20261225100000_invite_emails.sql:355-393, 268-270, 282` | the session that sends can declare its own email "failed": no limit, no duplicate check, false archive | fixed: the claim gives a one-time key, only its sha256 stays, in `private.invite_email_slots`; `invite_email_settle` needs it and the route never shows it. Test on the real route, failing before: `failed` forged while the email leaves is refused; two sessions too. **Left:** a session that calls the claim itself gets the key of that reservation, with which no email leaves: it can write a false "Inviata" or "Non partita" of its own, as with a chat send, or fill the limit of its own wedding for 24 hours. It cannot free the place of a real email or change its outcome | ✅ round 2 |
| SEC4-2 | should | `resend.ts:171-173, 184-185`; `service.ts:74-76, 102-108` | any 401 or 403, also one that is not Resend's, switches the emails off until the key is written again | fixed: only Resend's own names mark the service (401 `missing_api_key`, `validation_error`; 403 `restricted_api_key`, `suspended_api_key`, `invalid_permission`, `validation_error`; resend.com/docs/api-reference/errors, 2026-12-23). Any other 401 or 403 is `resend_blocked_…`: `send` can be tried again, `deliver` fails for that person, no stop and no mark | ✅ round 2 |
| SEC4-3 | should (docs) | `0013-…md`, points 12-13 and "Consequences"; `sicurezza.md:410-428` | two statements on the limit are not true, and the copies outside the app are only in the plan | | ✅ round 2 |
| SEC4-4 | nit | `invites_sent.sql:106-129`; `invite_emails.sql:268-270` | deleting and recreating a guest empties the 24-hour count; one address can get the whole limit | fixed: the 24 hours are counted in the same table (reservation, wedding, service, time: nothing of the person), which the deletion does not touch; slots go at the first claim after 24 hours, `failed` gives the place back. New `invite_email_usage(service, cap)` for `usedToday`, not switched here: outside my files. Limit per address: rejected, as optional; the total holds | ✅ round 2 |
| SEC4-5 | nit | `gif-check.ts:29-47` | a GIF bomb passes: 136,362 full-size pictures in 3 MB | fixed: 120 pictures at most (the app draws 84); none is larger than the card, so the pixels are capped too, at 120 × 360 × 450 | ✅ round 2 |
| SEC4-6 | nit | `smtp-outcome.ts:51-59` | a temporary Gmail block at login (534 5.7.14) may count as a refused password | fixed: for 534 5.7.14 Google says only "Please log in through your web browser and then try again" (support.google.com/a/answer/3726730): it does not say how long it lasts, nor that the password is wrong. Sending to all stops, nothing is marked. 535 and 534 5.7.9 mark as before | ✅ round 2 |
| SEC4-7 | nit | `package.json:17` | `gifenc` has had no release since 2022 | | ✅ round 2 |

## Findings

### SEC4-1 (should, T25) — the outcome can be written by the caller, not only by the route
`invite_email_settle` is open to `authenticated` and asks only that the caller is who reserved the email. The browser's session is that same user, and it can read the id of the reservation. While the route is sending (seconds, up to 40 with Gmail) a direct call can close the row as `failed`. The true outcome then comes too late and is refused.

Proved in the database, limit set to 1: five reservations in a row for the same person, all `claimed` with `used` 1, each closed as `failed` before the route's `sent`. Five rows remain, all "Non partita". The race against the real route is read, not run.

**Why it matters:** "failed" is the one state that frees the limit AND skips `already`, `busy` and `uncertain`. With a stolen session only the service's own limit is left, and the other partner reads "Non partita" for emails that arrived. The honest app never does this.
**Proposal:** `invite_email_claim` also returns a one-time key. Its hash is kept in a table in `private`, not in `sent_invites`, which `authenticated` reads. `invite_email_settle` requires the key; the route never passes it to the browser. The migration is not released yet, so it can be edited. If you prefer to accept the risk, write it as a residual (SEC4-3).

### SEC4-2 (should, T26) — a 403 that is not Resend's turns everything off
Since a5acee4 every 403 marks the service as refused, whatever the body. Proved through `loadEmailServiceWith` and a fake HTTP server: a 403 with an HTML page, a 403 `text/plain` with "error code: 1010", and a 401 with an HTML page all call the report, from `deliver` and from `send`.

**Why it matters:** a block by a firewall or proxy in front of the API says nothing about the key. The mark is permanent: reminders and the recovery of the access code stop too, until somebody tests or writes the key again. One bad answer during "Manda a tutti" is enough. Production uses Gmail today, so this waits for whoever switches to Resend.
**Proposal:** mark only when the body has a Resend error `name`. Without one: `deliver` answers `stop` with a code that does not mark, `send` a retryable error. Add the three cases to `deliver.test.ts`.

### SEC4-3 (should, docs, for T31) — what must be written down
- ADR-0013 point 13 says "chi chiama può solo abbassarlo". True for the number, not for the count (SEC4-1, SEC4-4).
- ADR-0013 calls the effect of a deletion on the count "poche email". True in honest use; repeated on purpose it has no end (SEC4-4).
- The email, with names, address and personal link, stays in Gmail's sent mail or 30 days in Resend's archive. Only `plan.md:19` says so. `sicurezza.md` and the guide need it next to "Elimina definitivamente": the couple can delete the copy in their own mailbox by hand.
- `sicurezza.md` has nothing yet on the route, the reservation or the accepted residual "the image is not checked".

### SEC4-4 (nit) — delete, recreate, send again
Proved, limit set to 1: add a guest, reserve, close as sent, delete for good, five times. Every reservation passes with `used` 1 and no copy is left. Also proved: four people with the same address, one link each, get four emails.
**Judgement on the accepted residual:** it can stay. Sending an own text to any address needs only a new guest, so a stolen session can do that within the limit anyway; the excess ends at the service's own limit (about 500 a day with Gmail). The real cost is a mailbox blocked for a day, recovery of the code included.
**Proposal:** if SEC4-1 gets its private table, count there: reservation id, wedding, service and time, no personal data, not touched by the deletion, removed after 24 hours. That closes both. `usedToday` (`email-actions.ts`) must then read the same count. A limit per address is optional.

### SEC4-5 (nit, T28) — number of pictures
`isInviteGif` limits size and dimensions, not how many pictures there are. A 2,999,984-byte file with 136,362 pictures of 360×450 and no delay is accepted (proved). It would keep a guest's mail app busy. Only a partner's session can send it.
**Proposal:** the app draws 84 (`GIF_FRAMES`); refuse above 200.

### SEC4-6 (nit, T26) — Gmail, 534
Every 534 or 535 at login marks the password as refused, as in release 1. From memory, Google also uses 534 5.7.14 for "sign in through the browser", which a run of 300 logins makes more likely; I did not check its page.
**Proposal:** check the list already cited in `smtp-outcome.ts`; if confirmed, `stop` without the mark for 5.7.14.

### SEC4-7 (nit) — `gifenc`
MIT, pinned at 1.0.3, no dependencies, no install scripts, no network calls or `eval` in the build; the hash in the lock file is the registry's. It runs in the browser, on our own pixels. The plan already accepts it: add it to the technical debt beside `mp4-muxer`. It is the only change in the lock file. `npm audit --omit=dev`: 0.

## Attacks that failed
- **Another wedding** (proved). Reserve gives `link_not_found`; settling a real id and an invented one give the same answer; both tables read as empty.
- **Privileges** (catalog read in the copy). The two new RPCs: `authenticated` only. Helpers and `rsvp_invitation_json`: nobody. `search_path` fixed on all nine functions. Direct update and delete on `sent_invites`: permission denied (proved).
- **Reading an address.** The reservation returns it only with `guests/write`; the route's answers never carry it; the preview goes through the user's own RLS.
- **Address outside the list, or a text in the request** (read). The route takes only ids, a hash and the GIF; address and texts come from the database.
- **Races and change of service** (read). One advisory lock per wedding, count taken after it; the service is not looked at for duplicates. The limit is per service by design.
- **Headers** (proved with nodemailer and a fake SMTP server). Names with quotes, CR/LF, "Bcc:", a second address and direction marks: one `RCPT TO`, no added header, sender address unchanged. `Reply-To` comes only from the saved service.
- **HTML** (proved). Script, svg and img tags in names, phrase, text and place come out escaped; the only image is `cid:invito`. The button accepts only http(s) and its link is built by the server.
- **Attachment type** (read). Name and type are fixed by the server; comments, loops and bytes after the end are refused.
- **Route** (read). Origin → session → permission → service → size → fields → GIF → composition → time left → reservation. No body is read without session and permission. A slow upload reserves nothing. After the reservation every path settles, and a dead function leaves "uncertain".
- **Preview** (read). `sandbox=""`, inherited CSP, image as `data:`, no remote address, state only in memory, answers `no-store`.
- **Secrets and logs** (read). The only new log line carries a code; provider texts are never kept, only codes that match a pattern.
- **Deletion while an email leaves** (proved, one of two people). The outcome is written, no name or address of that person is left in the copies, none in the audit. Last person: pgTAP.
- **Uncertain sent again** (read). Only an SMTP refusal or an error before the message counts as "not left"; Resend's second attempt has the same key and the same bytes.

## Rules covered (security side)
BR8 ✅ · BR11 ✅ · BR12 ✅ · BR16 ✅ · BR17 ✅ (after round 2)

## Not verified
- The forged outcome against the running route, and a half-open upload on Vercel.
- What Gmail and Resend really answer, and how mail apps handle the GIF of SEC4-5.
- Production: privileges are deduced from the explicit revokes.
- The integration and acceptance suites were read in part, not run.

## Questions for the developer
None.

## Round 2 (092d187, f2897b1, 0ce29b7, 96ea297, a1c2d3a)
"Proved" as above, in a new throwaway copy, dropped afterwards. `invite_emails.test.sql` in the copy: 140 of 140.

- **SEC4-1 closed** (proved). Round 1's attack, limit 1, five turns: the forged `failed` is refused every time, the true `sent` is written, turns 2-5 get `limit`. Refused too: invented key, empty, null, the id as key, a used key, the key of another reservation, the right key from the other partner or from another wedding. After those attempts the owner still closes it. Two sessions with the same key at once: one writes, the other gets `settled: false`.
- **The key** is two random UUIDs (244 bits), so guessing is out. Only its sha256 is stored, where no role can read. In the route it goes only from the claim to `settle` (read; a unit test checks answer and headers). The local database does not log statements or parameters.
- **SEC4-4 closed** (proved). Limit 3 with 2 used: one send passes, then delete and recreate gives `limit` three times.
- **`private.invite_email_slots`** (proved). Reservation, wedding, service, time, hash: nothing about a person. No grants to `anon`, `authenticated`, `service_role`. Rows over 24 hours stop counting at once and go at the next claim; with no other claim the last ones stay, harmless. Deleting every guest leaves them. A wedding with slots cannot be deleted, as with the other tables; the app has no such function.
- **SEC4-2 closed** (read, with its tests). The names match Resend's error page, read today. A foreign 401 or 403 fails for that person and marks nothing. "Manda a tutti" then goes on, one request per person: fine, nothing left and every place is given back.
- **SEC4-3, SEC4-7 closed** (read): ADR-0002, 0010, 0013, `sicurezza.md` and the guide say all of it, `gifenc` included.
- **SEC4-5 closed** (read): 120 pictures at most, with its test.
- **SEC4-6 closed.** Google's page confirms the text of 534 5.7.14. Nothing insists on its own: "Manda a tutti" stops at the first one, no sender tries the login again, and nothing outside the senders acts on `retryable`. What is left is one login per action: a tap, a recovery request (limited), the few emails of the daily job. That is no more than normal use. Home does not warn, and the documents say so.
- **0ce29b7** adds no exposure: the mark of what was on screen protects from a mistake, not from an attacker, and the code says so. An address that changes during the reservation closes it as `failed`, and nothing leaves.

**What a member can still do: acceptable.** A false "Inviata" or a limit filled for 24 hours needs `guests/write`, stays in their own wedding, and sends nothing. The first is already possible with a chat send. The second stops only the emails to guests: reminders and recovery have their own limits. It is written in ADR-0013 and `sicurezza.md`.

**Not verified:** the route tests on the forged outcome were read, not run by me; real answers of Gmail and Resend; production. The interface changes of 92f2c88 belong to the general review.
