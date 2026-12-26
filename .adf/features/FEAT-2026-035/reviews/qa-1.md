# FEAT-2026-035 — qa review, round 1

<!-- kind: qa. Written by QA (task T10). The author answers in the Response column. -->

Verdict: changes requested (no blocking finding; three small defects the product owner is likely to see)
Scope reviewed: release 1 at `5b396b09`, built app, local database, stand-in for Drive and Backblaze (`tests/support/storage-stand-in`); Google and Backblaze never contacted.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| QA-1 | should | `src/features/photos/public/OwnFiles.tsx:180,211`; viewer at 320 px, own video without a still | For a video the viewer shows "Non si vede su questo dispositivo, ma è arrivata." (feminine) and below "Il video è arrivato: qui ne vedi un fermo immagine." At 320 px the first sentence also runs under the two arrows. Steps: upload a video the phone cannot decode a still from, open it under "Quelle che hai mandato". | Two sentences that contradict each other, one with the wrong gender, text covered by buttons. | For a video without a still say one thing only ("Il video è arrivato. Qui non si vede."); leave room for the arrows (`px-16`). | Fixed: a video without a still says one sentence, "Il video è arrivato. Qui non si vede.", with `px-16`; the line below only with a still. Checked in `foto.aspetto` at 320 px. | ✅ |
| QA-2 | should | guest page at 320 px, photo over the limit (`upload-engine.ts`, `UploadList.tsx`) | The reason is squeezed between thumbnail and close button into a column of about 120 px, seven lines, and "15 / MB" breaks between number and unit. | Hard to read on a small phone. | Reason on its own full-width line under thumbnail and name; non-breaking space between number and unit. | Fixed: on a refused or failed row the reason takes the whole width; non-breaking space between number and unit (`sizeText` and the fixed texts). | ✅ |
| QA-3 | should | `/invitati/foto` at 1280 px, a long name ("Massimiliano Della Valle Grande") | "Blocca <name>" wraps under "Correggi il nome" and is pushed to the right edge, so the two actions are not aligned. At 1024 px both are left aligned and the name is cut with an ellipsis. | The product owner checks alignment on the computer. | Same behaviour at every width: stacked and left aligned, name cut. | Fixed: the two actions are stacked and left aligned at every width; the name is cut only when it does not fit. | ✅ |
| QA-4 | note | guest page at 1280 px with own files | "Cambia nome e informazioni" ends about 20 px inside the right edge of the card below (button padding), while the logo on the left is flush. | Small misalignment on the computer. | Negative right margin equal to the padding. | Fixed: `-mr-5` on the header link. | ✅ |
| QA-5 | note | `/altro/foto-ospiti` with 5 small files on Drive | "0 di 15,1 GB occupati" next to "5 file". | Reads as if nothing was stored. | Show MB (or "meno di 0,1 GB") below 0.1 GB. | Fixed: under 0,1 GB the space taken is in MB or KB (`occupiedText`, unit test). | ✅ |

## AC coverage (release 1)

End to end = `e2e/foto.spec.ts` (9 tests) and `e2e/foto.aspetto.spec.ts` (2 tests), project `foto`.

- AC1 ✅ "connects both with the check, reads a code on a failure, switches on, saves the QR" (switch disabled with nothing connected, wrong key code B1, no secret in the page, relay warning, "Riprova invio diretto")
- AC2 ✅ same test (QR, address, image, stop and reopen); "trial band, before and after the window, stopped, changed code, switched off"
- AC3 ✅ "QR and name, photos and a video…" (name and information before anything, "Cambia nome")
- AC4 ✅ same test (progress, "Caricata", too big refused and the others go on). Videos switched off and not-a-photo: pgTAP `guest_photos_public.test.sql` only, not end to end
- AC5 ✅ "network lost halfway", "closed halfway and reopened: … the same file arrives once"
- AC6 ✅ "limits per guest and in total; …"; concurrency in pgTAP and integration `photos.uploads.test.ts`
- AC7 ✅ "photos page: filter, select, download one, delete, block; …" (files leave the service). "Da eliminare" with the service down: integration only
- AC8 ✅ trial before the window. "Elimina le prove": component test only, not end to end
- AC9 ✅ own file deleted from phone; others' files not visible; block and unblock
- AC13 ✅ "Drive: the direct way does not work, the files pass through our server", "first service full: the file goes to the second"; "Non usarlo più" and "Scollega" not end to end
- BR12 Home notices: component test `HomeScreen.test.tsx` only, not end to end
- Old schema ✅ `degraded.spec.ts` "without the photo tables": no tab, no Home card, "in arrivo", neutral 404
- Never connected ✅ "never connected: the app is as before, and a made-up address is the neutral 404"
- Headers ✅ `tests/acceptance/headers.test.ts` "the guests' photos": wider `connect-src` only on the two paths, `carico` no-store and foreign origin refused
- Accessibility ✅ axe (WCAG 2.2 AA) clean on every new page and dialog, light and dark
- Alignment ✅ within 1 px at 320, 390, 1024, 1280, 1680, light and dark, for card and column edges, button rows and no sideways overflow. The measures do not cover what QA-2 to QA-4 describe: those come from looking at a sample of the screenshots. No icon, word and number stacked vertically seen in that sample (the existing bottom bar apart)

## Runs

- Project `foto`: 11 passed (5.0 min, one worker).
- `degraded` new test: passed. `headers.test.ts`: 48 passed, 1 skipped with `--testTimeout=120000`; with the default 30 s "two sessions alternated on the same URLs" timed out on the loaded machine (also alone).
- Existing suites (`home`, `invitati*`, `a11y`, `percorso`, `degraded`; mobile, desktop, degraded; 2 workers): 184 passed, 3 failed, 18 skipped, 1 did not run (20 min). Alone: `invitati.party` Sala passed, `a11y` populated wedding passed.
- **Still failing:** `invitati.desktop.spec.ts:165` "500 guests: the list is ready in under 1 s": 4,6 / 4,1 / 4,1 s. Load average 16-17 all along (the database virtual machine at about 1500% CPU). Not judged: no measure of `main` on the same machine. It must pass in CI or on an idle machine before the release.
- `npm run typecheck` passed. ESLint ignores `e2e/`; lint not run by me on the other changed files.
- Not run: Vitest unit and integration suites as a whole, pgTAP, WebKit (`webkit-smoke` does not include the photo specs), a real iPhone or Android phone, the real Google and Backblaze.

## CI

`--project=foto` added to both lists of the `e2e-full` job (about 5 minutes more on one of the two shards, limit 60).

## Flaky

None seen in the `foto` project. The timeouts above are load, not repeated alone, except the 500-guest measure.

## Questions for the developer

None.
