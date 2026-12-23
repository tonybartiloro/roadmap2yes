# Code review 2 — FEAT-2026-026 release 2 (T1-T12), round 1

Verdict: **changes requested** — 1 blocking, 3 should, 6 notes. SEC2-1…SEC2-4 not repeated.
Range 2286268..HEAD plus the working tree (several files are being edited: `LinkSheet.tsx`, `InviteStage.tsx`, `player.ts`, `InviteCard.tsx`, `names.ts`, `layout.ts`, `invite-send.ts`). By reading only: no test or build run, no database. Names in code and samples are invented ("Jolanda e Tito", "Marta, Luca…"): no real person found.

## Blocking

### REV2-1 (blocking, T11b) — `LinkSheet.tsx` declares `confirmed` twice: after a successful send the sheet would rotate or revoke the link
`LinkSheet.tsx:264` (new, SEC2-4 work, uncommitted) `function confirmed(id, previous, how)` and `:381` (old) `async function confirmed()` for the "Nuovo link / Revoca" dialog, both in the body of `LinkSheet`.
1. In a function body two declarations of one name are not a syntax error: the last wins, and TypeScript reports TS2393.
2. Every call at lines 284, 286, 316 and 328 (`confirmed(id, reply.previous, how)`) then runs the dialog handler, which uses `confirm` (starts as `"rotate"`) and calls `rotateLinkAction`: the tap on "Condividi" ends with the link replaced and the sent message dead. "Annulla" never appears. The line 649 button runs the same function, so the dialog works and hides the problem.
Why it matters: a silent destructive action after the most common tap of the feature; the existing test of the sheet may still pass if it never reaches `done()` with an `ok` mark.
**Proposal:** rename the new one (`countSend`) and the dialog one (`applyConfirm`). Add a test: invitation send → `done()` → "Annulla" line visible and `rotateLinkAction` never called. Run `tsc` before the next push: this is a type error that should have stopped the commit.

## Should

### REV2-2 (should, T5) — `SplitGroupSheet.commit` can leave the sheet locked for good
`SplitGroupSheet.tsx:219-231`. The `setSplitAction` call is in a `try`, but the loop that saves the order (`await setNameOrderAction`, one call per invitation) is not. If one throws (network lost, server action error) the exception leaves `commit()` before `setBusy(false)`. `busy` stays true: `onOpenChange` ignores every close (line 239), buttons are disabled, and `void commit()` swallows the error as an unhandled rejection. The division is already saved; the person sees "Un attimo…" forever and must reload.
**Proposal:** wrap the loop in `try/catch` (a failure joins `orderFailure`), and `setBusy(false)` in a `finally`. Test: second call rejects → sheet closes with "Divisione salvata. …".

### REV2-3 (should, T11) — a failed second change restores an old version and the next save conflicts with the person's own save
`useInvitesSave.ts:111-129, 95-97`. `before = ref.current` is taken at tap time, `fail()` does `set(before)`.
1. Style tap A (version v1, job A queued), then palette tap B 1 s later (before = state with A's optimistic value, still version v1).
2. Job A succeeds: `ref` = server settings v2.
3. Job B fails (network): `set(before_B)` puts back settings with **version v1**.
4. The next tap sends v1 against a database at v2: `changed_elsewhere`, and the conflict dialog shows the partner's changes that are the person's own.
Same for a text job that fails after a settings save finished in between (the whole `Saved` is rolled back, `texts` too). The failure case is the one phones make.
**Proposal:** roll back only what the job changed: for settings apply `inversePatch(before.settings, patch)` to `ref.current` (keep its version); for texts nothing to roll back (the draft is not optimistic) except the version already in `ref`. Test: A ok, B rejects, C must send v2.

### REV2-4 (should, T1/T4/T5) — the list of names the couple moves is not the order the invitation prints, and the name has two sources
DB `rsvp_people_order` (`rsvp_splits.sql:224-228`): saved position first, band (adult, child, infant) second, people without a position last. The guest page and previews re-sort with `orderPeople` (band first, `names.ts:19`). With a moved order plus a newcomer (adult D added to [A adult, B adult, C child] that was reordered) the database gives A, B, C, D and the invitation prints "A, B, D e C".
- `NameOrder.tsx` / `SplitGroupSheet` show A, B, C, D; D cannot go above C (`moveName` refuses to cross a band), so the couple cannot reach what the guest sees.
- `Recipient.name` (`view.ts namesOf`, SQL `rsvp_names`) says "A, B, C e D" in the sheet title, the list row ("Invito: risponde con …") and the gifts, while the invitation says "A, B, D e C" (BR1: names must be the same everywhere).
**Proposal:** one rule. Simplest: make `rsvp_people_order` and `rsvp_names` sort band first, then position (a move never crosses a band, so nothing is lost), and drop `namesOf` in favour of `joinNames` of `inviteNames`. Add a pgTAP case and a `view.test` case with a newcomer after a reorder.

## Notes

### REV2-5 (note, T11) — a phrase that uses a missing data cannot be saved
`PhraseField.tsx:103,135` and `InvitesTab.tsx:136` treat `warning` like `error`: the Save button and Enter are blocked until the date, time or place exists. AC3 lists unknown placeholders and over-limit texts as "non si salva" only; BR5 blocks the **send**, and the page already falls back to the default phrase (P4). `design.md:41` does say "non si salva", so this follows the design, but it stops the couple from writing "{luogo}" before choosing the location. Question for the coordinator: keep, or save with the warning and let the send block (the database accepts it)?

### REV2-6 (note, T11) — the preview mixes a real guest with invented spouses, without saying it
`InvitesTab.tsx:111-114`: with no partner name the card gets `SAMPLE_COUPLE` ("Jolanda e Tito") also when a real recipient is chosen; the "Nomi di esempio" line appears only when the recipient is a sample. A real family under invented spouses reads as the invitation that would go out (BR4 says there is none). Show the note when `hasCouple` is false, or say "Mancano i nomi degli sposi".

### REV2-7 (note, T11) — "Rivedi" in the preview lifts "riduci movimento" for good
`InvitePreview.tsx:73,115`: after one "Rivedi" `play.current` stays true and every later change of style/colour/phrase replays the animation by itself, for a person whose phone asked for no motion. Set `play.current` back to `false` in `onReady` after the first `play()`, or keep it only when `readMotion() === "yes"`.

### REV2-8 (note, T4) — duplicated rules
`texts.ts:56` copies the control-character expression of the email texts (comment says "same"): import it from `@/domain/email-texts` instead of copying. `ItemsPanel.tsx:198-222` reads `splitId` from two places (`splitIdOf(r.id)` and `result.data.splitId`, which the database now returns): keep the second. `GiftChoice` (`gifts/types.ts`) is an alias of `GiftReservation` that already has `splitId?`: remove it.

### REV2-9 (note, T11) — reads of the Invitati page
`invitati/page.tsx:63-66` awaits `rsvpProps` and then `invitesProps` one after the other: `Promise.all` saves a round of queries on every visit. `invites/data.ts:111` reads open links without paging (Supabase stops at 1,000 rows; fine for now, say it in a comment or use `allPages`, as `loadRsvp` does).

### REV2-10 (note, T9/T12) — worth knowing, no change needed
- `InviteStage.tsx:144`: before hydration the page below is not `inert` (only `mounted` makes it so, correct after SEC2-3), so for a moment Tab can reach a field under the layer. Harmless, noted because the early script is the only protection.
- `check:flashes` runs only on a Mac with Metal (`run.ts:52`) and is not in CI: the 3 flashes per second guarantee depends on someone running it before changing a scene. Add it to `manual-checks.md` as a gate of each scene change.

## What I looked at and found right
- **Not divided groups and links without invitation:** `linkState` (`withoutInvite` only for `inviteAt === null`, `undefined` = old schema), `recipientsOf` without `splits` gives the same list as before, `toSplit` drops malformed rows, `loadInvites` returns `null` on a missing table (tab hidden).
- **Page:** `buildPageInvitation` returns `null` on any failure; layer loaded only with an invitation; `?invito` allow-list; BR7 line only with a party time; `answered`/`esito` decide the arrival. Early script: CSP has `'unsafe-inline'`, so it runs.
- **Layer state machine:** `closed → waiting → opening → open | still` is total; `ready` after `switch`, `failed` after `open`, `close` while loading all end in a legal state; the timer of 5 s restarts per card.
- **Engine:** `dispose` frees composer, scene, render targets and the context; `load` ignores a stale turn; the governor measures after a settle time and gives up only at the last step; `player` is idempotent on `fail`/`dispose` and the canvas is new each time.
- **Preview player:** one player per mount, cleanup on unmount, 250 ms debounce, `latest` ref avoids stale content; the SendPreview and the Inviti tab are never open together.
- **Dead code:** `kit` helpers, `printed.ts`, `abundance` are all used by a scene.
- **Scripts/CI:** `check-invite-budget` fails loudly on an empty graph; `GUARDED_ROUTES` all exist.

## AC coverage (code side)
AC1 ✅ · AC2 ✅ (REV2-6 note) · AC3 ✅ with REV2-5 question · AC4 ✅ · AC5 ✅ · AC6 ✅ (SEC2-3 fixed in tree) · AC7 ✅ · AC8 ✅ · AC17 ❌ until SEC2-1/SEC2-2 and REV2-4 · AC19 ❌ until REV2-1 and SEC2-4 land.

## Question for the developer
REV2-5: should a phrase that uses a missing date, time or place be saved (and block only the send), or stay unsaveable as in `design.md:41`?
