# Security review 3 — FEAT-2026-026 release 3 (T16-T23), round 1

Verdict: **changes requested** — 0 blocking, 2 should, 5 nit.
Range 3a986bb..c6b514a. Security only: the general review is separate.
"Proved" = run by me in a throwaway copy of the local schema, with fake data, dropped afterwards. The e2e database was only read. No test suite run.

| ID | Severity | Evidence | Finding | Response (author) | Closed |
|---|---|---|---|---|---|
| SEC3-1 | should | `20261224100000_invites_sent.sql:345-358` | a text edited by hand brings back the name of a person just deleted for good | fixed in e1f8010: read after the lock on the people; edited text null if one of them is gone. pgTAP, plus two real sessions on a throwaway copy (before 1 name kept, after 0) | |
| SEC3-2 | should (docs) | `0013-…md:43,45`; `sicurezza.md:422`; `inviti.md:108-110` | the stated residuals are incomplete, and one sentence is not true | fixed in e1f8010: ADR-0013, `sicurezza.md` and the guide. The optional check on names is not done: accepted, as the finding allows | |
| SEC3-3 | nit | `invites_sent.sql:351` | the phrase can carry a guest's address into the archive | fixed in e1f8010 when sending (`invalid_message`, `has_link`), encoded slash included, for message and phrase. Saving in `invite_text_clean` is unchanged: it belongs to release 2, so such a phrase can be saved but not sent | |
| SEC3-4 | nit | `invites_sent.sql:322, 335, 356-358` | the cap can be passed by racing, and does not bound the space | fixed in e1f8010: advisory lock per wedding (two sessions at 4999: before 5001, after 5000) and 100 people per copy, as many as `create_guest_family` takes in one call | |
| SEC3-5 | nit | `invites_sent.sql:349-350`; `sent-data.ts:80-86, 105, 120` | one forged copy makes the archive unreadable | fixed in e1f8010: date `YYYY-MM-DD` from 2000 to 2100, time `HH:MM`, partners never null or blank; else `invalid_drawn` | |
| SEC3-6 | nit | `use-invite-send.ts` (`open`, `showLast`) | after "Annulla" the link can still open the invitation, and nobody says so | Fixed c2a6a72: after an undo with the link still open and no send in force, both sheets say "Il link apre ancora l'invito: per chiuderlo usa Nuovo link."; unit and integration tests. Queue fixed 5b311ae: said after Annulla and after a late cancellation; one test, on Annulla | |
| SEC3-7 | nit | `package.json:18` | `mp4-muxer` is deprecated by its author | | |

## Findings

### SEC3-1 (should, T16) — the name comes back through the edited text
1. One partner opens "Manda l'invito" for Marta and Luca and edits the text: "Cari Marta e Luca, vi aspettiamo".
2. The other partner deletes Luca for good. The trigger runs now, when this copy does not exist yet.
3. The first partner sends. Marta is still behind the link, so the send is accepted. Luca's row is written empty, as intended, but `message_text` is stored whole.

Proved, both with the deletion already done and with a deletion in progress while the send waits on the lock: 0 rows with the name in `sent_invite_people`, 1 copy with it in `message_text`. It stays until another person of that copy is deleted. The guide promises that this text disappears (BR12), and the pgTAP for this case uses only the template.
**Proposal:** if any drawn person is no longer in `guests` when the copy is written, store `message_text` as null: the state "both null" already exists and the screen has its words for it. Add the pgTAP case with an edited text.

### SEC3-2 (should, docs) — what the archive can keep, said completely
- **Missing residual.** An edited text can name someone who is not in that invitation ("Cara Marta, vieni con Paolo"). Deleting Paolo leaves it there (proved). ADR-0013 and the guide mention only the saved phrase and the saved chat message.
- **Not true.** ADR-0013 and `sicurezza.md` say the server checks "forma e persone". It checks that at least ONE drawn person is behind the link. A direct call can add any other guest of the same wedding, with any first name (proved), and that guest's "Da rimandare" then compares against it. It needs `guests/write` and never crosses weddings, so accepting it is fine, but the text must say it.

**Proposal:** correct both sentences and add the edited text to the guide's warning. Optional, in code: ignore the name sent by the browser when the person is not in the link's current or previous people.

### SEC3-3 (nit, T16) — the address check covers the message only
`invite_message_clean` refuses `/rsvp/…`; phrase, place, couple and names are not checked. The phrase is reachable from the app: 90 characters are enough for an address, and neither `invite_text_save` nor the sheet looks for one. A guest's private address pasted there would also be drawn for every other guest. An address with an encoded slash passes the message check too (both proved).
**Proposal:** apply the same check to the phrase, in `invite_text_clean` for new saves and in `invite_mark_sent`.

### SEC3-4 (nit, T16) — cap of 5000
- **Race.** The count is taken under the lock of the link, not of the wedding. Two sends on two links at 4999 gave 5001 (proved); the next was refused. The excess is at most the sends in progress at that moment.
- **Space.** Unknown ids become empty rows. One forged call with 1 real person and 999 invented ids writes 1000 rows, about 260 KB (measured), so 5000 of them would be about 1.3 GB, over the free plan. It needs a partner's session, which can already add guests without a limit.

**Proposal:** cap the drawn people well below 1000, for example 100. An advisory lock per wedding is optional.

### SEC3-5 (nit, T16, T20) — a copy the app cannot read back
The database accepts `date: "infinity"` and a null inside `couple` (proved). The server action refuses the first and the second, but a direct call does not pass from there. The reader then rejects the WHOLE answer: no "Inviti mandati" for that person, and no "Da rimandare" for anybody. Only a partner can cause it, to their own wedding.
**Proposal:** refuse non-finite dates and null partners in `invite_mark_sent`, or have the reader drop only the bad copy.

### SEC3-6 (nit, T19) — an opening left behind
"Scarica il video" opens the link. If the page is closed before "L'ho mandato", that mark stays (BR16, accepted). A later send and its "Annulla" remove only their own mark: the database answers with `invite_at` still set (proved) and the sheet shows nothing. The couple believes the link is closed; only "Nuovo link" closes it. The guest sees only their own data. Same family as SEC2-4.
**Proposal:** after an undo with `opens` true and no send left, say "Il link apre ancora l'invito: per chiuderlo usa Nuovo link."

### SEC3-7 (nit) — dependency without a future
`mp4-muxer` 5.2.2 is marked as superseded by Mediabunny, so fixes will not come. It only writes a file from our own frames and reads no foreign input, so the exposure is low. **Proposal:** record it in the technical debt.

## Attacks that failed
- **Another wedding** (proved). Prepare and send give `link_not_found`; undo of a real copy and of an invented id give the same answer; list and latest are empty. A guest of another wedding put in one's own card is stored as nobody.
- **Privileges** (catalog read in the copy). Five functions, `authenticated` only; four helpers, nobody; every one has a fixed `search_path`. The tables give `authenticated` SELECT under RLS and nothing to `anon` and `service_role`, by explicit revoke. The wedding always comes from the session. Read-only users get `forbidden` on the three writing functions (pgTAP, read).
- **Guest with only the link.** The public functions do not touch the two tables; no route or action of this release is public.
- **Revoked link** (proved). A send is refused; an undo leaves it revoked and the page stays closed.
- **`p_opened`** (proved). The mark of another copy is not absorbed. A partner's bare opening can be, with a forged value: same wedding, same rights.
- **`p_now`.** A forged value can only mark a link after the deadline; the page uses the server's clock.
- **Undo.** "Nuovo link" creates another row, so an old undo cannot reach the new link. Undoing the other partner's send is by design (ADR-0013 §5). A second undo writes nothing.
- **Deletion.** A deletion during a send waits, then empties the new copy (proved). "Svuota" in one statement and the deletion of a group are in pgTAP. No function deletes a whole wedding, here or in earlier releases: deleting its guests removes every copy, and a wedding row with copies cannot be deleted, as for the other tables.
- **Leaks.** Errors carry codes; the only new `console` line has a code; audit rows of the link hold no names (proved). File always `invito.mp4`, no metadata of ours. The archive shows `[link]`.
- **Browser.** Clipboard and share get the same text with that recipient's link; the video cache is keyed by the whole card, and the link is only in the text. The object URL is released after 60 seconds. No `fetch`, storage or beacon in the new code. CSP and proxy unchanged.

## Dependencies
- **`mp4-muxer` 5.2.2**: MIT, pinned, no install scripts, no network calls or `eval` in the build; the lock file's hash is the registry's. It brings two type-only packages (`@types/dom-webcodecs`, `@types/wicg-file-system-access`, MIT), which put no code in the app. `npm audit signatures`: all 656 packages verified.
- **`npm audit`**: `cross-spawn` 7.0.6 (critical, Windows only) comes from `eslint`; `minimatch` 11.0.9 (low) from `typescript-eslint`. Neither comes from this change: `main` has the same versions. Neither reaches production: `npm audit --omit=dev` finds 0. Update them in a separate change.

## AC coverage (security side)
BR11 ✅ · BR12 ❌ (SEC3-1, SEC3-2) · BR15 ✅ · BR16 ✅ (SEC3-6 is a nit)

## Not verified
- Real phones: the share sheet, the clipboard on iOS, what a chat app does with the file.
- Production: privileges there are deduced from the explicit revokes, not read.
- The pgTAP and acceptance suites were read, not run by me.

## Questions for the developer
None.
