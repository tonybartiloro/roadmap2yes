# FEAT-2026-039: code review of follow-up 6, "liquid glass" on invitations, save the date, 3D scenes, video/GIF and emails

Verdict: approved (second round: all findings closed; tests, build and e2e are the coordinator's to confirm)
Scope reviewed: `3462bc3f..c765027d` (merged `origin/fix/guida-google-drive` excluded, only the conflict resolutions in `Guide.tsx` and `log.md`); second round `c765027d..341a063a`

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | blocking | `src/features/invites/scene/kit.ts` `pane().show`: `glass.material.depthWrite = k > 0.5` | three.js draws opaque, then transmissive, then transparent, and the transmission buffer holds opaque objects only. Once the pane writes depth, every transparent object behind it is rejected: neither blurred nor visible. Luci: the cypresses (`lights.ts:147-151`), the soft sky (`lights.ts:200`, opacity about 0.45 at the switch), fireflies and halos. Champagne: far bokeh and the other additive lights. The switch happens in one frame (Luci t about 3.5, Champagne 4.0, Fedi 3.8). | A visible jump in the page, the chat video and the GIF, then trees cut at the pane edge for the rest of the animation, poster included. Against "without distorting the drawings". Derived from the code and three.js, not seen in a browser. | `depthWrite` always false on the pane: transparent things behind are then drawn after the glass and before the milk (`inside`), dimmed and whole. Check Luci and Champagne at t just before and after the middle of the fade; add a test that `show(k)` never turns `depthWrite` on. | Fixed, in another way: `depthWrite: false`, and lights, trees, soft sky, bubbles and cups go through `seenThroughGlass` (kit.ts), so they are in the transmission buffer and seen blurred. Rendered at t 3.3-8.6: no jump. Test in `champagne-lights.test.ts`. | ✅ |
| REV-2 | should-fix | `src/lib/email/templates/guest-invite.ts:126` (`buttonStyle(accent)`) | The button lost `border:1px solid ${bg}`. In the dark letter the sheet is `#262320` and the button has no dark override: `#0e2350` (Azzurro e blu) and `#4a0410` (Cipria e bordeaux) on it are about 1.0:1, `#7d000e` about 1.4:1. | "Apri l'invito" looks like a plain line of text, not a button (not underlined either). The dark test covers only ink, soft and link. | Put the `border:1px solid ${bg}` back after `buttonStyle(accent)` and assert it in `guest-invite.test.ts`. | Fixed: border back, test on every style and palette (edge or fill >= 3:1 on the dark sheet). | ✅ |
| REV-3 | nit | `src/themes/glass-page.ts:14` | The fallback does not list `forced-colors: active` (same as REV-6 of `code-7.md`): the gradients and the see-through panel stay. | Accessibility fallback, not consistent with the app and the card. | Add `,(forced-colors:active)` to the media query. | Fixed. | ✅ |
| REV-4 | nit | `src/features/invites/scene/quality.ts:14-18` with `kit.ts` `slowDevice`; `docs/technical/architettura.md` "Scene 3D" | With `devicePixelRatio` 1 the steps only drop the bloom, the density never changes, so `slow()` stays false and refraction stays on until the governor gives up. | The doc says refraction is switched off on slow devices. | Say it in the doc, or make `slow()` follow the quality step. | Fixed in the doc: it says when refraction goes off and that at density 1 it stays. | ✅ |
| REV-5 | nit | `src/features/invites/scene/kit.ts`, above `const alpha` | The doc comment of `milk` sits on `alpha`. | Readability. | Move `alpha` above the comment. | Fixed. | ✅ |

## What was checked

- Scenes: new state is a function of `t` (`show`, `core.visible` follows the quality step as the other simplifications do); `onBeforeRender` is not set twice in any scene; new textures, geometries and materials are in the scene graph, so `freeScene` frees them.
- CSS: the fallback for reduced transparency, more contrast, forced colours and print wins over the style blocks. Closed-view text now on ground and lights is only the large names and buttons with their own background; `state.test.ts` covers the sheet and the panel.
- Email: flat colour before every `rgba`/gradient; dark mode of the letter resets the gradient with `background`; new interpolations are palette colours, escaping of user text unchanged.
- `blocked-html` imports only a constants file (proxy). Updated tests follow the change, none weakened. Card HTML hashes retaken: the markup change is `data-fit` only when `fit`.
- Conflict resolutions (`Guide.tsx`, `log.md`): correct. No real names or private data seen.
- Not run or seen by me: tests, build, browser, e-mail clients. Golden files not read one by one.

Second round:

- `seenThroughGlass`: for the normal and additive cases the colour blend is the one three.js used before, destination alpha is preserved, and `transparent: false` with custom blending still blends. Trees are drawn far to near after the soft sky; champagne moves only additive things, `InstancedMesh` and `ShaderMaterial` included. The shadow hole sits just inside the sheet. `core.depthWrite` is constant, so no jump.
- Frames at t 3.6, 4.2, 5 and 8.6 (Luci, Champagne) seen: cypresses whole, lights behind the pane blurred.
- For information, no change asked: lights in front of the pane are now painted over by it too, so they look blurred like those behind (they write no depth), against the comment in `frost`; Luci halos (order 30) are drawn after the trees, so a far bulb behind a cypress now glows on its silhouette.

## Questions for the developer

1. Was the GIF of the six styles weighed with the glass? More gradients cost bytes, and `gif.ts` ends in `too-big` after its last try. Answer (author): yes, `scripts/check-invite-files.ts`, Chrome and WebKit, 6 styles: 2.9-3.9 MB, limit 4; run again after the REV-1 fix.

## Round 3 (`341a063a..ced884ce`)

Verdict: approved, no findings.

- `freeSeenThrough`: checked on three 0.180. The sampler uniform holds the scene's own target texture, which carries `renderTarget`, and it is read before the materials are disposed. It leans on a three internal: check it when three is upgraded.
- Luci halos and trees share the scale `20 + z`, so they are drawn far to near (closes the round 2 note on the halos).
- Fedi: static offsets, still a function of `t`; the sheet ends inside the 4:5 frame. `cover` sits in stretched containers, so `container-type` does not collapse it.
- e2e: same assertions, retried or scoped to `main`.
- Not run by me: tests, build, browser.
