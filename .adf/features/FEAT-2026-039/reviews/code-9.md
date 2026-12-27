# FEAT-2026-039: code review of follow-up 7, sharper video (1080 × 1350) and redrawn cloth, petals and roses

Verdict: approved (second round: all findings closed; tests, build and e2e are the coordinator's to confirm)
Scope reviewed: `origin/main..bf326279`; second round `bf326279..fb705b82`

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | should-fix | `src/features/invites/files/video.ts:24` `BITRATES`, used for both formats | The light format is now encoded at 8 / 5 Mbit/s, before 4 / 3. It is not "il formato leggero di prima" (`log.md`): the phones that fall back, and those that cannot make the full one, get twice the work in bytes, memory and file weight. | A fallback for weak phones should not ask more than what already worked. | Bitrate by format (in `VideoFormat`, or by `isFull`): full 8e6/5e6, light 4e6/3e6; assert the light ones in `video.test.ts`. | Fixed: bitrate by format, the light one is back at 4 / 3 Mbit/s; test. | ✅ |
| REV-2 | should-fix | `files/runner.ts:167` `let light`; `couple/VideoBlock.tsx:29` `createRunner` at every mount | `light` lives in one runner, not in the page. Every newly mounted sheet (send, save the date, test) tries the full size again. `log.md` says it stays light "fino a che la pagina è aperta"; the test "also the next time" uses the same runner. | A weak phone pays the failed attempt (and its losses or 90 slow frames) for each invitation. | Keep the flag at module level (or in `encoder.ts`, next to the cached answers) and test with a second runner. | Fixed: module level, until the page is loaded again; test with two runners. | ✅ |
| REV-3 | should-fix | `files/runner.ts:237-248` | On `heavy`, or a first `lost` in view, the work clock and `slow` are not reset: the failed full attempt counts in the 60 s and 5 min of the light one. A loss on full also uses one of the 3 `MAX_LOSSES`. | A phone that made the video before can now end in `too-slow`: 90 full frames are roughly +50% on the whole light video, so a light time over about 3 min 20 s no longer fits in 5 min (estimate by pixel count). | When switching from full to light: `clock.reset(); slow = false; losses = 0`. | Fixed: going light resets clock, `slow` and losses; test. | ✅ |
| REV-4 | should-fix | `files/runner.ts:219-222, 236-242`; `files/encoder.ts:110-113` | Two holes in the fallback. (a) Only `heavy` and `lost` go light: any other error at full size (e.g. `new VideoFrame` or an allocation failing for memory, encoder still open) is `error`, and "Riprova" tries full again. (b) The first loss now calls `videoFormat(true)`, a fresh 1.5 s trial right after the phone took an encoder away; a `null` is cached and reported as `unsupported`. Before, the retry reused the cached format. | (a) A phone that worked at 720 can fail for good. (b) "This phone cannot make the video" for a passing failure. | (a) Any error while the format is full, apart from abort and `too-big`: go light and retry once. (b) If a format was found before and the light trial says `null`, treat it as a loss (and do not cache it), not as `unsupported`. Test both. | Fixed: (a) any failure in view of the full size except `unsupported` (no WebGL) goes light, `too-big` too because the light one weighs half; (b) no light format: the full one again. Tests for both. | ✅ |
| REV-5 | nit | `scene/roses.ts:41-47` | At `s = 1` now `w = 0` also removes the y and z spread: the whole last row is one point, and vertex 0 gets a zero normal (recomputed, rose and leaf, both densities; none before). It belongs only to a zero-area triangle, so nothing is drawn with it. | Fragile: a later change of the grid would turn it into NaN pixels. | Stop just short of the tip (`s` max 0.999) or set the normal by hand. | Left as it is: zero-area triangle, never drawn. | ✅ |
| REV-6 | nit | `files/video.ts:160-196`, `files/runner.ts:237` | The pace only discounts time spent inside `held()`. A page frozen and back between two calls counts as slowness, and `heavy` sets `light` even when `hides` changed. | `workClock` caps a frozen tick for the same reason. | `if (reason === "heavy") { if (hides === before) light = true; }` | Fixed: `heavy` with the page hidden meanwhile tries the full size again. | ✅ |
| REV-7 | nit | `src/domain/invites/layout.ts:2`; `e2e/support/chat.ts:109-110` | Stale "video (720 px)"; the stand-in encoder still answers 720 × 900 / Baseline, and no test reads the size of the shared file. | Stale facts, and e2e would not notice a wrong size. | Update both; optionally assert the `avc1` width. | Fixed in both files. | ✅ |

## What was checked

- Unit tests of `src/features/invites/files`: 73 pass. Not run: the other unit tests, build, e2e, `check-invite-files`, browser.
- Format cache: a light answer found after a hidden full trial is not kept; `lost` while hidden stays full; hidden time inside `held()` is discounted. The new tests for these fail without the code they cover.
- Codec levels fit: 1080 × 1350 in level 4.0, 720 × 900 at 8 Mbit/s still in 3.1.
- Consumers (share, download, queue, save the date): no assumption on size or weight; two files held are now up to 30 MB. No user text says 8 MB or 720. `sicurezza.md` updated.
- Geometry: no NaN in the new petals (bases of the powers are never negative); the falling petal has no zero normals. Cloth: all gradient sizes are non-zero.
- Security and data: no new input, endpoint or personal data; no real names seen.

## Questions for the developer

1. Was 1080 × 1350 tried on a real, older iPhone? If the system kills the tab for memory, no fallback runs and the next try is full again. Recommended before release.

## Round 2 (`bf326279..fb705b82`)

Verdict: approved, no new findings.

- REV-1 to REV-4, REV-6, REV-7: fixed as answered. By reading, the new runner tests would fail without the reset, the module flag and the two fallbacks. REV-5: reason accepted.
- GIF runner shares the new flag but never sets it (`isFull` is false for it); its retries are unchanged.
- Fioritura: the leaving petals are still a function of `t` and are open by t 4.6, before `readable` (5.5); flash figures not measured by me.
- Question 1: answered (pixel load close to the live animation on the same phone; not tried on an old iPhone, the log says so). Accepted as a residual risk.
- For information, no change asked: (a) from my own REV-4 proposal, any full-size failure now marks the phone weak for the whole page, so a passing one (a chunk or font that did not load, one invitation `too-big`) also gives 720 afterwards; (b) if the light trial says no and the full one then turns out `heavy`, it is tried three times and ends in `error`, a narrow case.
- Unit tests of `src/features/invites/files`: 78 pass. Not run: other unit tests, build, e2e, `check-invite-files`, browser.
