# QA 5 - FEAT-2026-026, release 4 (invitations by email), task T30

Code under test: `26848ed` (the last commit that touches `src`). Production build, `E2E_CLOCK=1`, ports 3322-3327. No production code or migration changed.

**Outcome: 0 blocking, 3 should, 3 nit. The emails do what the brief says; nobody ever got two without a yes. One full e2e run is NOT green: two older tests fail now and then because of QA5-1 and QA5-2, and will until those are corrected.**

## Findings

| ID | Severity | Evidence | Finding | Proposal |
|---|---|---|---|---|
| QA5-1 | should (T19/T24, since release 3) | `src/features/rsvp/ShareActions.tsx:93` (`copy`), `share`, WhatsApp `onClick`; lock in `use-invite-send.ts` `undo()`: `showLast` hides "Condiviso", then waits for one more read before `stop()`. Test "QA5-1" in `inviti.chat.mobile`; most likely also the failure of `rsvp.invitati.spec.ts:129`, met twice with no delay added | "Link di ...": right after "Annulla" the line goes away, Copia link, Condividi and WhatsApp look ready, and a tap does nothing and says nothing until the server has answered once more. On a slow line that is seconds | Give `ShareActions` the `busy` of the send and turn the three off ("Un attimo…"), or free the lock before the read |
| QA5-2 | should (T19, T22, since release 3) | `SendInviteSheet.tsx:288` and `QueueSlot.tsx:204`: `copyCounts` is false while `busy`, so the button stays on and only copies. Test "QA5-2"; most likely the unexplained failure of `inviti.chat.mobile.spec.ts:236` in the log, met twice here | "Copia messaggio" in the same moment copies the message WITH the link and says "Copiato.", but writes no send: the row stays "Da condividere" and the guest who gets that message opens today's page, not the invitation | `disabled` while `busy`, whatever `copyCounts` says |
| QA5-3 | should (T29, from 26848ed) | `EmailAllDialog.tsx`, `toSee`: the new email is "seen" only when its preview is `ready`; a text that lacks a datum is `blocked`. Test "QA5-3" in `inviti.email.mobile` | After "Interrompi" the partner puts `{ora}` in the party's text and there is no hour: "Riprendi" is off for everybody, the wedding's people too, with "Puoi andare avanti quando l'email qui sopra è pronta", which never happens. Way out nobody is told: untick the party's people. It undoes part of REV4-2 | Count a blocked preview as seen (the run already leaves that event out and says why) |
| QA5-4 | nit (T29) | screenshot of "Riprova chi non è partito" with changed words | The title still says "Fatto. Ho finito." above "non ho ancora riprovato" | Another title while something waits |
| QA5-5 | nit (T28) | `PREVIEW_SANDBOX`, `previewDocument` | In the preview, "Apri l'invito" does nothing and says nothing. Wanted (it is the guest's link), but a couple may think the button is broken | One line under the preview: "Qui il pulsante è solo da vedere" |
| QA5-6 | nit (test, T-other-costs) | `src/features/other-costs/components.test.tsx:918` | The unit test that failed once ("adds at once with its own action...") reads the text and the focus with no wait, right after a click whose effects come after an awaited action. By reading; not reproduced | `await waitFor(...)` around the two assertions |

QA5-1, 2 and 3 had a test marked `test.fail`; the marks were taken away with the correction.

### Response (author)

| ID | Response |
|---|---|
| QA5-1 | Fixed. While a send or its undo is open the three are off, with "Un attimo…" under them (also in the queue without names). Not a tap kept for later: sharing and copying need the tap itself, and a phone may refuse them once it is over |
| QA5-2 | Fixed. "Copia messaggio" waits while a send or its undo is open, in the sheet and in the queue; also while the share is open, because it may still be cancelled. A share that never answers, with the page never hidden, is let go after 45 seconds as uncertain: the mark stays, with "Annulla". "Copiato." goes away with "Annulla" |
| QA5-3 | Fixed. New words that lack a datum count as seen: "Riprendi" sends the other event and the summary gives the full reason. If the datum arrives meanwhile, that email is shown first. A preview that fails for another reason still holds, and now says the way out |
| QA5-4 | Fixed. "Non ho ancora riprovato", "Prima c'è un'email da guardare." |
| QA5-5 | Fixed. Under the preview: "Qui il pulsante dell'email è solo da vedere: funziona nell'email che arriva." |
| QA5-6 | Fixed. `waitFor` around the two assertions |

Same family, found by reading and fixed: a new share while the one before has not answered (it was silent, now it says so); "Riprova" of a link or an invitation that could not be read; "Annulla" in the queue; "Crea nuovo link" and "Revoca"; the boxes of "Manda a tutti" while it starts (who was unticked then would still have got the email); "Apri la scheda di…" while an email leaves.

## Runs, on the final build

| Suite | Result |
|---|---|
| pgTAP, after `db:reset` | 6050 passed (53 files) |
| Unit | 4774 passed, 4 skipped |
| Integration and acceptance | 2391 passed, 2 skipped |
| e2e, all 7 normal projects | 828 passed, **2 failed**, 36 skipped, 7.5 min |
| e2e `mobile` + `desktop`, software rendering, 2 workers | 753 passed, 0 failed, 36 skipped, 23.6 min |
| `old-schema-3` x3 / `old-schema-2` / `old-schema` | 12 / 4 / 4 passed |

The passed include the 3 tests of the defects, which are expected to fail. The 2 failed: `inviti.chat.mobile.spec.ts:261` (QA5-2) and `rsvp.invitati.spec.ts:129` (QA5-1), both a tap right after "Annulla". Alone they pass 16 times out of 16: they fail only when the server's last answer is slower than the test. The cause is shown by the two QA5 tests, which hold that answer; in the failed runs themselves it was not traced. Not hidden with a wait.

Time of the new specs as slow as CI (no graphics card, page 4 times slower, background cores, 2 workers): `inviti.email.mobile` 308 test-seconds, `inviti.gif.desktop` 40; both together 3.1 min.

What these runs do not say: the GIF test draws 13 pictures out of 89, because all of them took 3.7 min for one GIF without a graphics card, near the 5 minutes after which the app gives up. With every picture only Ceralacca was run (passed, before the cut, for two people); the weight of the other styles rests on T27. The code of release 3 on the new schema is proved with its readers copied in a test and its RPCs, not by starting that version of the app. `test.fail` tests stay green if they fail for another reason.

## Tests added or changed

- `e2e/inviti.email.mobile.spec.ts` (21), `e2e/support/email.ts`: single send, addresses, "Manda a tutti" with everything that can happen half way, who and what is missing, marks, archive, layout. The animation is made by the real code without pixels; its colour comes from the names it was drawn from, so a GIF that went to the wrong person would show.
- `e2e/inviti.gif.desktop.spec.ts`: the real animation read back from the mailbox.
- `e2e/email-app.spec.ts` (+6): Gmail and Resend through the stand-in, which now gives 17 odd answers on request (`/_behave`) and keeps key and digest of each attempt.
- `e2e/email-off.spec.ts` (+1); `e2e/inviti.old-schema-3.spec.ts` (4) with its project in `playwright.config.ts`.
- `supabase/tests/qa_invite_emails.test.sql` (24): deletion for good while an email leaves, then every table of every schema searched; the 24-hour count stays.
- `tests/acceptance/invite-emails.release3.test.ts` (3): the readers, the send and the undo of release 3 next to emails.
- `inviti.chat.mobile` (+2, the defects), `inviti.couple.mobile:138` brought up to date, `support/{chat,hydration,reader}`.

## AC coverage

| AC / BR | Proof |
|---|---|
| AC3 | texts editable with the emails off, read by a read-only member; missing hour told |
| AC13 | numbers, reasons, boxes, people taken off, exact preview, nobody to send to, emails off, settings not readable |
| AC14, AC5, AC17 | what arrived = what was on screen (subject, HTML, GIF bytes, sender, one recipient), each with their card and link, mixed and divided groups, shared address |
| AC15 | stop, reload, partner's phone, two at once, limit, new words, hidden page, answers lost. QA5-3 open |
| AC16 | order of the marks, reasons, uncertain after two minutes, again only after the yes |
| AC18, BR12, BR18 | "Com'era" of an email, read-only, deletion |
| BR4, BR5, BR8, BR11, BR16, BR17 | no date, no names, no hour; limit before, half way and a day later; "Aggiornato"; link open or not after each outcome; both services |
| Existing emails | recovery, partner invitation, reminders: their integration and e2e suites, unchanged and green |

## CI lines proposed (`e2e-full`, step "New code on the old schema", before the other two)

```yaml
          npx supabase db reset --version 20261224100000
          npx playwright test --project=old-schema-3 --reporter=list --output=test-results-old-schema-3
```

Add `test-results-old-schema-3/` to the uploaded paths. No other list of projects changes.

## Only a real mailbox or phone can prove

How Gmail and Apple Mail show the message (animation once, images off, dark mode, button); spam; the real answers of Google and Resend; a request of 3 MB from Vercel; time and weight of the animation on an old phone; a run with the screen locked; two real phones together.
