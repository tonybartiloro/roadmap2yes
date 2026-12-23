# Security review 2 — FEAT-2026-026 release 2 (T1-T12), round 1

Verdict: **changes requested** — 0 blocking, 3 should, 4 notes.
Range 2286268..HEAD (a8e2520); the uncommitted edits in `invites/couple/**` are not covered. By reading only: no database, no test run. The one thing executed is a timing of a copy of `balanced()` (SEC2-6).

## Findings

### SEC2-1 (should, T1) — "Svuota" leaves an invitation with nobody in it, with its link and gifts
`20261223100000_rsvp_splits.sql:325-328`; caller `src/features/guests/data.ts:918-921` (one `DELETE` for the whole trash).
1. Luca and Leo are the only people of an invitation that has reserved a gift. Both go to the trash, then "Svuota".
2. The trigger runs per row, but the cascade on `rsvp_split_people` runs at the end of the statement. When the last person is handled, the other's row is still there, so "nobody left" is false.
3. The people are gone; the invitation stays live with its link and reservations (with an origin, step 1 may even have just handed them to it).

Effect: the gift is taken for every guest, held by nobody, and the couple sees a choice without a name. It breaks ADR-0011 §7 and BR18. No name survives and the link covers nobody. The pgTAP deletes one person per statement, so it cannot see this.
**Proposal:** in step 2 count only people that still exist, as step 1 does: `not exists (select 1 from rsvp_split_people sp join guests g on g.id = sp.guest_id where sp.split_id = s.id and g.id <> old.id)`. Add pgTAP cases deleting two people in ONE statement, with and without origin.

### SEC2-2 (should, T4 and T5; T15 docs) — a personal link ends up showing somebody else, and the confirmation says it stops
`rsvp_splits.sql:174-188`; `division.ts:87-101` (`proposedSplits`); `SplitGroupSheet.tsx:194-198`.
1. Sofia got her personal link and reserved a gift with it. Leo joins her: the invitation uses Sofia's link.
2. The couple moves Sofia to another invitation of the group.
3. Sofia opens the link she was sent: she sees **Leo's** name, answer, diet and note, can answer for him, and her gift counts as his (pgTAP lines 187-194 assert the coverage).

The rule is approved (P2, BR15), so this is not blocking. The screen is wrong, though: `proposedSplits` drops the origin of an existing invitation, while the database keeps it. Moving Sofia into another saved invitation says "1 link già mandato smette di funzionare", which is false: it still opens, on Leo. Moving her to a card of her own asks nothing. The diet note is health data, and couples divide a group precisely when people should be apart. Anyone moved out of an invitation keeps its link in the same way.
**Proposal:** in `proposedSplits` take the stored `originGuestId` for an item with an id, as the database does. QA is writing the matching case (`tests/integration/rsvp.division.test.ts:144`, uncommitted): by reading, it fails until this is fixed. Add the step where the origin person is moved out. When a person leaves an invitation already sent, say: "Chi ha già il link di questo invito continua ad aprirlo: per chiuderlo usa Nuovo link." Record the residual in `sicurezza.md` and the guide.

### SEC2-3 (should, T9) — after the layer breaks, "Rivedi l'invito" locks the guest out of the answers
`InviteStage.tsx:114-127, 143-153`; `state.ts` (`review`).
1. The layer throws; the boundary closes it and the page is usable (tested).
2. "Rivedi l'invito" is still there. A tap sets `shown: true`.
3. The boundary never resets `broken` and renders nothing, but the page becomes `inert` with `overflow: hidden`. "Salta" and Esc live inside the missing layer: only a reload helps, and unsaved answers are lost.

**Proposal:** remember the failure in `InviteStage`: when broken, give `null` to `Review` and never set `inert`. Test: broken layer, tap "Rivedi", page not inert.

### SEC2-4 (note, T11b) — a mark whose answer is lost stays, and the sheet is silent
`LinkSheet.tsx`, `QueueSheet.tsx` (`begin`). The mark is written, its answer is lost, the partner cancels: `early` is `null`, so nothing is undone or said. An older link now opens an invitation nobody sent. After the retry in `done`, "Annulla" removes only the second mark. BR16 lets an uncertain mark stay, and guests see only their own data.
**Proposal:** in that case show `NOT_RESTORED` and refresh; after an undo, say so if the RPC's `invite_at` is still set (`unmarkShared` drops it today).

### SEC2-5 (note, T2) — `invite_marks` has no limit and is copied whole into the audit
`20261223200000_invite_settings.sql:44, 416`. Each audit row holds the array twice, so space grows with the square of the sends: about 35 MB uncompressed for 1,000 calls on one link, 300 MB for 3,000, in an append-only table. It takes a session with `guests/write`.
**Proposal:** `audit_row('token_hash', 'invite_marks')` (`invite_at` stays) and keep the latest 50 marks.

### SEC2-6 (note, T6 and T9) — line balancing is heavy on very long phrases, on the server too
`scene/text.ts:65-79`; `InviteCard.tsx:118, 172`. A 90-character phrase can hold `{nomi}` 15 times: with 20 people (300 words) one call took about 200 ms on this Mac. The server runs it twice per page view, only for the seal's initials. Only the couple can cause it; normal phrases take 0-1 ms.
**Proposal:** compute `mark` on its own for the card; greedy wrap above about 40 words.

### SEC2-7 (note, T15) — documents to align before Gate C
`sicurezza.md`: third target and `rsvp_targets` as the one rule, the `invitation` key, the mark, privileges of the new tables, the residual of SEC2-2. ADR-0011 is a draft and lacks the mark.

## Attacks that failed
- **Another recipient's data.** Each live person has one target. Old group, removed, rotated and revoked links get the neutral answer; page, answers and gifts all go through `rsvp_resolve`; `rsvp_submit` ignores ids outside the current cover.
- **Foreign ids.** Split, person and origin are checked against wedding and group, with composite foreign keys behind.
- **Races.** Division compares the group version under lock; order uses an advisory lock; gifts and links on a person being deleted fail on the foreign key.
- **Cover rule.** Spouses excluded; no group, deleted group or stale row = own link; trash hides the person only. Party-only people get no wedding part, and the reverse.
- **Mark.** New, rotated and existing links are unmarked; no couple name = `null`.
- **Privileges.** New functions are revoked from every role, `service_role` included, then granted by name. `SECURITY DEFINER` functions fix `search_path`. The handover flag is ignored for app roles.
- **Injection.** Names, place and phrases reach only React text and canvas; the two `dangerouslySetInnerHTML` are constants; the WhatsApp text is encoded; control and bidi characters are refused in phrases.
- **`?invito`.** Arrays and odd values have no effect; it only picks the first card.
- **Test hooks.** Need `E2E_CLOCK=1` and no `VERCEL`, decided by the server.
- **Logs and names.** No `console` in the public code; text audit excludes `value`; `removed_people` holds ids only.
- **Guest's phone.** One stage at a time, stale loads dropped, WebGL released, quality governor.
- **Dependencies.** `three` 0.180.0 pinned, no dependencies of its own; types are dev only; CSP unchanged. `npm audit` not run.

## AC coverage (security side)
AC5 ✅ · AC6 ❌ (SEC2-3) · AC8 ✅ · AC17 ❌ (SEC2-1, SEC2-2) · AC19 ✅ (SEC2-4 is a note)

## Question for the developer
When the person whose link an invitation uses moves to another invitation of the group, should the link stay with the others (approved today) or follow that person (the others need a new link, and nobody sees somebody else's answers)?

# Round 2 — 340f1af..HEAD (68ded02), 2026-12-23

Verdict: **changes requested** — 0 blocking, 2 should (SEC2-8, SEC2-9), 1 doc note. By reading, plus one run of `modeChangeDetail` on three cases (SEC2-8). No database and no test suite run by me.

| Id | Outcome |
|---|---|
| SEC2-1 | **Closed.** Step 2 of the trigger counts only people still in `guests` and in the group; pgTAP covers one `DELETE` for all and both orders, with and without origin. |
| SEC2-2 | **Closed in the database.** The origin counts only while that person is in the invitation. Moved out: `origin_guest_id` is null, their link opens only them or nobody, the invitation needs a new unmarked link. The confirmation is still wrong in one case: SEC2-8. |
| SEC2-3 | **Closed.** `inert` follows the layer really mounted; first failure gives the still card, second removes the button. Covered by `failures.test.tsx`. |
| SEC2-4 | **Closed.** A lost answer is `lost`, not refused: the sheet says so, offers Riprova, refreshes. Accepted under BR16: after a lost mark and a successful retry, "Annulla" removes the second only. |
| SEC2-5 | **Closed.** 10 marks at most (check), list out of the audit. |
| SEC2-6 | **Closed.** `coupleMark` on its own, one pass above 40 words. |
| SEC2-7 | **Closed**, but `sicurezza.md` still lists SEC2-6 as an accepted residual (it is fixed) and says the confirmation counts only links that really stop (false until SEC2-8). Owner T15. |

## New findings

### SEC2-8 (should, T4) — the confirmation says a personal link stops when it still opens
`division.ts`, end of `modeChangeDetail` (`if (link.guestId !== null) stop += 1`).
1. Sofia and Leo are in an invitation that uses Sofia's link, already sent. The couple moves **Leo** out; Sofia stays.
2. The screen says "1 link già mandato smette di funzionare" (run: `stop: 1, changed: 0`). In the database the link goes on and opens Sofia.
3. If Leo had that link he still sees Sofia's answers and diet note, while the couple believes it is dead and does not use "Nuovo link".

The same count appears when Sofia moves to her own card: her link still opens her. The integration tests do not have either step.
**Proposal:** count as `stop` only a link that opens nobody afterwards; every link that opens fewer people is `changed`, whatever its target. Correct the unit test "Sofia leaves alone" (`stop: 1`) and add both steps to `rsvp.division.test.ts`, against `rsvp_cover`.

### SEC2-9 (should: decide or document; T1, T15) — the trash is an exception to "a personal link follows its person"
`rsvp_splits.sql`, `rsvp_targets` (the origin counts "in the trash too") and step 1 of `guests_rsvp_delete`.
1. Sofia has her personal link; Leo joins her. The couple then removes Sofia from the guests.
2. Her link still opens, now on **Leo** only: name, answer, diet note, and she can answer for him. After "Elimina definitivamente" the link passes to the invitation, with its mark, and goes on.

This is the leak of SEC2-2 through another door. ADR-0011 §4 and §7 choose it, so that Leo's link does not die, but the guide says a personal link "non mostra mai più le persone che ha lasciato", and it does not mention removal.
**Proposal:** either count the origin only while live and, on permanent deletion, pass on the gifts but not the link (restoring from the trash gives everything back, since it is computed); or keep the rule and say in the guide and in `sicurezza.md` that removing a person does not close the link, "Nuovo link" does.

## What the change opened: checked
- **Order inside `rsvp_set_split`.** Origins are validated before any write; origins that left are cleared after the kept invitations are filled and before new ones are created, so the unique index on the origin cannot clash. People in the trash or in another group keep their place.
- **Two partners.** Still the group version under lock. A gift tapped during a save lands on the person of the link, never on a third recipient.
- **Gifts.** They move only from the origin to the invitation just left. A gift Sofia reserved before Leo joined also stays with Leo: it follows the coordinator's rule and is in the guide.
- **Mark.** The replacement link starts unmarked; the person's own link keeps its mark and shows only them.
- **Old code, new schema.** It cannot create a link for a person inside an invitation, nor move an origin; changing mode touches no division.
- **Privileges.** `gift_choices_to_split` and the new `rsvp_origin_free` are revoked from every role.
