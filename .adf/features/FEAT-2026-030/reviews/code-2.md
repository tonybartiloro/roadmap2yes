# FEAT-2026-030 — code review, round 2 (client side)

Verdict: **changes requested** (REV-5). 1 blocking, 1 should-fix, 4 notes.
Scope: 12d3a26, f7ac024, `50c16f4..d06f517 -- src` (T2, T5, T6, T7). Uncommitted `e2e/**` not reviewed. REV-1..REV-4 closed in `code-1.md`.
Paths: `inv/` = `src/features/invites/`, `gst/` = `src/features/guests/`.

| ID | Severity | Evidence | Finding and failure scenario | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|
| REV-5 | blocking | `inv/couple/MessagesCard.tsx:43`, `:78`, `:137` | `asked` stays set after "Modifica il messaggio" and the field is keyed by event: every Matrimonio/Party switch remounts it with `autoFocus`. Focus jumps from the event title into the message (page scrolls, phone keyboard may open); with the arrows the radio group is lost (AC17). | Use `asked` once: `useEffect(() => { if (asked) setAsked(null); }, [asked])` (the field's effect runs first). Test: open the field, pick Party, focus stays on the radio. | Fixed: `asked` is cleared at the card's first focus (an effect is refused by the linter). Test in `InvitesTab.test.tsx`. | ❌ |
| REV-6 | should-fix (older than this feature, but drafts now live longer) | `inv/couple/useInvitesSave.ts:245-248`, `use-invites-draft.ts:115` | "Salva comunque" takes the partner's versions for ALL texts, drafted ones included. Anna has an unsaved chat message; her partner saved message and phrase; Anna saves the phrase, confirms, then "Salva il messaggio": the partner's message is overwritten with no dialog. "Annulla" (even of a palette conflict) drops every draft of both events. | In `resolve`, keep value and version of the other drafted texts (`reread(…, theirs, dirty without the conflicting key)`); `onDiscard(key)` drops only that draft, none for a settings conflict. | Fixed as proposed (`takeTheirs`), with three tests failing before, in `use-invites-draft.test.ts`. | ❌ |
| REV-7 | note | `inv/couple/use-test-invite.ts:111-114`, `:168` | The email outcome is filed under the screen's key: if the page is read again while sending (partner's change), "Prova mandata" / "Non so se è partita" never shows and the button says "Manda la prova" again. Closing the sheet after the request left loses it too. Result: a second email and counter slot. | Do not filter the email outcome by key (it is cleared by the user's changes already); after a close, say it in a toast. | Fixed: the sheet does not close while the request travels; the outcome is not filtered by screen; reopened within 10 minutes (in memory) it shows it and offers "Manda un'altra prova". No toast. | ❌ |
| REV-8 | note | `src/lib/hooks/use-unsaved-warning.ts:6` | Only closing and reloading are covered. In-app links drop drafts silently, including the new notices and the sheet's "Vai a Data e location" / "Vai a Opzioni"; iOS Safari does not fire `beforeunload`. Within AC7's wording. | Tell the user; a confirm on in-app links can come later. | accepted: in-app navigation keeps drafts between the tabs; leaving the page warns where the browser allows it; stated in the guide | ❌ |
| REV-9 | note | `inv/couple/TestInviteSheet.tsx:351` | `VideoBlock` is removed when the video is ready, together with its "Video pronto" status: a screen reader never hears it (AC17). | Keep it mounted while the channel is video. | Fixed: "Video pronto" is said (screen readers only) from the result `role="status"`, so nothing changes on screen. Test added. | ❌ |
| REV-10 | note | `gst/GuestsScreen.tsx:962-981` | From 1024 px the sections are shown before "Aiuto" and "Aggiungi" but come after them in the DOM: Tab order differs from what is seen (WCAG 2.4.3). | Accept and record, or order DOM and view alike. | accepted: same DOM order on every width, the header actions come first | ❌ |

## Checked, no finding
- **Test is faithful and writes nothing:** texts, style, colours, hour, order and names come from the screen; no save or mark call (share uses `NO_MARK`).
- **Stale content:** the preparation is matched to the screen in the same render; GIF tied to that preparation; video cancelled when it changes. No automatic retry, also after "uncertain"; Enter and button share one guard.
- **iOS:** share, copy, download and the chat links start inside the tap.
- **State above the tab:** older data rejected, drafts keep their version on re-read, saves survive a tab change, read-only has no save, send or test.
- **SendMenu:** nobody to send, only resends, expired links, email off or unknown, run to resume, no addresses: as AC4.
- **Unchanged:** save the date sheet and send flows (optional props, copy only); one live animation; px/rem variants do not clash; print rules use `not-print`.
- Tests: `couple`, `test`, `save-the-date` unit tests, 437 of 437. Integration and e2e not run.

## AC coverage
AC1, 3-6, 8, 9, 11-13, 16, 18 ✅ · AC7 ✅ (REV-8) · AC10 ✅ (REV-6) · AC17 ❌ REV-5, REV-9 · AC2 by visual checks (QA) · AC14, AC15 in `code-1.md`.

## Questions for the developer
None.
