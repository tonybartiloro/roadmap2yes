# FEAT-2026-035 — qa review, round 2 (release 2, task G10)

Verdict: approved (no blocking finding; QA2-1 fixed here, QA2-2 and QA2-3 are notes)
Scope reviewed: release 2 integrated (`lavoro/foto-link`, 8047d0fb), production build, stand-in for Drive and Backblaze.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| QA2-1 | should | axe `label-content-name-mismatch`, `couple/Grid.tsx` | A square of the couple's grid with a pill ("Nascosta", "In attesa", "Prova") had a name that did not contain the words drawn, and the two pills read as one word. | WCAG 2.5.3 | Name starts with the drawn words; a space between the pills. | fixed by QA (test `foto.aspetto` release 2) | ✅ |
| QA2-2 | note | `GET /foto/dati/g/{ticket}.jpg?` (and `v/{ticket}/{n}?`) answers 200 `public` | A bare "?" is not seen by the route (Next drops it). Every other change of the address is refused. | At most one more cache key per address; each run is still counted (8 a day). | none | | ❌ |
| QA2-3 | note | `photo_report`: one row per photo and phone for 2 days | After "Rimettila", a second request from the **same** phone says "Gli sposi lo sanno e decideranno loro", but the couple is not told again. From another phone they are. | The text promises a decision that was already taken. | accept, or tell the couple again | | ❌ |

## AC coverage (release 2)
| AC / rule | Test (`foto` project) | |
|---|---|---|
| AC10 gallery, names, save, video, switch off | `foto.galleria`: "off…", "on…", "pieces joined byte for byte…" | ✅ |
| AC10 "Prima le guardiamo noi" (P1, R2-8), hide and show | "'Prima le guardiamo noi'…", "the couple hides…" | ✅ |
| AC11 report, gone for others, put back, only told afterwards, Home | "on…" | ✅ |
| AC12 card, "Chi sei?", person, change person, no card without a yes or feature off, programme unchanged | "card after a yes…" | ✅ |
| BR7 yes changed to no; BR8 bin and "Elimina definitivamente" (confirmation seen in a browser), "Un ospite" | "card after a yes…" | ✅ |
| BR10, BR16, R2-4 no surname, no service name | "off…", "on…", "card…" | ✅ |
| Shared cache: `public`/`s-maxage` only on a good `g` and `v`; `?x=1`, `%7E`, `%70`, HEAD, Range, Authorization, wrong or expired signature, changed end, wrong purpose, piece out of range, other site, 429, hidden file: all 4xx `no-store` | "pieces joined…", `tests/acceptance/headers.test.ts` | ✅ |
| Database without `20270101*`: release 1 pages | "a database without…" (proxy mode `photosFirstRelease`, shared schema untouched) | ✅ |
| Accessibility and alignment, 320/390/768/1024/1440, light and dark, new screens | `foto.aspetto` "release 2: …" (2 tests) | ✅ |
| AC1-AC9 (release 1) not regressed | `foto.spec.ts`, `foto.aspetto` first two tests | ✅ |

## Runs
- `foto` project once, 1 worker, no retries: 20 of 20 passed (before a Prettier-only rewrite of the test files).
- `headers.test.ts`: 53 passed, 1 skipped, 1 timeout at 30 s on the loaded machine ("two sessions alternated", not of this feature); alone with a 120 s timeout it passed.
- `tsc --noEmit`, eslint on the touched files, 45 unit tests of `features/photos/couple`: passed.

## Not covered
- Real Drive, Backblaze and Vercel: cache hits, `s-maxage` on the CDN, CORS.
- A real phone: joined video playing on iPhone and Android (only the bytes are compared), HEVC, memory, "Salva".
- WebKit and Firefox.
- Ceilings of the month and of the day in a browser ("Per ora non si vede", gallery paused), mass-report numbers, the 120-file paging, swipe: pgTAP, unit and component tests only.
- 503 of `g`/`v` with the database down.
