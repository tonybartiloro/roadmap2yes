# FEAT-2026-039: code review of follow-up 8, music of the opening

Verdict: approved (second round: REV-1 to REV-5 and the questions closed). Before the commit delete `e2e/zz-musica.spec.ts`; e2e and build are the coordinator's to confirm
Scope reviewed: uncommitted change on `feat/musica-inviti`, on top of `fix/qualita-video` (`01e831fa`)

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | should-fix | `src/features/invites/public/InviteStage.tsx:268-272, 353-358`; `music/sound.ts:82-83` | On "blocked" only the state `quiet` is set, the element is not muted. Path (iOS): "Apri" tapped before hydration, then "Vedi anche l'invito al party" with another track: `arm()` unlocks it and the music **sounds while the button says "Accendi la musica"**; the first tap on it does nothing audible. With the same track, `on` is still true after "blocked", so `arm()` is skipped and that tap does not unlock the element. | Button and sound must say the same thing; the guest tries to turn it off and cannot with one tap. | In the handler: `mine.mute(true)` with `setQuiet(true)` (and apply `quiet` when a sound is created). In `seeOther`: `sound.current?.stop()` before `load`/`arm`. Test: blocked, then the other invitation. | Accepted. One effect keeps the element muted as the button says (after "blocked" and for a new element); `seeOther` stops first. Two tests. | ✅ |
| REV-2 | should-fix | `src/features/invites/music/sound.ts:87-95` | `play()` starts also with `document.hidden`. "Apri", then the phone is put away while the scene loads: `ready` comes from a promise, `phase` becomes "opening" and the track plays, while the drawing waits. `look` acts only on a change. | The file and the docs promise silence with the page hidden; afterwards music and drawing are out of step. | In `play()`: `if (!document.hidden) void start(true);` (`look` starts it on return). Test with `hide(true)` before `play()`. | Accepted. `play()` does not start with the page hidden, `look` does on return. Test. | ✅ |
| REV-3 | should-fix | `src/features/invites/files/runner.ts:117-125, 250` | A music that does not load is an error like any other of the full size: the runner goes light and tries again. If the line is back, the video is **720 × 900 without any reason**; if not, the file is asked for 4 times before "Riprova". `log.md` says it fails after a second attempt. | A network fault says nothing about the phone; same class as `01e831fa`. | Keep it out of the size fallback: throw an error of its own from `lazyMake` (or load the music once in `work()`) and rethrow it in the `catch`. Test. | Accepted. `loadMusic` rejects with `MusicError`; the runner does not try the light size for it (asked for again only if the page was hidden meanwhile). Three tests. | ✅ |
| REV-4 | should-fix | `couple/send-invite.ts:75-104`; `send-actions.ts:152-165`; `rsvp/invite-send.ts:93`; `files/runner.ts:118-125` | No test covers how the chosen track reaches the **chat video**: action → `planPrepared` / `planSend` → `lazyMake` → `makeVideo({ music })`. Removing `music` in any of these leaves every test green (runner tests inject `make`, the test Chromium has no AAC, the e2e does not send). | "In the chat video it is inside the file" is an accepted behaviour; a silent video is exactly what must not happen. | Unit tests: `planPrepared` and `planSend` give `content.music`; a runner with its default `make`, `./video` and `./music` mocked, passes the packets. | Accepted. `planSend` (unit), runner with its default `make` (`runner.music.test.ts`), and an e2e from the settings to the shared file (`soun` + `mp4a`, right track, and no sound without a choice): it goes through `prepareInviteAction` and `planPrepared`. | ✅ |
| REV-5 | nit | `couple/InvitePreview.tsx:294, 316-325` | "Ferma la musica" unmounts on click or at the end: the focus falls to the body (tab column). In full screen it cannot be reached by Tab (only "Chiudi" expected) and Tab from it leaves the dialog. | Keyboard and screen reader users lose their place. | Give the focus to "Rivedi" when it goes while focused; `stop()` the sound on entering full screen, or trap both buttons. | Accepted. The focus goes to "Rivedi" (or "Chiudi"); in full screen Tab goes round the two buttons. Tests. | ✅ |

## What was checked

- Unit: music, `files/music`, `domain/invites/music`, `InviteStage`, `video`, `proxy`: 136 pass. Not run: other unit tests, pgTAP, build, e2e, `check:invite`, `check-invite-files`, browser.
- Migration: additive (3 nullable columns with checks, `lock_timeout`, no row rewritten). The three functions equal their last definitions (`20261223200000`, `20270103100000`, `20261225100000`) plus music; language, volatility, `security definer`, `search_path` identical; `create or replace` keeps owner and grants; table-level `select` grant covers the new columns. `invite_prepare` picks its keys: music is not in the hash.
- Skew: old app on new schema keeps and ignores the new keys; new app on old schema reads "no music", only saving a track fails with the generic error.
- Privacy: the guest answer has `music` only inside its own part, never the save the date one; the files are generic. The proxy exception matches only `/musica/<name>.m4a`, without traversal or a route behind it.
- Sound: layer closed, `Salta`, Esc, failure and unmount all dispose or pause, a pending `play()` cannot sound afterwards; one sound per page; StrictMode double effects make a new element. Focus trap and focus on the button's removal hold.
- Muxing: timestamps start at 0 and grow in both tracks, second bitrate starts from a new muxer and index, final size check includes the audio; AAC config `12 10` equals the one in all six files.
- Save flow: undo, conflict and rollback include the three keys; the track is in the video key, so a prepared video is dropped.

## Questions for the developer

1. The scenes are readable at 5.4–7.3 s and end at 9.5 s; the track lasts 11.5 s on the guest page. `COPY.music` and `inviti.md` say it ends when the invitation can be read. Is the longer tail intended? If so, fix the words.
2. "Rivedi l'invito" calls `arm()` in an effect after the click, not in the handler (`InviteStage.tsx:281-284`). Tried on a real iPhone? If not, unlock in `review` or add it to the untried list.
3. In the save the date sheet the new "Salvato / Annulla" toast is over a modal sheet, and sonner does not restore `pointer-events`: does a tap on "Annulla" work, or does it close the sheet? Not verified in a browser.

## Answers of the author to the questions

1. Intended: the track covers the whole animation (9.5 s) and fades after it. The words were wrong: `COPY.music` and `inviti.md` corrected.
2. Not tried on a real iPhone: added to the untried list in `log.md`. If the phone refuses, the button says "Accendi la musica" and one tap starts it.
3. The e2e says no: the veil of the sheet covers the notice, and the tap would close the sheet. From the sheet the notice now has no "Annulla" (`changeSettings(…, false)`): the way back is the list itself. (Changed after the second round.)

## Round 2

- REV-1 to REV-5: fixed as answered, checked in the code. REV-4: the e2e from the settings to the shared file was read, not run.
- Questions 1 and 2: closed (words corrected, untried list). Question 3: closed on the new e2e step; its result comes from the run in progress.
- New, not a nit: the untracked `e2e/zz-musica.spec.ts` is a temporary screenshot spec that writes to a session folder. It must not be committed.
- Unit tests of `music`, `files`, `InviteStage`, `InvitePreview`, `invite-send`, `domain/invites/music`: 182 pass.
