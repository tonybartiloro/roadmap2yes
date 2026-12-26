# FEAT-2026-039: review of the sharper email animation (600x750, own GIF writer)

Verdict: approved (second round: all findings closed)
Scope: `git diff origin/main` plus `gif-writer.ts` and `gif-writer.test.ts`, uncommitted. Findings: 0 blocker, 1 should-fix, 4 nit/question, none open.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | should-fix | `src/features/invites/files/gif.test.ts:176,196,211` | With 11 samples (were 5), cancel at draw 10, hold at call 8 and context lost at draw 8 all happen while sampling. No test reaches the encoding or the bands any more. | An `encode` that ignores `breathe` (no hold, no cancel, no lost) would pass. | Cancel and lose at `SAMPLES + 5`; hold at a call after the 11 samples and 10 palettes (for example 30). | | yes: cancel and lost at `SAMPLES + 5`, hold at call 30 with `drawn > SAMPLES` |
| REV-2 | nit | `gif.test.ts:133`, `tests/support/invite-gif.ts:3`, `gif.test.ts:128` | No unit test gives the new writer's file to `isInviteGif` (only e2e does); the fixture still says "same library and options as the app", no longer true; "bands,," has a double comma. | The writer and the server check are a contract. | `expect(isInviteGif(data)).toBe(true)` in the first `makeGif` test; fix comment and comma. | | yes: `isInviteGif` asserted on the real file, comment and comma fixed |
| REV-3 | nit | `gif.ts:208` | The new "over the limit only after the bands" branch is not exercised (the noise test fails during the moving frames). | It is what keeps the file within the server's limit. | A case with still moving frames and a noisy end, or accept. | | yes, accepted without a test: narrow window, two lines returning the same null as the tested branch |
| REV-4 | question | `gif.ts:41` | Bands last 20 ms. A viewer that raises short delays to 100 ms would show the last picture sharpening from top to bottom over 1 s. Not verified for iPhone Mail or Gmail. | The complaint came from a phone. | Look at the end of the animation in a real message on the phone. | | yes, accepted: 20 ms is kept by browsers and Apple's decoder (author's statement); real Gmail untried, user to be told |
| REV-5 | question | `email/send.ts:130`, `answer.ts:10` | The file is now up to 4 MB (measured 2.7-3.95). The upload counts against the 60 s of the route if the host streams the body: under about 1 Mbit/s less than 21 s are left and nothing leaves ("unavailable"). | "Manda a tutti" is used on phones. | Accept, or try once on mobile data. | | yes, accepted: same path as before, file about 1.8 times heavier; user to be told |

## What was checked
- LZW: code size growth (encoder one entry ahead of the decoder), clear at 4096, last code and end code, sub-blocks (no empty one before the terminator), lossy match keeps the decoder's dictionary (new entry = emitted run + exact first pixel), palettes of 1, 2, 255 and 256. Round trip through libvips in `gif-writer.test.ts`.
- GIF structure: GIF89a, global table of 256, graphic control before each picture, disposal 1, no loop block, trailer; accepted by `gif-check.ts` by reading of the bytes.
- Limits: GIF 4,000,000 on both sides; bodies 4.3 MB and 4.364 MB (test send), under the 4.5 MB of the host. SEC4-5 cap goes from 19 to 40 million pixels: still bounded, authenticated couple only.
- Transports: guest send 20 s per attempt (Resend) and 40 s (SMTP) are enough from a server for about 5.4 MB of base64.
- Cancel, hold and lost in the new loops: correct by reading (see REV-1 for the tests). Memory: about 5 MB of samples, up to 8 MB of output buffer: fine on phones.
- Old numbers: none left in code, texts or docs. The email still shows the image 360 px wide (`templates/guest-invite.ts`).
- After release a tab left open still makes 360x450 files, refused as `bad_gif` until reload.
- Run: the five GIF, request and test-send unit files, 79 passed; second round, `gif.test.ts` 11 passed. Not run: e2e, build, `check-invite-files.ts`.

## Earlier findings (code-3.md)
- REV-1: closed. `e2e/nuova-grafica-2.spec.ts` now asserts `open.band` is not transparent.
- REV-2: closed. At 1280 px block and band are asserted transparent (the strip and "Senza gruppo" are not; accepted).

## Questions for the developer
- Answered: all six styles came out of the first try (3.95 MB is Champagne, palette 1); three lighter tries remain.
